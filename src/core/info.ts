/**
 * 代码块开头那行 info string 的解析和「只改一个词」的写回（纯 TS）。
 * 标准写法：ts title="..." {1,3-5} fold / fold=false / showLineNumbers[=false|=N] / startLineNumber=N
 * 兼容读取：title:x  file:x  hl:1,3-5  ln:true|false|N  fold:"说明"
 * 规则见规划第 2 节：参数顺序随意，同一个参数写两次以最后一个为准，认不出的原样保留。
 */
import { parseBraces, parseRanges, type LineRange } from "./lines";

/** fold = 默认整块折起；open = fold=false，不参与长代码自动收起；null = 没写 */
export type FoldMode = "fold" | "open" | null;

export interface CodeInfo {
  /** 第一个词原文（不归一化，交给 lang.ts）；没写是 "" */
  lang: string;
  title: string | null;
  highlight: LineRange[];
  insert: LineRange[];
  delete: LineRange[];
  diff: boolean | null;
  words: string[];
  fold: FoldMode;
  /** 兼容写法 fold:"说明" 的说明文字 */
  foldLabel: string | null;
  /** null = 跟全局设置 */
  lineNumbers: boolean | null;
  /** 第一行显示的行号 */
  startLine: number;
  /** 认不出的参数原文，按出现顺序 */
  rest: string[];
}

export type TokenKind = "lang" | "title" | "highlight" | "insert" | "delete" | "diff" | "word" | "fold" | "lineNumbers" | "unknown";

export interface InfoToken {
  kind: TokenKind;
  /** 在 info 字符串里的位置 [from, to) */
  from: number;
  to: number;
  raw: string;
  /** 是不是兼容写法（title: hl: ln: fold: file:） */
  compat: boolean;
}

/** 对 info 字符串的一处替换（位置相对 info 字符串） */
export interface TextEdit {
  from: number;
  to: number;
  insert: string;
}

/**
 * 写不进去的原因：backtick = 有反引号（``` 围栏按 CommonMark 不行，~~~ 围栏 Obsidian 的编辑器也不认）；
 * quotes = 单双引号都有，参数里放不下；params = 改完别的参数会变意思（比如删掉标题后，后面的词变成了语言）
 */
export type InfoFail = "backtick" | "quotes" | "params";
/** 对 info 的一次改动：给出要替换的几处，或者写不了的原因 */
export type InfoEdit = (info: string) => TextEdit[] | InfoFail;

/** 标准写法的参数名（文档测试用） */
export const INFO_PARAMS = ["title", "{…}", "ins", "del", "diff", "/word/", "fold", "showLineNumbers", "startLineNumber"] as const;
/** 兼容读取的参数名（文档测试用） */
export const COMPAT_PARAMS = ["title:", "file:", "hl:", "ln:", "fold:"] as const;

const isSpace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v";
const PARAM_LIKE = /^[A-Za-z][\w-]*=/;
/** 我们认得的参数写在最前面（没写语言）：是参数，不是语言。没有语言叫这些名字 */
const OWN_PARAM = /^(?:fold|showLineNumbers)$|^(?:title|file|hl|ln|fold):/;
const wordPattern = /^\/((?:\\[\\/]|[^/\\])+)\//;
const wordOf = (raw: string) => {
  const hit = wordPattern.exec(raw);
  return hit?.[0] === raw ? hit[1].replace(/\\([\\/])/g, "$1") : null;
};
const isParam = (w: string) => w.startsWith("{") || PARAM_LIKE.test(w) || OWN_PARAM.test(w) || wordOf(w) !== null;

