/**
 * 找出笔记里所有围栏代码块（纯 TS，不碰 Obsidian / CM）。
 * 按 CommonMark 的规则扫描：围栏 ``` / ~~~（≥3 个，开头缩进 ≤3，反引号围栏的 info 里不能有反引号），
 * 结束围栏同字符、长度不少于开头、后面只能有空白；容器（引用、列表项）结束时代码块跟着结束。
 * 认容器：列表（空格 / tab 缩进）、引用、callout、多层引用、引用里的列表、列表里的引用。
 * 跳过：frontmatter、$$ 公式块、HTML 块（CommonMark 第 1～6 种）、四空格缩进代码块里的 ```。
 *
 * 另有「照 Obsidian 实时预览认」的扫法（findLiveFences，第 4 步探测 p_lenient / p_lenient2）。Obsidian 编辑器和 CommonMark 的出入：
 * - 不在引用里的代码块，打开后不管列表是否接得上，一直到结尾围栏或文末（列表里缩进写错的一行不会让代码块结束）；
 * - 结尾围栏的缩进：围栏自己占一行的，要和开头围栏的缩进**完全一样宽**；围栏和列表标记在同一行的（「- ```js」），
 *   结尾围栏缩进在这行的缩进到它 +4 之间都算；缩进宽度 tab 固定算 4；
 * - info 里有反引号，``` 和 ~~~ 都不算围栏。
 * 两种扫法认的不一样的代码块标 mismatch：显示照 Obsidian，所有要改写内容的操作都拒绝（2026-12-17 主人定）。
 */

export interface FenceBlock {
  /** 开头围栏行（0 起） */
  open: number;
  /** 结尾围栏行；-1 = 没有结尾围栏（到文末，或者外面的引用 / 列表先结束了） */
  close: number;
  /** 这个代码块占的最后一行（有结尾围栏就是它，否则是最后一行内容） */
  end: number;
  /** 内容行范围 [from, to) */
  from: number;
  to: number;
  char: "`" | "~";
  len: number;
  /** 开头那行围栏字符前面的原文（容器前缀 + 围栏自己的缩进） */
  prefix: string;
  /** 内容行应有的前缀：prefix 里的列表标记换成同样宽的空白 */
  contentPrefix: string;
  /** 引用层数（callout 也算） */
  quote: number;
  /** 在列表项里 */
  list: boolean;
  /** 在 callout 里（外面任意一层引用是 callout） */
  callout: boolean;
  /** info string（去掉两头空白） */
  info: string;
  /** info 在开头那行里的位置 [infoFrom, infoTo)；没有 info 时都是围栏字符后面 */
  infoFrom: number;
  infoTo: number;
  /** Obsidian 实时预览和 CommonMark（阅读视图）认的范围不一样：只显示，不改写。只有 findLiveFences 会标 true */
  mismatch: boolean;
}

export interface FenceOptions {
  /** 照 Obsidian 实时预览的规则认（见文件头） */
  live?: boolean;
}

/** 按行切开；\r\n 的 \r 不留在行里 */
export function splitLines(text: string): string[] {
  return text.split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
}

const isWs = (c: string | undefined) => c === " " || c === "\t";

/** 行首空白宽度，tab 固定算 4（不按 tab 停靠点；Obsidian 编辑器比结尾围栏缩进就这么算，p_lenient2 的 tab_c1） */
function flatIndent(s: string): number {
  let w = 0;
  for (let i = 0; i < s.length && isWs(s[i]); i++) w += s[i] === "\t" ? 4 : 1;
  return w;
}

/** 行内光标：按列走（tab 到 4 的倍数），可以停在 tab 中间 */
class Cursor {
  /** 当前字符下标 */
  k = 0;
  /** 当前字符的起始列 */
  kcol = 0;
  /** 当前列（停在 tab 中间时比 kcol 大） */
  col = 0;
  constructor(readonly s: string) {}

