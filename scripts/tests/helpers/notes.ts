/**
 * safety 压力测试的框架（规划 4.6 第 9 条）：
 * - randomNote(seed)：随机生成一篇带各种容器、各种围栏的笔记，同时记下「应该找到哪些代码块、内容是什么」；
 * - rewriteAll(text, fn)：对每个代码块剥前缀 → fn 改内容 → 加回前缀，返回新全文和每块的结果；
 * - checkRewrite(text, fn)：改完以后检查「块外逐字不变、块内前缀完整（重新扫描能读回 fn 的结果）」。
 * 后面做格式化、编辑增强时，把真正的改写函数接进 checkRewrite 就能复用。
 */
import assert from "node:assert/strict";
import { findFences, isClosingFence, splitLines, type FenceBlock } from "../../../src/core/fence";
import { blockBody, replaceBody } from "../../../src/core/prefix";

type Replace = (lines: readonly string[], block: FenceBlock, body: readonly string[]) => string[] | null;

/** 可复现的伪随机数（mulberry32） */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)];
  const chance = (p: number) => next() < p;
  return { next, int, pick, chance };
}
export type Rng = ReturnType<typeof rng>;

/** 应该找到的一个代码块：开头那行的行号、去掉前缀后的内容（null = 前缀故意写乱，应当拒绝改写） */
export interface ExpectedBlock {
  open: number;
  body: string[] | null;
  closed: boolean;
}

export interface Note {
  text: string;
  blocks: ExpectedBlock[];
}

interface Container {
  /** 在代码块前面先写的几行（列表项、callout 标题），每行原文 */
  lead: string[];
  /** 开头围栏行在围栏字符前面的原文 */
  open: string;
  /** 内容行前缀 */
  content: string;
  /** 内容里空行的几种合法写法 */
  blanks: string[];
  /** 这个容器后面要怎么收尾，保证下一段不被吞进来 */
  tail: string[];
}

const CONTAINERS: ((r: Rng) => Container)[] = [
  (r) => {
    const ind = r.pick(["", "", " ", "  ", "   "]);
    return { lead: r.chance(0.5) ? ["段落文字"] : [], open: ind, content: ind, blanks: ["", ind], tail: [""] };
  },
  (r) => (r.chance(0.5)
    ? { lead: [], open: "- ", content: "  ", blanks: ["", "  "], tail: ["", "end.", ""] }
    : { lead: ["- 列表项"], open: "  ", content: "  ", blanks: ["", "  "], tail: ["", "end.", ""] }),
  (r) => (r.chance(0.5)
    ? { lead: [], open: "1. ", content: "   ", blanks: ["", "   "], tail: ["", "end.", ""] }
    : { lead: ["10. 编号"], open: "    ", content: "    ", blanks: ["", "    "], tail: ["", "end.", ""] }),
  () => ({ lead: ["- a"], open: "\t", content: "\t", blanks: ["", "\t"], tail: ["", "end.", ""] }),
  () => ({ lead: ["- a", "\t- b"], open: "\t  ", content: "\t  ", blanks: ["", "\t  "], tail: ["", "end.", ""] }),
  (r) => (r.chance(0.7)
    ? { lead: [], open: "> ", content: "> ", blanks: [">", "> "], tail: [""] }
    : { lead: [], open: ">", content: ">", blanks: [">"], tail: [""] }),
  (r) => ({ lead: [r.pick(["> [!note] 标题", "> [!tip]- 折叠", "> [!warning]"])], open: "> ", content: "> ", blanks: [">", "> "], tail: [""] }),
  () => ({ lead: [], open: "> > ", content: "> > ", blanks: ["> >", ">>", "> > "], tail: [""] }),
  (r) => (r.chance(0.5)
    ? { lead: [], open: "> - ", content: ">   ", blanks: [">", ">   "], tail: [""] }
    : { lead: ["> - x"], open: ">   ", content: ">   ", blanks: [">"], tail: [""] }),
  () => ({ lead: ["- x"], open: "  > ", content: "  > ", blanks: ["  >", "  > "], tail: ["", "end.", ""] }),
];

const INFOS = ["", "js", "ts title=\"接口 封装\" {1,3-5} fold", "python fold=false", "md showLineNumbers=10", "sql title:x hl:2 ln:false", "yaml ins={2} /x/"];
/** 内容里的刁钻行（都不会提前结束代码块，按围栏字符和长度挑） */
function trickyLine(r: Rng, char: string, len: number): string {
  const other = char === "`" ? "~" : "`";
  const pool = [
    "const a = 1;",
    "  if (x) {",
    "\treturn y;",
    "    deep",
    "# 不是标题",
    "- 不是列表",
    "> 不是引用",
    "$$",
    "---",
    "<div>",
    char.repeat(len) + "js",
    char.repeat(len) + " x",
    other.repeat(3),
    other.repeat(4),
    char.repeat(2),
    "中文 内容",
    "    " + char.repeat(len),
  ];
  if (len > 3) pool.push(char.repeat(3), char.repeat(len - 1));
  return r.pick(pool);
}

function noise(r: Rng): string[] {
  return r.pick([
    ["普通段落", ""],
    ["# 标题", ""],
    ["$$", "```", "x^2", "$$", ""],
    ["<!--", "```", "-->", ""],
    ["行内 ```js``` 代码", ""],
    ["    缩进代码块里的", "    ```", ""],
    ["| a | b |", "| - | - |", ""],
    [""],
  ]);
}