/** 切词：空白分隔；key="a b" / key:'a b' 引号里的空白不切；{ 1, 3 } 花括号里的空白不切 */
function split(info: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let i = 0;
  const n = info.length;
  while (i < n) {
    while (i < n && isSpace(info[i])) i++;
    if (i >= n) break;
    const start = i;
    const brace = /^(?:ins=|del=)?\{/.exec(info.slice(i));
    if (brace) {
      const close = info.indexOf("}", i + brace[0].length);
      if (close > 0) {
        out.push({ from: start, to: close + 1 });
        i = close + 1;
        continue;
      }
    }
    if (info[i] === "/") {
      const word = wordPattern.exec(info.slice(i))?.[0];
      if (word && (i + word.length === n || isSpace(info[i + word.length]))) {
        i += word.length;
        out.push({ from: start, to: i });
        continue;
      }
    }
    while (i < n && !isSpace(info[i])) {
      const c = info[i];
      if ((c === '"' || c === "'") && i > start && (info[i - 1] === "=" || info[i - 1] === ":")) {
        const close = info.indexOf(c, i + 1);
        if (close > 0) {
          i = close + 1;
          break;
        }
      }
      i++;
    }
    out.push({ from: start, to: i });
  }
  return out;
}

/** 参数值：成对的引号去掉；引号没关上返回 null */
function unquote(v: string): string | null {
  const q = v[0];
  if (q === '"' || q === "'") return v.length >= 2 && v.endsWith(q) ? v.slice(1, -1) : null;
  return v;
}

type Read =
  | { kind: "lang" }
  | { kind: "unknown" }
  | { kind: "title"; compat: boolean; title: string | null }
  | { kind: "highlight"; compat: boolean; ranges: LineRange[] }
  | { kind: "insert" | "delete"; ranges: LineRange[] }
  | { kind: "diff"; enabled: boolean }
  | { kind: "word"; text: string }
  | { kind: "fold"; compat: boolean; mode: FoldMode; label: string | null }
  | { kind: "lineNumbers"; compat: boolean; on: boolean; start: number };

/** true / false / 起始号 */
function lineNo(v: string, numberOnly = false): { on: boolean; start: number } | null {
  if (!numberOnly && v === "true") return { on: true, start: 1 };
  if (!numberOnly && v === "false") return { on: false, start: 1 };
  if (/^\d+$/.test(v) && Number.isSafeInteger(Number(v))) return { on: true, start: Number(v) };
  return null;
}

function read(raw: string, first: boolean): Read {
  if (first && !isParam(raw)) return { kind: "lang" };
  const braces = parseBraces(raw);
  if (braces) return { kind: "highlight", compat: false, ranges: braces };
  const word = wordOf(raw);
  if (word?.trim()) return { kind: "word", text: word };
  const kv = /^([A-Za-z][\w-]*)([=:])([\s\S]*)$/.exec(raw);
  if (!kv) {
    if (raw === "fold") return { kind: "fold", compat: false, mode: "fold", label: null };
    if (raw === "diff") return { kind: "diff", enabled: true };
    if (raw === "showLineNumbers") return { kind: "lineNumbers", compat: false, on: true, start: 1 };
    return { kind: "unknown" };
  }
  const [, key, sep, rawValue] = kv;
  const value = unquote(rawValue);
  if (value === null) return { kind: "unknown" };
  const title = value.trim() || null;
  if (sep === "=") {
    if (key === "ins" || key === "del") {
      const ranges = parseBraces(value);
      return ranges ? { kind: key === "ins" ? "insert" : "delete", ranges } : { kind: "unknown" };
    }
    if (key === "diff" && (value === "true" || value === "false")) return { kind: "diff", enabled: value === "true" };
    if (key === "title") return { kind: "title", compat: false, title };
    if (key === "fold") {
      if (value === "false") return { kind: "fold", compat: false, mode: "open", label: null };
      if (value === "true") return { kind: "fold", compat: false, mode: "fold", label: null };
      return { kind: "unknown" };
    }
    if (key === "showLineNumbers" || key === "startLineNumber") {
      const ln = lineNo(value, key === "startLineNumber");
      return ln ? { kind: "lineNumbers", compat: false, ...ln } : { kind: "unknown" };
    }
    return { kind: "unknown" };
  }
  if (key === "title" || key === "file") return { kind: "title", compat: true, title };
  if (key === "hl") return { kind: "highlight", compat: true, ranges: parseRanges(value) };
  if (key === "fold") return { kind: "fold", compat: true, mode: "fold", label: title };
  if (key === "ln") {
    const ln = lineNo(value);
    return ln ? { kind: "lineNumbers", compat: true, ...ln } : { kind: "unknown" };
  }
  return { kind: "unknown" };
}

function readAll(info: string): (InfoToken & { read: Read })[] {
  return split(info).map(({ from, to }, i) => {
    const raw = info.slice(from, to);
    const r = read(raw, i === 0);
    return { kind: r.kind, from, to, raw, compat: "compat" in r ? r.compat : false, read: r };
  });
}

/** 切词并标出每个词是什么（位置精确，写回用） */
export function tokenizeInfo(info: string): InfoToken[] {
  return readAll(info).map(({ kind, from, to, raw, compat }) => ({ kind, from, to, raw, compat }));
}

/** 解析 info string */
export function parseInfo(info: string): CodeInfo {
  const out: CodeInfo = {
    lang: "", title: null, highlight: [], insert: [], delete: [], diff: null, words: [],
    fold: null, foldLabel: null, lineNumbers: null, startLine: 1, rest: [],
  };
  for (const t of readAll(info)) {
    const r = t.read;
    switch (r.kind) {
      case "lang":
        out.lang = t.raw;
        break;
      case "title":
        out.title = r.title;
        break;
      case "highlight":
        out.highlight = r.ranges;
        break;
      case "insert":
      case "delete":
        out[r.kind] = r.ranges;
        break;
      case "diff":
        out.diff = r.enabled;
        break;
      case "word":
        if (!out.words.includes(r.text)) out.words.push(r.text);
        break;
      case "fold":
        out.fold = r.mode;
        out.foldLabel = r.label;
        break;
      case "lineNumbers":
        out.lineNumbers = r.on;
        out.startLine = r.start;
        break;
      default:
        out.rest.push(t.raw);
    }
  }
  return out;
}

/** 写进参数以后的标题：一行、去掉两头空白；"" = 没有标题 */
export const cleanTitle = (title: string): string => title.replace(/[\r\n]+/g, " ").trim();

/** 标题 → 参数原文（t 是 cleanTitle 过的、不空）：双引号；标题里有 " 用单引号。写了读不回原样的返回原因 */
export function titleParam(t: string): { param: string } | InfoFail {
  if (t.includes("`")) return "backtick";
  if (!t.includes('"')) return { param: `title="${t}"` };
  return t.includes("'") ? "quotes" : { param: `title='${t}'` };
}

/** 改语言：只换第一个词；没有语言时插到最前面。返回 [] = 不用改，null = 不能这样改 */
export function setLang(info: string, lang: string): TextEdit[] | null {
  if (/[\s`]/.test(lang) || isParam(lang)) return null;
  const toks = readAll(info);
  const cur = toks[0]?.kind === "lang" ? toks[0] : null;
  if (!lang) {
    // 去掉语言后第一个参数会被当成语言，所以只在没有别的参数时允许
    if (!cur) return [];
    return toks.length > 1 ? null : [{ from: cur.from, to: cur.to, insert: "" }];
  }
  if (cur) return cur.raw === lang ? [] : [{ from: cur.from, to: cur.to, insert: lang }];
  const at = toks.length ? toks[0].from : info.length;
  return [{ from: at, to: at, insert: toks.length ? `${lang} ` : lang }];
}

/** 改 / 加 / 删标题：只动标题那一段（兼容写法改成标准写法）。返回 [] = 不用改，写不进去的返回原因 */
export function setTitle(info: string, title: string | null): TextEdit[] | InfoFail {
  const toks = readAll(info);
  const titles = toks.filter((t) => t.kind === "title");
  const want = cleanTitle(title ?? "");
  if (!want) {
    // 删除：每个标题参数连同它前面的空白（在最前面时连同后面的空白）一起删，重叠的合并
    const ranges: [number, number][] = [];
    for (const t of titles) {
      const i = toks.indexOf(t);
      if (i > 0) ranges.push([toks[i - 1].to, t.to]);
      else ranges.push([t.from, i + 1 < toks.length ? toks[i + 1].from : t.to]);
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push([r[0], r[1]]);
    }
    return merged.map(([from, to]) => ({ from, to, insert: "" }));
  }
  const p = titleParam(want);
  if (typeof p === "string") return p;
  const { param } = p;
  const last = titles[titles.length - 1];
  if (last) {
    const cur = last.read.kind === "title" ? last.read.title : null;
    return cur === want ? [] : [{ from: last.from, to: last.to, insert: param }];
  }
  const lang = toks[0]?.kind === "lang" ? toks[0] : null;
  if (lang) return [{ from: lang.to, to: lang.to, insert: ` ${param}` }];
  const at = toks.length ? toks[0].from : info.length;
  return [{ from: at, to: at, insert: toks.length ? `${param} ` : param }];
}

/** 按位置应用几处替换（互不重叠） */
export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  let out = text;
  for (const e of edits.slice().sort((a, b) => b.from - a.from)) out = out.slice(0, e.from) + e.insert + out.slice(e.to);
  return out;
}

/** 除了 skip，别的参数都和原来一个意思 */
function sameMeaning(a: string, b: string, skip: "lang" | "title"): boolean {
  const of = (info: string) => JSON.stringify({ ...parseInfo(info), [skip]: null });
  return of(a) === of(b);
}

/** 用户在语言列表里选了 lang */
export const editLang =
  (lang: string): InfoEdit =>
  (info) => {
    const edits = setLang(info, lang);
    if (!edits) return "params";
    const out = applyEdits(info, edits);
    return parseInfo(out).lang === lang && sameMeaning(info, out, "lang") ? edits : "params";
  };

/** 用户把标题改成 title（空 = 删掉） */
export const editTitle =
  (title: string): InfoEdit =>
  (info) => {
    const edits = setTitle(info, title);
    if (typeof edits === "string") return edits;
    const out = applyEdits(info, edits);
    return (parseInfo(out).title ?? "") === cleanTitle(title) && sameMeaning(info, out, "title") ? edits : "params";
  };
