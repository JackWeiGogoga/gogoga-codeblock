import type { ThemeRegistration } from "shiki/core";

export const builtins = [
  { id: "light-plus", type: "light", load: () => import("@shikijs/themes/light-plus") },
  { id: "github-light", type: "light", load: () => import("@shikijs/themes/github-light") },
  { id: "one-light", type: "light", load: () => import("@shikijs/themes/one-light") },
  { id: "catppuccin-latte", type: "light", load: () => import("@shikijs/themes/catppuccin-latte") },
  { id: "gruvbox-light-medium", type: "light", load: () => import("@shikijs/themes/gruvbox-light-medium") },
  { id: "solarized-light", type: "light", load: () => import("@shikijs/themes/solarized-light") },
  { id: "dark-plus", type: "dark", load: () => import("@shikijs/themes/dark-plus") },
  { id: "github-dark", type: "dark", load: () => import("@shikijs/themes/github-dark") },
  { id: "one-dark-pro", type: "dark", load: () => import("@shikijs/themes/one-dark-pro") },
  { id: "catppuccin-mocha", type: "dark", load: () => import("@shikijs/themes/catppuccin-mocha") },
  { id: "tokyo-night", type: "dark", load: () => import("@shikijs/themes/tokyo-night") },
  { id: "dracula", type: "dark", load: () => import("@shikijs/themes/dracula") },
  { id: "nord", type: "dark", load: () => import("@shikijs/themes/nord") },
  { id: "gruvbox-dark-medium", type: "dark", load: () => import("@shikijs/themes/gruvbox-dark-medium") },
  { id: "monokai", type: "dark", load: () => import("@shikijs/themes/monokai") },
] as const;

export interface CustomTheme {
  id: string;
  label: string;
  type: "light" | "dark";
  bg: string;
  fg: string;
  tokenColors: NonNullable<ThemeRegistration["tokenColors"]>;
}

export const MAX_THEME_SIZE = 512 * 1024;

// Preserve quoted strings verbatim. Leave whitespace between tokens split by comments.
export function cleanJsonc(source: string): string {
  let out = "", quoted = false, comma = -1, previous = "";
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      out += c;
      if (c === "\\") out += source[++i];
      else if (c === '"') quoted = false;
    } else if (source.startsWith("//", i)) {
      while (i + 1 < source.length && !/[\r\n]/.test(source[i + 1])) i++;
      out += " ";
    } else if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) throw new Error("themeInvalid");
      i = end + 1;
      out += " ";
    } else {
      if (comma >= 0 && (c === "}" || c === "]")) out = out.slice(0, comma);
      if (!/\s/.test(c)) {
        if (c === "," && ["{", "[", ","].includes(previous)) throw new Error("themeInvalid");
        comma = c === "," ? out.length : -1;
        previous = c;
      }
      quoted = c === '"';
      out += c;
    }
  }
  return out;
}

function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

function color(x: unknown): string | undefined {
  if (x === undefined) return;
  if (typeof x !== "string" || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(x)) throw new Error("themeColor");
  return x;
}

export function isDark(bg: string): boolean {
  const [r, g, b] = [0, 1, 2].map(i => {
    const v = parseInt(bg.length <= 5 ? bg[i + 1].repeat(2) : bg.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.179;
}

// Rebuild only the fields Shiki needs, including when reading synced settings.
export function normalizeTheme(raw: unknown, id: string, label: string): CustomTheme {
  if (!record(raw)) throw new Error("themeInvalid");
  const invalid = new Error("include" in raw ? "themeInclude" : "themeInvalid");
  const rules = Array.isArray(raw.tokenColors) && raw.tokenColors.length ? raw.tokenColors : raw.settings;
  if (!Array.isArray(rules) || !rules.length) throw invalid;
  const colors = record(raw.colors) ? raw.colors : {};
  let bg = color(colors["editor.background"] ?? raw.bg);
  let fg = color(colors["editor.foreground"] ?? raw.fg);
  let useful = false;
  const tokenColors = rules.map((rule: unknown) => {
    if (!record(rule) || !record(rule.settings)) throw invalid;
    const { scope, settings } = rule;
    if (scope !== undefined && typeof scope !== "string" && !(Array.isArray(scope) && scope.every(x => typeof x === "string"))) throw invalid;
    const foreground = color(settings.foreground);
    const background = color(settings.background);
    const fontStyle = settings.fontStyle;
    if (fontStyle !== undefined && typeof fontStyle !== "string") throw invalid;
    if (!scope || !scope.length) {
      bg ??= background;
      fg ??= foreground;
    }
    if (foreground || background) useful = true;
    return { scope, settings: { foreground, background, fontStyle } };
  });
  if (!useful) throw invalid;
  const type = raw.type === "light" || raw.type === "dark" ? raw.type : bg && !isDark(bg) ? "light" : "dark";
  bg ??= type === "dark" ? "#1e1e1e" : "#ffffff";
  fg ??= isDark(bg) ? "#d4d4d4" : "#000000";
  return { id, label, type, bg, fg, tokenColors };
}

export function parseTheme(source: string, filename: string): CustomTheme {
  if (new TextEncoder().encode(source).length > MAX_THEME_SIZE) throw new Error("themeSize");
  const raw: unknown = JSON.parse(cleanJsonc(source.replace(/^\uFEFF/, "")));
  const label = record(raw) && typeof raw.name === "string" && raw.name.trim() || filename.replace(/\.jsonc?$/i, "");
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
  return normalizeTheme(raw, "custom-" + id, label);
}

export function savedThemes(value: unknown): CustomTheme[] {
  const themes: CustomTheme[] = [];
  if (Array.isArray(value)) for (const item of value as unknown[]) {
    if (!record(item) || typeof item.id !== "string" || !/^custom-[\da-f-]+$/.test(item.id) || typeof item.label !== "string") continue;
    try {
      themes.push(normalizeTheme(item, item.id, item.label));
    } catch { /* Ignore malformed synced entries. */ }
  }
  return themes;
}