  copy(): Cursor {
    const c = new Cursor(this.s);
    c.k = this.k;
    c.kcol = this.kcol;
    c.col = this.col;
    return c;
  }
  ch(): string | undefined {
    return this.s[this.k];
  }
  /** 前进一列 */
  step(): void {
    if (this.k >= this.s.length) return;
    const w = this.s[this.k] === "\t" ? 4 - (this.kcol % 4) : 1;
    this.col++;
    if (this.col >= this.kcol + w) {
      this.k++;
      this.kcol = this.col;
    }
  }
  /** 从当前列起有几列空白 */
  indent(): number {
    let col = this.kcol;
    let k = this.k;
    while (isWs(this.s[k])) {
      col = this.s[k] === "\t" ? col + 4 - (col % 4) : col + 1;
      k++;
    }
    return col - this.col;
  }
  skip(cols: number): void {
    for (let i = 0; i < cols; i++) this.step();
  }
  skipWs(): void {
    this.skip(this.indent());
  }
  /** 剩下的都是空白 */
  blank(): boolean {
    for (let k = this.k; k < this.s.length; k++) if (!isWs(this.s[k])) return false;
    return true;
  }
  /** 跳过空白后的文字 */
  text(): string {
    let k = this.k;
    while (isWs(this.s[k])) k++;
    return this.s.slice(k);
  }
}

type Cont = { type: "quote"; callout: boolean } | { type: "list"; width: number };
type Leaf = "none" | "para" | "indented" | "fence" | "math" | "html";

const FENCE_OPEN = /^(`{3,}|~{3,})(.*)$/;
const THEMATIC = /^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const ATX = /^#{1,6}(?:[ \t]|$)/;
const SETEXT = /^(?:=+|-+)[ \t]*$/;
const LIST_MARK = /^(?:[-+*]|(\d{1,9})[.)])(?=[ \t]|$)/;
const CALLOUT = /^\[![^\]\s]+\]/;
const HTML_BLOCK_TAGS =
  "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
/** CommonMark HTML 块第 1～6 种：开头的样子、结束的样子（null = 到空行） */
const HTML_KINDS: [RegExp, RegExp | null][] = [
  [/^<(?:pre|script|style|textarea)(?:[ \t>]|$)/i, /<\/(?:pre|script|style|textarea)>/i],
  [/^<!--/, /-->/],
  [/^<\?/, /\?>/],
  [/^<![A-Za-z]/, />/],
  [/^<!\[CDATA\[/, /\]\]>/],
  [new RegExp(`^</?(?:${HTML_BLOCK_TAGS})(?:[ \\t>]|/>|$)`, "i"), null],
];

function htmlStart(text: string): number {
  return HTML_KINDS.findIndex(([start]) => start.test(text));
}

/** 文字（已去掉容器前缀）是不是能结束 char×len 开头的代码块的围栏行 */
export function isClosingFence(text: string, char: "`" | "~", len: number): boolean {
  const c = new Cursor(text);
  if (c.indent() > 3) return false;
  const t = c.text();
  let n = 0;
  while (t[n] === char) n++;
  return n >= len && /^[ \t]*$/.test(t.slice(n));
}

/** 从光标处（已过匹配上的容器）看，这一行会不会开始一个新块（决定段落懒续行） */
function startsBlock(cur: Cursor): boolean {
  if (cur.blank()) return true;
  if (cur.indent() > 3) return false;
  const t = cur.text();
  if (t.startsWith(">")) return true;
  if (THEMATIC.test(t) || ATX.test(t) || t.startsWith("$$")) return true;
  const f = FENCE_OPEN.exec(t);
  if (f && !(f[1][0] === "`" && f[2].includes("`"))) return true;
  const m = LIST_MARK.exec(t);
  // 能打断段落的列表项：不是空项，有序的从 1 开始
  if (m && !/^[ \t]*$/.test(t.slice(m[0].length)) && (m[1] === undefined || Number(m[1]) === 1)) return true;
  const h = htmlStart(t);
  return h >= 0;
}

