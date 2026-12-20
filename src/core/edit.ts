/**
 * 编辑增强（规划 F5）：按键 / 命令 → 要改哪些地方（纯 TS，不碰 CM）。
 * 每个 plan* 都先要 locateAll 认准：所有光标都在代码块的内容行里、代码块的范围没有歧义、每行的容器前缀整齐；
 * 改动只落在内容行里，新行补上容器前缀（列表缩进、>），引用里的空行也带 >。
 * 返回 null = 不归我们管，交还原生。
 */
import { toggleComment } from "./comment";
import { canRewrite, type FenceBlock, fenceAt, inContent } from "./fence";
import { backspaceCount, dedentAll, dedentCount, enterRule, isBlank, leadingWs, matchOpener, tabText } from "./indent";
import { parseInfo } from "./info";
import { commentFor } from "./lang";
import { blankPrefix, blockBody, isBlankFor, matchPrefix } from "./prefix";

export interface Pos {
  line: number;
  ch: number;
}
export interface Sel {
  anchor: Pos;
  head: Pos;
}
export interface Edit {
  from: Pos;
  to: Pos;
  insert: string;
  /** 光标正好在这里时留在插入的文字前面（默认跟到后面） */
  stay?: boolean;
}
export interface Plan {
  /** 按位置从前到后，互不重叠 */
  edits: Edit[];
  /** 第 i 个光标改完以后的位置：第 edit 处改动插入的文字里第 at 个字符；null = 跟着改动挪 */
  carets: ({ edit: number; at: number } | null)[];
}

/** 一个光标 / 选区在代码块里的位置：row = 第几行内容（0 起），col = 去掉前缀后的列（负数 = 在前缀里） */
interface Spot {
  body: Body;
  a: { row: number; col: number };
  b: { row: number; col: number };
  empty: boolean;
}
interface Body {
  block: FenceBlock;
  lang: string;
  rows: string[];
  /** 每行前缀的原文 */
  pre: string[];
  /** 比前缀还短的空行（只有 > 或什么都没有） */
  short: boolean[];
}
export type Located = Spot[];
/** outside = 有光标不在代码块内容里；mismatch = 范围有歧义；uneven = 前缀不整齐 */
export type Refusal = "outside" | "mismatch" | "uneven";

const before = (a: Pos, b: Pos) => a.line < b.line || (a.line === b.line && a.ch <= b.ch);

export function locateAll(lines: readonly string[], blocks: readonly FenceBlock[], sels: readonly Sel[]): Located | Refusal {
  const ranges = sels.map((s) => (before(s.anchor, s.head) ? [s.anchor, s.head] : [s.head, s.anchor]));
  const hit = ranges.map(([a, b]) => {
    const block = fenceAt(blocks, a.line);
    return block && inContent(block, a.line) && inContent(block, b.line) ? block : null;
  });
  if (!hit.length || hit.some((b) => !b)) return "outside";
  if (hit.some((b) => !canRewrite(b!))) return "mismatch";
  const bodies = new Map<FenceBlock, Body>();
  for (const block of hit as FenceBlock[]) {
    if (bodies.has(block)) continue;
    const s = blockBody(lines, block);
    if (!s) return "uneven";
    bodies.set(block, { block, lang: parseInfo(block.info).lang, rows: s.body, pre: s.prefixes, short: s.blank });
  }
  return ranges.map(([a, b], i) => {
    const body = bodies.get(hit[i]!)!;
    const at = (p: Pos) => {
      const row = p.line - body.block.from;
      return { row, col: body.short[row] ? 0 : p.ch - body.pre[row].length };
    };
    return { body, a: at(a), b: at(b), empty: a.line === b.line && a.ch === b.ch };
  });
}

