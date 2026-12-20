/**
 * 代码缩进的纯逻辑（不带容器前缀，前缀在 edit.ts 处理）：判断缩进单位、回车后加一级 / 拆三行、右括号对齐、
 * 退格退一级、Shift+Tab 退一级、粘贴去公共缩进。tab 的宽度一律算 4。
 */
import { commentFor, indentFor, normalizeLang } from "./lang";

const TAB = 4;
const OPEN = "{[(";
const CLOSE = "}])";
/** 行尾的冒号表示下面要缩进的语言 */
const COLON_LANGS: readonly string[] = ["python", "yaml"];
/** 有标签的语言 */
const TAG_LANGS: readonly string[] = ["html", "xml", "svg", "vue", "jsx", "tsx"];
const VOID_TAGS: readonly string[] = ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"];

export const leadingWs = (s: string): string => /^[ \t]*/.exec(s)![0];
export const isBlank = (s: string): boolean => /^[ \t]*$/.test(s);

/** 行首空白的宽度 */
export function wsWidth(ws: string): number {
  let w = 0;
  for (const c of ws) w += c === "\t" ? TAB - (w % TAB) : 1;
  return w;
}

/** 缩进单位（"\t" 或几个空格）的宽度 */
const unitWidth = (unit: string): number => (unit === "\t" ? TAB : unit.length);

/**
 * 这个代码块自己用什么缩进：有用 tab 缩进的行且不比空格的少就是 tab；否则看相邻两行缩进差，2 和 4 哪个多用哪个。
 * 看不出来的（空代码块、都没缩进）按语言惯例，再不行用 fallback（Obsidian 的缩进设置）。
 */
export function detectUnit(rows: readonly string[], lang: string, fallback: string): string {
  let tabs = 0;
  let spaces = 0;
  const diff = new Map<number, number>();
  const widths: number[] = [];
  let prev = 0;
  for (const r of rows) {
    if (isBlank(r)) continue;
    const ws = leadingWs(r);
    if (ws.startsWith("\t")) tabs++;
    else if (ws.length > 1) spaces++;
    const w = wsWidth(ws);
    if (w > 0) widths.push(w);
    const d = Math.abs(w - prev);
    if (d === 2 || d === 4) diff.set(d, (diff.get(d) ?? 0) + 1);
    prev = w;
  }
  if (tabs > 0 && tabs >= spaces) return "\t";
  if (spaces > 0) {
    const two = diff.get(2) ?? 0;
    const four = diff.get(4) ?? 0;
    if (two || four) return " ".repeat(two >= four ? 2 : 4);
    if (widths.every((w) => w % 4 === 0)) return "    ";
    if (widths.every((w) => w % 2 === 0)) return "  ";
  }
  const u = indentFor(lang);
  return u === null ? fallback : u === "tab" ? "\t" : " ".repeat(u);
}

/**
 * 把字符串和注释盖掉（字符串换成同样长的 s，注释去掉），剩下的用来看括号。只看这一行：
 * 引号在这行里没配对的当普通字符（Rust 的 'a、英文撇号），不管跨行的字符串。
 */
export function maskCode(text: string, lang: string): { code: string; comment: boolean } {
  const style = commentFor(lang);
  const token = style && "line" in style ? style.line : null;
  const pairs: (readonly [string, string])[] = style && "block" in style ? [style.block] : token === "//" ? [["/*", "*/"]] : [];
  let out = "";
  let comment = false;
  let i = 0;
  while (i < text.length) {
    if (token && text.startsWith(token, i) && startsComment(text, i, token)) return { code: out, comment: true };
    const pair = pairs.find((p) => text.startsWith(p[0], i));
    if (pair) {
      comment = true;
      const end = text.indexOf(pair[1], i + pair[0].length);
      if (end < 0) return { code: out, comment };
      i = end + pair[1].length;
      continue;
    }
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      if (j < text.length) {
        out += "s".repeat(j - i + 1);
        i = j + 1;
        comment = false;
        continue;
      }
    }
    if (!/\s/.test(c)) comment = false;
    out += c;
    i++;
  }
  return { code: out, comment };
}

/** text 的第 i 个字符开始的 token 是不是注释的开头（不是 URL 里的 //、$#、\% 这些） */
function startsComment(text: string, i: number, token: string): boolean {
  const before = text.slice(0, i);
  if (token === "//" || token === "--") return !before.endsWith(":");
  if (/^\w/.test(token)) return isBlank(before) && !/\w/.test(text[i + token.length] ?? "");
  // Vim 的 " 和字符串引号分不清：只认行首的
  if (token === '"') return isBlank(before);
  return before === "" || /\s$/.test(before);
}

