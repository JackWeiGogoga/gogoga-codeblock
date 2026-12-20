/**
 * 代码块的显示模型（纯 TS）：把 fence + info + lang 的结果合成标题栏、行号、行高亮要用的数据，
 * 实时预览和阅读视图共用。另有复制用的代码原文（去掉列表缩进、> 前缀，不含围栏行）。
 */
import type { FenceBlock } from "./fence";
import { findFences, findLiveFences } from "./fence";
import { type FoldMode, parseInfo } from "./info";
import { langName, normalizeLang } from "./lang";
import { highlightedRows, inRanges, type LineRange } from "./lines";
import { blockBody, isBlankFor } from "./prefix";

export interface BlockView {
  block: FenceBlock;
  /** 标准语言名（小写）；没写是 "" */
  lang: string;
  /** 显示名；没写语言是 ""（界面显示「纯文本」） */
  langName: string;
  title: string | null;
  /** 别的插件的代码块（mermaid、dataview…）：不加标题栏、行号、高亮 */
  other: boolean;
  lineNumbers: boolean;
  start: number;
  /** 要高亮的内容行（0 起） */
  highlight: number[];
  insert: LineRange[];
  delete: LineRange[];
  diff: boolean;
  words: string[];
  /** info 里的 fold / fold=false */
  fold: FoldMode;
  /** 兼容写法 fold:"说明" 的说明文字 */
  foldLabel: string | null;
}

export interface ViewOptions {
  /** 全局「显示行号」 */
  lineNumbers: boolean;
  /** 这个语言词是不是别的插件的 */
  others: (lang: string) => boolean;
  /** 照 Obsidian 实时预览认代码块（findLiveFences）；阅读视图按 CommonMark */
  live?: boolean;
}

/**
 * 内置名单：Obsidian 自己渲染的（mermaid、math、query，不在登记表里）和常见插件的语言（插件还没加载时兜底）。
 * 第 0 步 V14：base 在登记表里，mermaid / math / query 只能靠名单。
 */
export const BUILTIN_OTHERS: readonly string[] = [
  "mermaid", "math", "query", "base", "bases", "dataview", "dataviewjs", "tasks", "tracker", "chart", "excalidraw",
  "kanban", "timeline", "leaflet", "plantuml", "abc", "music-abc", "ad-note", "contextual-typography", "gogoga-mindmap",
];

/** 语言词（info 的第一个词原文）是不是别的插件的：内置名单 + Obsidian 登记表里的，大小写不敏感 */
export function isOtherLang(lang: string, registered: Iterable<string>): boolean {
  const w = lang.trim().toLowerCase();
  if (!w) return false;
  if (BUILTIN_OTHERS.includes(w)) return true;
  for (const r of registered) if (r.toLowerCase() === w) return true;
  return false;
}

/** 一个代码块的显示模型：info = 围栏后面那串，rows = 内容行数 */
export function describeInfo(source: string, rows: number, opts: ViewOptions): Omit<BlockView, "block"> {
  const info = parseInfo(source);
  return {
    lang: normalizeLang(info.lang),
    langName: info.lang ? langName(info.lang) : "",
    title: info.title,
    other: opts.others(info.lang),
    lineNumbers: info.lineNumbers ?? opts.lineNumbers,
    start: info.startLine,
    highlight: highlightedRows(info.highlight, rows, info.startLine),
    insert: info.insert,
    delete: info.delete,
    diff: info.diff ?? normalizeLang(info.lang) === "diff",
    words: info.words,
    fold: info.fold,
    foldLabel: info.foldLabel,
  };
}

/** Explicit ranges take precedence over a patch's leading +/- markers. */
export function diffClass(v: Pick<BlockView, "insert" | "delete" | "diff" | "start">, row: number, text: string): string {
  if (inRanges(v.delete, v.start + row)) return " ggc-del";
  if (inRanges(v.insert, v.start + row)) return " ggc-ins";
  if (!v.diff || /^(?:\+\+\+|---)(?:\s|$)/.test(text)) return "";
  if (text.startsWith("+")) return " ggc-ins";
  return text.startsWith("-") ? " ggc-del" : "";
}

/** 整篇的代码块显示模型 */
export function describeBlocks(lines: readonly string[], opts: ViewOptions): BlockView[] {
  return (opts.live ? findLiveFences(lines) : findFences(lines)).map((block) => ({ block, ...describeInfo(block.info, block.to - block.from, opts) }));
}

const nextCol = (col: number, c: string) => (c === "\t" ? col + 4 - (col % 4) : col + 1);

/** 复制用的代码原文：去掉前缀、不含围栏行；前缀不整齐时每行最多去掉前缀那么宽的空白和 > */
export function copyText(lines: readonly string[], block: FenceBlock): string {
  const s = blockBody(lines, block);
  if (s) return s.body.join("\n");
  let width = 0;
  for (const c of block.contentPrefix) width = nextCol(width, c);
  return lines
    .slice(block.from, block.to)
    .map((l) => {
      if (isBlankFor(l, block.contentPrefix)) return "";
      let i = 0;
      let col = 0;
      while (i < l.length && (l[i] === " " || l[i] === "\t" || l[i] === ">") && nextCol(col, l[i]) <= width) col = nextCol(col, l[i++]);
      return l.slice(i);
    })
    .join("\n");
}