/** 内容里的位置 → 整篇里的位置 */
const pos = (b: Body, row: number, col: number): Pos => ({ line: b.block.from + row, ch: b.pre[row].length + col });
/** 这一行新起一行时用的前缀：照这行自己的写法，空行只有 > 的用标准前缀 */
const newPrefix = (b: Body, row: number): string => (b.short[row] ? b.block.contentPrefix : b.pre[row]);
/** 在这一行的内容前面写字：空行缺的前缀要一起补上，所以从行首换起 */
const lead = (b: Body, row: number): { from: Pos; text: string } =>
  b.short[row] ? { from: { line: b.block.from + row, ch: 0 }, text: b.block.contentPrefix } : { from: pos(b, row, 0), text: "" };

/** 排好序、查重叠；有重叠（两个光标挨得太近）就不处理 */
function finish(edits: Edit[], carets: Plan["carets"]): Plan | null {
  const order = edits.map((_, i) => i).sort((x, y) => edits[x].from.line - edits[y].from.line || edits[x].from.ch - edits[y].from.ch || x - y);
  const sorted = order.map((i) => edits[i]);
  for (let i = 1; i < sorted.length; i++) if (!before(sorted[i - 1].to, sorted[i].from)) return null;
  return { edits: sorted, carets: carets.map((c) => c && { edit: order.indexOf(c.edit), at: c.at }) };
}

export type UnitOf = (rows: readonly string[], lang: string) => string;

/** 回车。顶层没有容器、又只是保持缩进的，原生已经做对，返回 null */
export function planEnter(spots: Located, unitOf: UnitOf): Plan | null {
  const edits: Edit[] = [];
  const carets: Plan["carets"] = [];
  let ours = false;
  for (const s of spots) {
    const { body, a, b } = s;
    if (a.col < 0 || b.col < 0) return null;
    const left = body.rows[a.row].slice(0, a.col);
    const right = body.rows[b.row].slice(b.col);
    const rule = enterRule(left, right, body.lang);
    const nl = "\n" + newPrefix(body, a.row) + leadingWs(left);
    if (rule !== "keep" || body.block.contentPrefix !== "") ours = true;
    const skip = rule === "keep" ? 0 : leadingWs(right).length;
    const mid = rule === "keep" ? nl : nl + unitOf(body.rows, body.lang);
    carets.push({ edit: edits.length, at: mid.length });
    edits.push({ from: pos(body, a.row, a.col), to: pos(body, b.row, b.col + skip), insert: rule === "split" ? mid + nl : mid });
  }
  return ours ? finish(edits, carets) : null;
}

/** 在只有空白的行首输入右括号：缩进对齐到和它配对的那行 */
export function planClose(spots: Located, ch: string): Plan | null {
  const edits: Edit[] = [];
  const carets: Plan["carets"] = [];
  let ours = false;
  for (const { body, a, empty } of spots) {
    const row = body.rows[a.row];
    if (!empty || a.col < 0 || !isBlank(row.slice(0, a.col)) || row.slice(a.col).startsWith(ch)) return null;
    const indent = matchOpener(body.rows, a.row, ch, body.lang);
    if (indent === null) return null;
    if (body.short[a.row] || indent !== row.slice(0, a.col)) ours = true;
    const l = lead(body, a.row);
    const insert = l.text + indent + ch;
    carets.push({ edit: edits.length, at: insert.length });
    edits.push({ from: l.from, to: pos(body, a.row, a.col), insert });
  }
  return ours ? finish(edits, carets) : null;
}

/**
 * 退格：光标前全是缩进时退一级；在容器（列表、引用）里的行首时接到上一行——原生会删掉容器的缩进或 >，这一行就掉出代码块了。
 * 第一行内容的行首（上面是围栏行）：列表、引用里拦住、按了没反应（2026-12-17 主人定）。
 * 原生在列表里按一次、引用里按两次，这一行就掉出代码块。
 */