/** 最后是不是一个没闭合的开始标签（<div class="a">、JSX 的 <Foo a={1}>、<>） */
function endsWithOpenTag(code: string, lang: string): boolean {
  const at = /<([A-Za-z][\w:.-]*)?((?:\s(?:"[^"]*"|'[^']*'|\{[^{}]*\}|[^<>"'{}])*)?)>$/.exec(code.slice(-1000));
  if (!at || at[2].trimEnd().endsWith("/")) return false;
  if (lang === "jsx" || lang === "tsx") return !/[\w$)\]]$/.test(code.slice(-1000).slice(0, at.index));
  return at[1] !== undefined && !(lang !== "xml" && lang !== "svg" && VOID_TAGS.includes(at[1].toLowerCase()));
}

/** 在 before 和 after 中间回车：keep = 照上一行缩进；indent = 多一级；split = 拆成三行，光标在中间行 */
export function enterRule(before: string, after: string, langWord: string): "keep" | "indent" | "split" {
  const lang = normalizeLang(langWord);
  const m = maskCode(before, lang);
  const code = m.code.trimEnd();
  const rest = after.trimStart();
  const k = OPEN.indexOf(code.slice(-1));
  if (code && k >= 0) return !m.comment && rest.startsWith(CLOSE[k]) ? "split" : "indent";
  if (COLON_LANGS.includes(lang) && code.endsWith(":") && !rest) return "indent";
  // 标签里的引号要看原文
  if (TAG_LANGS.includes(lang) && !m.comment && endsWithOpenTag(before.trimEnd(), lang)) return rest.startsWith("</") ? "split" : "indent";
  return "keep";
}

/** 第 row 行要输入右括号 close：往上找和它配对的那行，返回那行的缩进；找不到返回 null */
export function matchOpener(rows: readonly string[], row: number, close: string, lang: string): string | null {
  const open = OPEN[CLOSE.indexOf(close)];
  let depth = 0;
  for (let r = row - 1; r >= 0; r--) {
    if (!rows[r].includes(open) && !rows[r].includes(close)) continue;
    const { code } = maskCode(rows[r], lang);
    for (let i = code.length - 1; i >= 0; i--) {
      if (code[i] === close) depth++;
      else if (code[i] === open && depth-- === 0) return leadingWs(rows[r]);
    }
  }
  return null;
}

/** 光标前全是空白 ws 时退格：要删掉几个字符（退到上一个缩进位置，一个 tab 算一级） */
export function backspaceCount(ws: string, unit: string): number {
  if (ws.endsWith("\t")) return 1;
  const run = ws.length - ws.replace(/ +$/, "").length;
  const u = unitWidth(unit);
  return Math.min(run, ((wsWidth(ws) - 1) % u) + 1);
}

/** Shift+Tab：行首要删掉几个字符（最多一级） */
export function dedentCount(row: string, unit: string): number {
  const ws = leadingWs(row);
  const u = unitWidth(unit);
  let i = 0;
  while (i < ws.length && wsWidth(ws.slice(0, i)) < u) {
    // 2 格一级、空格后面跟着 tab：tab 比一级宽，留着
    if (i > 0 && ws[i] === "\t" && u < TAB) break;
    i++;
  }
  return i;
}

/** 没选中时按 Tab 插入什么：前面全是空白就补到下一个缩进位置，否则插一整级 */
export function tabText(before: string, unit: string): string {
  if (unit === "\t" || !isBlank(before)) return unit;
  return " ".repeat(unit.length - (wsWidth(before) % unit.length));
}

/** 几行共同的行首空白（空行不算） */
export function commonIndent(rows: readonly string[]): string {
  let common: string | null = null;
  for (const r of rows) {
    if (isBlank(r)) continue;
    const ws = leadingWs(r);
    if (common === null) common = ws;
    let i = 0;
    while (i < common.length && common[i] === ws[i]) i++;
    common = common.slice(0, i);
  }
  return common ?? "";
}

/** 去掉公共缩进；只有空白的行，比公共缩进短的变成空行 */
export function dedentAll(rows: readonly string[]): string[] {
  const n = commonIndent(rows).length;
  return rows.map((r) => (isBlank(r) ? r.slice(Math.min(n, r.length)) : r.slice(n)));
}