export function randomNote(seed: number): Note {
  const r = rng(seed);
  const lines: string[] = [];
  const blocks: ExpectedBlock[] = [];
  if (r.chance(0.3)) lines.push("---", "tags: [a]", "x: ```", "---", "");
  const count = 1 + r.int(6);
  for (let k = 0; k < count; k++) {
    if (r.chance(0.6)) lines.push(...noise(r));
    const c = r.pick(CONTAINERS)(r);
    lines.push(...c.lead);
    const char = r.chance(0.75) ? "`" : "~";
    const len = r.pick([3, 3, 3, 4, 5]);
    let info = r.pick(INFOS);
    if (char === "`") info = info.replace(/`/g, "");
    const open = lines.length;
    lines.push(c.open + char.repeat(len) + (info && r.chance(0.3) ? " " : "") + info);
    const body: string[] = [];
    const n = r.int(6);
    // 故意写乱：顶格围栏缩进 2～3 格，内容只缩进 1 格（CommonMark 认这是内容，但前缀不整齐，应当拒绝）
    const messy = c.open.length >= 2 && /^ +$/.test(c.open) && c.lead.length === 0 && n > 0 && r.chance(0.3);
    for (let i = 0; i < n; i++) {
      if (r.chance(0.2)) {
        const b = r.pick(c.blanks);
        lines.push(b);
        body.push(b.length > c.content.length ? b.slice(c.content.length) : "");
      } else {
        let t = trickyLine(r, char, len);
        // >``` 开头的引用里，> 后面的一个空格属于引用：「    ```」只算缩进 3 格，会结束代码块，生成时避开
        if (c.content.endsWith(">") && /^[ \t]/.test(t) && isClosingFence(t.slice(1), char === "`" ? "`" : "~", len)) t = "x" + t;
        lines.push(c.content + t);
        body.push(t);
      }
    }
    if (messy) lines.push(" x" + "y".repeat(r.int(3)));
    const last = k === count - 1;
    const closed = !(last && r.chance(0.15));
    if (closed) lines.push(c.content + char.repeat(len + r.int(2)) + (r.chance(0.2) ? "  " : ""));
    blocks.push({ open, body: messy ? null : body, closed });
    if (closed) lines.push(...c.tail);
  }
  return { text: lines.join("\n"), blocks };
}

/** 对每个能改的代码块执行 fn，从后往前替换；返回新全文和每块的旧 / 新内容 */
export function rewriteAll(text: string, fn: (body: string[], block: FenceBlock) => string[], replace: Replace = replaceBody) {
  let lines = splitLines(text);
  const blocks = findFences(lines);
  const results: { open: number; before: string[] | null; after: string[] | null }[] = [];
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    const s = blockBody(lines, b);
    if (!s) {
      results.unshift({ open: b.open, before: null, after: null });
      continue;
    }
    const after = fn([...s.body], b);
    const next = replace(lines, b, after);
    if (replace === replaceBody) assert.ok(next, `第 ${b.open + 1} 行的代码块剥得开却换不回去`);
    if (!next) {
      // 守卫拒绝了：这块不改
      results.unshift({ open: b.open, before: s.body, after: null });
      continue;
    }
    lines = next;
    results.unshift({ open: b.open, before: s.body, after });
  }
  return { text: lines.join("\n"), results };
}

/**
 * 改写不变量：
 * 1. 每块的围栏行和块外的行逐字不变（按块对应着比）；
 * 2. 重新扫描，代码块个数一样，每块读回来的内容正好是 fn 给的结果（前缀完整、没有断块）；
 * 3. fn 是恒等时整篇逐字不变。
 */
export function checkRewrite(text: string, fn: (body: string[], block: FenceBlock) => string[], label = "", replace: Replace = replaceBody) {
  const before = splitLines(text);
  const oldBlocks = findFences(before);
  const { text: out, results } = rewriteAll(text, fn, replace);
  const after = splitLines(out);
  const newBlocks = findFences(after);
  assert.equal(newBlocks.length, oldBlocks.length, `${label} 代码块个数变了\n${out}`);
  let shift = 0;
  let prevOld = 0;
  let prevNew = 0;
  for (let i = 0; i < oldBlocks.length; i++) {
    const o = oldBlocks[i];
    const n = newBlocks[i];
    assert.equal(n.open, o.open + shift, `${label} 第 ${i} 块开头位置不对`);
    // 上一块内容之后到这一块内容之前（含围栏行）逐字不变
    assert.deepEqual(after.slice(prevNew, n.from), before.slice(prevOld, o.from), `${label} 第 ${i} 块前面的文字变了`);
    const got = blockBody(after, n);
    const want = results[i].after ?? results[i].before;
    if (results[i].after) {
      assert.ok(got, `${label} 第 ${i} 块改完前缀不整齐了\n${out}`);
      assert.deepEqual(got.body, want, `${label} 第 ${i} 块内容读回来不一样\n${out}`);
    } else {
      assert.deepEqual(after.slice(n.from, n.to), before.slice(o.from, o.to), `${label} 第 ${i} 块拒绝改写却变了`);
    }
    shift += n.to - n.from - (o.to - o.from);
    prevOld = o.to;
    prevNew = n.to;
  }
  assert.deepEqual(after.slice(prevNew), before.slice(prevOld), `${label} 最后一块后面的文字变了`);
  return { out, results };
}