export function planBackspace(spots: Located, unitOf: UnitOf): Plan | null {
  const edits: Edit[] = [];
  for (const { body, a, empty } of spots) {
    if (!empty || a.col < 0) return null;
    const ws = body.rows[a.row].slice(0, a.col);
    if (!isBlank(ws)) return null;
    if (ws) {
      const n = backspaceCount(ws, unitOf(body.rows, body.lang));
      edits.push({ from: pos(body, a.row, a.col - n), to: pos(body, a.row, a.col), insert: "" });
    } else if (body.block.contentPrefix === "") {
      return null;
    } else if (a.row === 0) {
      continue;
    } else if (body.short[a.row - 1] && !body.short[a.row]) {
      // 上一行是只有 > 的空行：删掉那一行，留着这一行自己的前缀
      edits.push({ from: { line: body.block.from + a.row - 1, ch: 0 }, to: { line: body.block.from + a.row, ch: 0 }, insert: "" });
    } else {
      edits.push({ from: pos(body, a.row - 1, body.rows[a.row - 1].length), to: pos(body, a.row, 0), insert: "" });
    }
  }
  return finish(edits, spots.map(() => null));
}

/** 选区碰到的行：选到下一行行首的，那一行不算 */
function touched(s: Spot): number[] {
  const last = !s.empty && s.b.row > s.a.row && s.b.col <= 0 ? s.b.row - 1 : s.b.row;
  return Array.from({ length: last - s.a.row + 1 }, (_, i) => s.a.row + i);
}

/** 几个光标碰到的行，按代码块合并去重 */
function rowsByBody(spots: Located): Map<Body, number[]> {
  const out = new Map<Body, number[]>();
  for (const s of spots) out.set(s.body, [...new Set([...(out.get(s.body) ?? []), ...touched(s)])].sort((x, y) => x - y));
  return out;
}

/** Tab：没选中在光标处插一级；选中了（哪怕在一行里）整行缩进，空行不动 */
export function planTab(spots: Located, unitOf: UnitOf): Plan | null {
  const edits: Edit[] = [];
  const carets: Plan["carets"] = [];
  for (const { body, a, empty } of spots) {
    if (!empty) {
      carets.push(null);
      continue;
    }
    const unit = unitOf(body.rows, body.lang);
    const col = Math.max(a.col, 0);
    const text = tabText(body.rows[a.row].slice(0, col), unit);
    const l = body.short[a.row] ? lead(body, a.row) : { from: pos(body, a.row, col), text: "" };
    carets.push({ edit: edits.length, at: l.text.length + text.length });
    edits.push({ from: l.from, to: pos(body, a.row, col), insert: l.text + text });
  }
  for (const [body, rows] of rowsByBody(spots.filter((s) => !s.empty))) {
    const unit = unitOf(body.rows, body.lang);
    for (const r of rows) if (!isBlank(body.rows[r])) edits.push({ from: pos(body, r, 0), to: pos(body, r, 0), insert: unit });
  }
  return finish(edits, carets);
}

/** Shift+Tab：碰到的行各退一级；已经没有缩进的不动，也不交还原生（原生会接着删列表的缩进） */
export function planOutdent(spots: Located, unitOf: UnitOf): Plan | null {
  const edits: Edit[] = [];
  for (const [body, rows] of rowsByBody(spots)) {
    const unit = unitOf(body.rows, body.lang);
    for (const r of rows) {
      const n = dedentCount(body.rows[r], unit);
      if (n) edits.push({ from: pos(body, r, 0), to: pos(body, r, n), insert: "" });
    }
  }
  return finish(edits, spots.map(() => null));
}