/** 扫描整篇，按出现顺序返回所有围栏代码块 */
export function findFences(src: string | readonly string[], opts: FenceOptions = {}): FenceBlock[] {
  const lines = typeof src === "string" ? splitLines(src) : src;
  const live = opts.live === true;
  /** 照 Obsidian 认结尾围栏用：null = 按 CommonMark（引用里的代码块，或者不是 live） */
  let lax: { marker: boolean; ref: number } | null = null;
  const out: FenceBlock[] = [];
  const stack: Cont[] = [];
  let leaf: Leaf = "none";
  let htmlEnd: RegExp | null = null;
  let cur: Omit<FenceBlock, "close" | "end" | "from" | "to" | "mismatch"> | null = null;

  const finish = (close: number, to: number) => {
    if (!cur) return;
    out.push({ ...cur, close, end: close >= 0 ? close : to - 1, from: cur.open + 1, to, mismatch: false });
    cur = null;
    lax = null;
  };

  let start = 0;
  if (lines.length > 1 && lines[0].trimEnd() === "---") {
    const endFm = lines.findIndex((l, i) => i > 0 && l.trimEnd() === "---");
    if (endFm > 0) start = endFm + 1;
  }

  for (let ln = start; ln < lines.length; ln++) {
    const line = lines[ln];
    const c = new Cursor(line);

    // 1. 已经打开的容器这一行还接得上吗
    let matched = 0;
    for (const ct of stack) {
      if (ct.type === "quote") {
        if (c.indent() > 3) break;
        const probe = c.copy();
        probe.skipWs();
        if (probe.ch() !== ">") break;
        c.skipWs();
        c.step();
        if (isWs(c.ch())) c.step();
      } else if (c.blank()) {
        // 空行留在列表项里
      } else {
        const need = ct.width - c.col;
        if (c.indent() < need) break;
        c.skip(need);
      }
      matched++;
    }
    const all = matched === stack.length;

    // 2. 正在代码块 / 公式 / HTML 块里
    if (leaf === "fence" && cur && lax) {
      const w = flatIndent(line);
      const ok = lax.marker ? w >= lax.ref && w <= lax.ref + 4 : w === lax.ref;
      if (ok && isClosingFence(line.trimStart(), cur.char, cur.len)) {
        finish(ln, ln);
        leaf = "none";
        if (!all) stack.length = matched;
      }
      continue;
    }
    if (leaf === "fence" && cur) {
      const fc: NonNullable<typeof cur> = cur;
      if (all) {
        if (c.indent() <= 3 && isClosingFence(c.text(), fc.char, fc.len)) {
          finish(ln, ln);
          leaf = "none";
        }
        continue;
      }
      finish(-1, ln);
      leaf = "none";
    } else if (leaf === "math") {
      if (all) {
        if (c.text().includes("$$")) leaf = "none";
        continue;
      }
      leaf = "none";
    } else if (leaf === "html") {
      if (all) {
        if (htmlEnd ? htmlEnd.test(line) : c.blank()) leaf = "none";
        continue;
      }
      leaf = "none";
    } else if (leaf === "para" && !all && !startsBlock(c)) {
      // 段落的懒续行：容器保持
      continue;
    }
    if (!all) {
      stack.length = matched;
      leaf = "none";
    }

    // 3. 开新的容器（引用、列表项）
    const marks: [number, number][] = [];
    for (;;) {
      if (c.indent() > 3) break;
      const probe = c.copy();
      probe.skipWs();
      const t = probe.text();
      if (t.startsWith(">")) {
        c.skipWs();
        c.step();
        if (isWs(c.ch())) c.step();
        stack.push({ type: "quote", callout: CALLOUT.test(c.text()) });
        leaf = "none";
        continue;
      }
      if (THEMATIC.test(t)) break;
      const m = LIST_MARK.exec(t);
      if (!m) break;
      const emptyItem = /^[ \t]*$/.test(t.slice(m[0].length));
      if (leaf === "para" && (emptyItem || (m[1] !== undefined && Number(m[1]) !== 1))) break;
      c.skipWs();
      const markFrom = c.k;
      c.skip(m[0].length);
      marks.push([markFrom, c.k]);
      const markEnd = c.col;
      const n = c.indent();
      const width = emptyItem || n >= 5 ? markEnd + 1 : markEnd + n;
      c.skip(Math.min(n, width - markEnd));
      stack.push({ type: "list", width });
      leaf = "none";
    }

    // 4. 这一行的叶子块
    if (c.blank()) {
      leaf = "none";
      continue;
    }
    const ind = c.indent();
    if (ind >= 4) {
      if (leaf !== "para") leaf = "indented";
      continue;
    }
    const t = c.text();
    const f = FENCE_OPEN.exec(t);
    if (f && !((live || f[1][0] === "`") && f[2].includes("`"))) {
      c.skipWs();
      const inQuote = stack.some((s) => s.type === "quote");
      lax = live && !inQuote ? (marks.length > 0 ? { marker: true, ref: flatIndent(line) } : { marker: false, ref: flatIndent(line.slice(0, c.k)) }) : null;
      const at = c.k;
      const prefixChars = line.slice(0, at).split("");
      for (const [a, b] of marks) for (let i = a; i < b; i++) prefixChars[i] = " ";
      const contentPrefix = prefixChars.join("");
      const afterFence = at + f[1].length;
      const rawInfo = line.slice(afterFence);
      const lead = rawInfo.length - rawInfo.trimStart().length;
      const info = rawInfo.trim();
      const infoFrom = info ? afterFence + lead : afterFence;
      cur = {
        open: ln,
        char: f[1][0] as "`" | "~",
        len: f[1].length,
        prefix: line.slice(0, at),
        contentPrefix,
        quote: stack.filter((s) => s.type === "quote").length,
        list: stack.some((s) => s.type === "list"),
        callout: stack.some((s) => s.type === "quote" && s.callout),
        info,
        infoFrom,
        infoTo: infoFrom + info.length,
      };
      leaf = "fence";
      continue;
    }
    if (t.startsWith("$$")) {
      leaf = t.slice(2).includes("$$") ? "none" : "math";
      continue;
    }
    const h = htmlStart(t);
    if (h >= 0) {
      htmlEnd = HTML_KINDS[h][1];
      leaf = htmlEnd && htmlEnd.test(t) ? "none" : "html";
      continue;
    }
    if (ATX.test(t) || THEMATIC.test(t) || (leaf === "para" && SETEXT.test(t))) {
      leaf = "none";
      continue;
    }
    leaf = "para";
  }
  finish(-1, lines.length);
  return out;
}

