/** Prettier（standalone + 各语言插件，全部打进 main.js）。每个 import() 打包后是懒执行的模块，第一次格式化这种语言才初始化 */
import type { Plugin } from "prettier";

type Load = () => Promise<unknown>;
const babel: Load = () => import("prettier/plugins/babel");
const estree: Load = () => import("prettier/plugins/estree");
const postcss: Load = () => import("prettier/plugins/postcss");
const html: Load = () => import("prettier/plugins/html");
const yaml: Load = () => import("prettier/plugins/yaml");
const markdown: Load = () => import("prettier/plugins/markdown");
const java: Load = async () => (await import("prettier-plugin-java")).default;
const php: Load = () => import("@prettier/plugin-php/standalone");
const xml: Load = async () => (await import("@prettier/plugin-xml")).default;
const graphql: Load = () => import("prettier/plugins/graphql");

const JS = [babel, estree];
const CSS = [postcss];
/** 解析器 → 要哪些插件；HTML、Vue、Markdown 里还会嵌着别的语言 */
const PLUGINS: Record<string, readonly Load[]> = {
  babel: JS,
  "babel-ts": JS,
  json: JS,
  jsonc: JS,
  json5: JS,
  css: CSS,
  scss: CSS,
  less: CSS,
  html: [html, ...JS, ...CSS],
  vue: [html, ...JS, ...CSS],
  yaml: [yaml],
  markdown: [markdown, ...JS, ...CSS, html, yaml, graphql],
  graphql: [graphql],
  java: [java],
  php: [php],
  xml: [xml],
};

export const PRETTIER_PARSERS = Object.keys(PLUGINS);

export interface PrettierOptions {
  useTabs: boolean;
  tabWidth: number;
  /** 光标在代码里的位置；null = 光标不在这段代码里 */
  cursor: number | null;
  /** 只用来分清 TS 和 TSX（<T> 在 TSX 里要写成 <T,>） */
  filepath?: string;
  pause?: () => Promise<void>;
}

/** 初始化过的（插件 / 主体）：再用时不用等 */
const ready = new Set<Load>();
const core = () => import("prettier/standalone");

/** 初始化很占主线程：第一次用时一个一个来，中间停一下，界面才有机会画出「正在准备」 */
async function load(list: readonly Load[], pause?: () => Promise<void>): Promise<unknown[]> {
  const out: unknown[] = [];
  for (const l of list) {
    if (!ready.has(l)) await pause?.();
    out.push(await l());
    ready.add(l);
  }
  return out;
}

export async function prettierFormat(parser: string, code: string, o: PrettierOptions): Promise<{ code: string; cursor: number | null }> {
  const { format, formatWithCursor } = (await load([core], o.pause))[0] as Awaited<ReturnType<typeof core>>;
  const plugins = await load(PLUGINS[parser] ?? [], o.pause);
  await o.pause?.();
  const options = { parser, plugins: plugins as Plugin[], useTabs: o.useTabs, tabWidth: o.tabWidth, ...(o.filepath ? { filepath: o.filepath } : {}) };
  if (parser === "php") {
    const phpOptions = { ...options, phpVersion: "8.5", trailingCommaPHP: false };
    // Treat bare snippets as PHP, while allowing templates that begin with markup.
    if (/^\s*</.test(code)) return { code: await format(code, phpOptions), cursor: null };
    const prefix = "<?php\n";
    try {
      const formatted = await format(prefix + code, phpOptions);
      if (!formatted.startsWith(prefix)) throw new Error("PHP formatter changed the temporary opening tag");
      return { code: formatted.slice(prefix.length), cursor: null };
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      const loc = (error as Error & { loc?: { start?: { line: number; column: number } } }).loc;
      if (!loc?.start) throw error;
      throw Object.assign(new SyntaxError(error.message.split("\n")[0].replace(/^Parse Error\s*:\s*| on line \d+$/g, "")), {
        loc: { start: { line: Math.max(1, loc.start.line - 1), column: loc.start.column } },
      });
    }
  }
  if (parser === "xml") {
    // The XML printer can silently replace a mismatched closing tag.
    const document = new DOMParser().parseFromString(code, "application/xml");
    const diagnostic = Array.from(document.getElementsByTagNameNS("*", "parsererror")).find((element) =>
      element.namespaceURI === "http://www.mozilla.org/newlayout/xml/parsererror.xml" ||
      (element.namespaceURI === "http://www.w3.org/1999/xhtml" && element.firstElementChild?.localName === "h3"),
    );
    if (diagnostic) {
      const lineAndColumn = /(?:line|Line Number)\s+(\d+)\s+(?:at column|, Column)\s+(\d+)/.exec(diagnostic.textContent ?? "");
      throw Object.assign(new SyntaxError("Invalid XML: check tag names, attributes, and document structure"), lineAndColumn && {
        loc: { start: { line: Number(lineAndColumn[1]), column: Number(lineAndColumn[2]) } },
      });
    }
    const xmlOptions = { ...options, xmlWhitespaceSensitivity: "strict" };
    return { code: await format(code, xmlOptions), cursor: null };
  }
  if (parser === "java") {
    // The Java printer does not supply cursor locations. The caller maps the cursor.
    try {
      return { code: await format(code, options), cursor: null };
    } catch (error) {
      if (!(error instanceof Error) || !/parsing errors detected in line:/.test(error.message)) throw error;
      // A fenced example can contain a method body without the surrounding class.
      const statements = { ...options, entrypoint: "blockStatements" };
      return { code: await format(code, statements), cursor: null };
    }
  }
  if (o.cursor === null) return { code: await format(code, options), cursor: null };
  const r = await formatWithCursor(code, { ...options, cursorOffset: o.cursor });
  return { code: r.formatted, cursor: r.cursorOffset >= 0 ? r.cursorOffset : null };
}