/** 切换行注释；unknown = 不知道这个语言的注释写法；nested = 行里已经有注释，再包一层会坏 */
export function planComment(spots: Located): Plan | null | { error: "unknown" | "nested"; lang: string } {
  const edits: Edit[] = [];
  const carets: Plan["carets"] = spots.map(() => null);
  for (const [body, rows] of rowsByBody(spots)) {
    const style = commentFor(body.lang);
    if (!style) return { error: "unknown", lang: body.lang };
    if (rows.every((r) => isBlank(body.rows[r]))) {
      // 空行：写上注释符号，光标放好等着打字。几行空行只在第一行写
      const r = rows[0];
      const l = lead(body, r);
      const head = l.text + body.rows[r] + ("line" in style ? style.line : style.block[0]) + " ";
      spots.forEach((s, i) => {
        if (s.body === body) carets[i] = { edit: edits.length, at: head.length };
      });
      edits.push({ from: l.from, to: pos(body, r, body.rows[r].length), insert: head + ("line" in style ? "" : " " + style.block[1]) });
      continue;
    }
    const got = toggleComment(rows.map((row) => ({ row, text: body.rows[row] })), style);
    if (got === "nested") return { error: "nested", lang: body.lang };
    for (const e of got) edits.push({ from: pos(body, e.row, e.at), to: pos(body, e.row, e.at + e.del), insert: e.ins, stay: e.tail });
  }
  return finish(edits, carets);
}

/**
 * 粘贴多行。align：去掉粘贴内容的公共缩进，第 2 行起对齐到光标所在位置的缩进；
 * 不 align（粘贴为纯文本）：文字原样，只补容器前缀，没有容器的交还原生。
 */
export function planPaste(spots: Located, text: string, align: boolean): Plan | null {
  const parts = text.replace(/\r\n?/g, "\n").split("\n");
  if (parts.length < 2 || (spots.length > 1 && spots.length === parts.length)) return null;
  if (!align && spots.every((s) => s.body.block.contentPrefix === "")) return null;
  const rows = align ? dedentAll(parts) : parts;
  const edits: Edit[] = [];
  const carets: Plan["carets"] = [];
  for (const { body, a, b } of spots) {
    const col = Math.max(a.col, 0);
    const prefix = newPrefix(body, a.row);
    const indent = align ? leadingWs(body.rows[a.row].slice(0, col)) : "";
    const l = body.short[a.row] ? lead(body, a.row) : { from: pos(body, a.row, col), text: "" };
    const insert = rows
      .map((r, i) => {
        if (i === 0) return l.text + r;
        if (i < rows.length - 1) return r === "" ? blankPrefix(prefix) : prefix + indent + r;
        // 最后一行接着选区后面剩下的文字：选到了那一行的行首，它自己带着缩进
        return prefix + (r === "" && b.row > a.row && b.col <= 0 ? "" : indent) + r;
      })
      .join("\n");
    carets.push({ edit: edits.length, at: insert.length });
    edits.push({ from: l.from, to: pos(body, b.row, Math.max(b.col, b.row === a.row ? col : 0)), insert });
  }
  return finish(edits, carets);
}

/** 光标（选区）都在同一个代码块里：这个代码块的内容范围（不含围栏行）；已经正好选中它、或者没有内容，返回 null */
export function planSelectAll(lines: readonly string[], blocks: readonly FenceBlock[], sels: readonly Sel[]): Sel | null {
  const block = sels.length ? fenceAt(blocks, sels[0].anchor.line) : null;
  if (!block || !sels.every((s) => inContent(block, s.anchor.line) && inContent(block, s.head.line))) return null;
  const first = lines[block.from];
  const at = matchPrefix(first, block.contentPrefix);
  const from: Pos = { line: block.from, ch: at >= 0 ? at : isBlankFor(first, block.contentPrefix) ? first.length : 0 };
  const to: Pos = { line: block.to - 1, ch: lines[block.to - 1].length };
  const same = (x: Pos, y: Pos) => x.line === y.line && x.ch === y.ch;
  if (same(from, to)) return null;
  if (sels.length === 1) {
    const { anchor, head } = sels[0];
    if ((same(anchor, from) && same(head, to)) || (same(anchor, to) && same(head, from))) return null;
  }
  return { anchor: from, head: to };
}