/**
 * 照 Obsidian 实时预览认代码块（显示用），并和 CommonMark 的结果对照：开头、结尾不一样的标 mismatch。
 * 只有 CommonMark 认、Obsidian 不认的块不在结果里（编辑器里本来就不是代码块）。
 */
export function findLiveFences(src: string | readonly string[]): FenceBlock[] {
  const lines = typeof src === "string" ? splitLines(src) : src;
  const live = findFences(lines, { live: true });
  const cm = findFences(lines);
  let j = 0;
  for (const b of live) {
    while (j < cm.length && cm[j].open < b.open) j++;
    const o = cm[j];
    b.mismatch = !o || o.open !== b.open || o.close !== b.close || o.end !== b.end;
  }
  return live;
}

/** 能不能改写这个代码块的内容（格式化、改标题 / 语言、多行编辑增强）：认不准的一律不改 */
export function canRewrite(block: FenceBlock): boolean {
  return !block.mismatch;
}

/** 第 line 行所在的代码块（含两条围栏行）；不在代码块里返回 null */
export function fenceAt(blocks: readonly FenceBlock[], line: number): FenceBlock | null {
  let lo = 0;
  let hi = blocks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = blocks[mid];
    if (line < b.open) hi = mid - 1;
    else if (line > b.end) lo = mid + 1;
    else return b;
  }
  return null;
}

/** 第 line 行是不是这个代码块的内容行（不含围栏行） */
export function inContent(block: FenceBlock, line: number): boolean {
  return line >= block.from && line < block.to;
}
