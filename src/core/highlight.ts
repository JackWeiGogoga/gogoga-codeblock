import type { HighlighterCore, LanguageRegistration, ThemeRegistration } from "shiki/core";
import { builtins, type CustomTheme, isDark } from "./themes";
import { DEFAULT_SETTINGS, type CodeBlockSettings } from "./settings";
import { normalizeLang } from "./lang";

// Individual imports keep the full Shiki bundle out of main.js.
const grammars = new Map<string, () => Promise<{ default: LanguageRegistration[] }>>([
  ["javascript", () => import("@shikijs/langs/javascript")],
  ["typescript", () => import("@shikijs/langs/typescript")],
  ["jsx", () => import("@shikijs/langs/jsx")],
  ["tsx", () => import("@shikijs/langs/tsx")],
  ["python", () => import("@shikijs/langs/python")],
  ["shellscript", () => import("@shikijs/langs/shellscript")],
  ["json", () => import("@shikijs/langs/json")],
  ["css", () => import("@shikijs/langs/css")],
  ["html", () => import("@shikijs/langs/html")],
  ["go", () => import("@shikijs/langs/go")],
  ["rust", () => import("@shikijs/langs/rust")],
  ["java", () => import("@shikijs/langs/java")],
  ["sql", () => import("@shikijs/langs/sql")],
  ["c", () => import("@shikijs/langs/c")],
  ["cpp", () => import("@shikijs/langs/cpp")],
  ["yaml", () => import("@shikijs/langs/yaml")],
  ["markdown", () => import("@shikijs/langs/markdown")],
]);

export interface ColorToken {
  text: string;
  style: string;
}
type TokenLines = ColorToken[][];

export function highlightLanguage(word: string): string | null {
  const id = normalizeLang(word);
  if (id === "bash") return /^(?:bash|sh|shell|shellscript|zsh)$/i.test(word) ? "shellscript" : null;
  return grammars.has(id) ? id : null;
}


const TOKENIZE_TIME_LIMIT = 100;
export const MAX_HIGHLIGHT_LENGTH = 24_000;

async function themeData(id: string, custom: CustomTheme[]): Promise<ThemeRegistration> {
  const entry = builtins.find(x => x.id === id);
  if (entry) return (await entry.load()).default;
  const { type, bg, fg, tokenColors } = custom.find(x => x.id === id)!;
  return { name: id, type, bg, fg, tokenColors };
}

async function createHighlighter(ids: string[], custom: CustomTheme[]): Promise<HighlighterCore> {
  const [core, engine, themes] = await Promise.all([
    import("shiki/core"), import("shiki/engine/javascript"), Promise.all(ids.map(id => themeData(id, custom))),
  ]);
  return core.createHighlighterCoreSync({
    engine: engine.createJavaScriptRegexEngine(), themes, langs: [],
  });
}

export async function verifyTheme(theme: CustomTheme): Promise<void> {
  const core = await createHighlighter([theme.id], [theme]);
  try {
    core.loadLanguageSync((await import("@shikijs/langs/javascript")).default);
    core.codeToTokensBase("const n = 42;", { lang: "javascript", theme: theme.id });
  } finally {
    core.dispose();
  }
}

function palette(core: HighlighterCore, id: string, mode: string): Record<string, string> {
  const theme = core.getTheme(id);
  const bg = theme.colors?.["editor.background"] ?? theme.bg;
  const fg = theme.colors?.["editor.foreground"] ?? theme.fg;
  const dark = isDark(bg);
  return {
    [`--ggc-bg-${mode}`]: bg, [`--ggc-fg-${mode}`]: fg,
    [`--ggc-accent-${mode}`]: dark ? "#91bcff" : "#1759b2",
    [`--ggc-green-${mode}`]: dark ? "#64dc93" : "#08733b",
    [`--ggc-red-${mode}`]: dark ? "#ff8585" : "#be2637",
  };
}

/** Bound work on large blocks and keep the native highlighter for those inputs. */
export function canHighlight(text: string): boolean {
  return text.length <= MAX_HIGHLIGHT_LENGTH && !/[^\n]{2001}/.test(text);
}

export class Highlighting {
  private core: Promise<HighlighterCore> | undefined;
  private ready: HighlighterCore | undefined;
  private readonly loads = new Map<string, Promise<boolean>>();
  private readonly cache = new Map<string, TokenLines | null>();
  private disposed = false;
  private readonly themes: { light: string; dark: string };
  private readonly custom: CustomTheme[];
  props: Record<string, string> = {};
  style = "";

  constructor(settings: CodeBlockSettings = DEFAULT_SETTINGS) {
    this.themes = { light: settings.shikiLightTheme, dark: settings.shikiDarkTheme };
    this.custom = settings.customThemes.filter(item => Object.values(this.themes).includes(item.id));
  }

  matches(settings: CodeBlockSettings): boolean {
    return settings.shikiLightTheme === this.themes.light && settings.shikiDarkTheme === this.themes.dark;
  }

  loadedThemes(): string[] {
    return this.ready?.getLoadedThemes() ?? [];
  }

  loaded(lang: string): boolean {
    return this.ready?.getLoadedLanguages().includes(lang) ?? false;
  }

  load(lang: string): Promise<boolean> {
    const grammar = grammars.get(lang);
    if (!grammar || this.disposed) return Promise.resolve(false);
    const existing = this.loads.get(lang);
    if (existing) return existing;
    this.core ??= createHighlighter([...new Set(Object.values(this.themes))], this.custom).then((core) => {
      if (this.disposed) core.dispose();
      else {
        this.ready = core;
        this.props = { ...palette(core, this.themes.light, "light"), ...palette(core, this.themes.dark, "dark") };
        this.style = Object.entries(this.props).map(([key, value]) => key + ":" + value).join(";");
      }
      return core;
    });
    const pending = Promise.all([this.core, grammar()]).then(([core, module]) => {
      if (this.disposed) return false;
      if (!this.loaded(lang)) core.loadLanguageSync(module.default);
      return true;
    }).catch(() => false);
    this.loads.set(lang, pending);
    return pending;
  }

  tokens(lang: string, text: string): TokenLines | null {
    if (!this.ready || !this.loaded(lang) || !canHighlight(text)) return null;
    const key = lang + "\n" + text;
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }
    let result: TokenLines | null = null;
    try {
      // The JS engine compiles TextMate regexes on first use. Shiki extends
      // the last token to the end of a timed-out line, so text equality alone
      // cannot distinguish a partial result from complete highlighting.
      const start = Date.now();
      const lines = this.ready.codeToTokensWithThemes(text, { lang, themes: this.themes, tokenizeTimeLimit: TOKENIZE_TIME_LIMIT });
      if (Date.now() - start <= TOKENIZE_TIME_LIMIT && lines.map((line) => line.map((token) => token.content).join("")).join("\n") === text) {
        result = lines.map((line) => line.map(({ content, variants }) => ({
          text: content,
          style: `--ggc-token-light:${variants.light.color ?? "var(--text-normal)"};--ggc-token-dark:${variants.dark.color ?? "var(--text-normal)"}`,
        })));
      }
    } catch {
      // A grammar can fail to compile on an older WebView.
    }
    this.cache.set(key, result);
    if (this.cache.size > 32) this.cache.delete(this.cache.keys().next().value!);
    return result;
  }

  dispose(): void {
    this.disposed = true;
    this.ready?.dispose();
    this.ready = undefined;
    this.cache.clear();
    this.loads.clear();
  }
}
