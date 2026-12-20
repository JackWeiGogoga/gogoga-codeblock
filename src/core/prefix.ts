/**
 * 容器前缀（列表缩进、> 引用、callout、多层引用）的剥掉和加回（纯 TS）。
 * 规划 4.6 第 2 条：改写前检查每一内容行都以同样的前缀开头（空行允许只有 > 或完全为空），
 * 有一行不符合就整块不处理；改写时剥掉前缀 → 处理 → 加回前缀，空行按原来的写法补回（引用里的空行必须补 >）。
 * 「同样的前缀」：> 的位置一样，空白按列宽算（tab 到 4 的倍数），所以 tab 和 4 个空格算一样；
 * 每行加回时用它自己原来的写法，新多出来的行用标准前缀。
 */
import { findFences, type FenceBlock } from "./fence";

export interface Stripped {
  /** 标准前缀（代码块的 contentPrefix） */
  prefix: string;
  /** 去掉前缀后的内容 */
  body: string[];
  /** 每行原来的前缀原文（空行是整行原文） */
  prefixes: string[];
  /** 这一行是比前缀还短的空行（只有 > 或什么都没有） */
  blank: boolean[];
}

const nextCol = (col: number, c: string) => (c === "\t" ? col + 4 - (col % 4) : col + 1);
const isWs = (c: string | undefined) => c === " " || c === "\t";

/** line 是否以 prefix 开头（> 位置一样，空白按列宽算）；是就返回内容开始的下标，否则 -1 */
export function matchPrefix(line: string, prefix: string): number {
  let li = 0;
  let lcol = 0;
  let pi = 0;
  let pcol = 0;
  while (pi < prefix.length) {
    if (isWs(prefix[pi])) {
      let target = pcol;
      while (pi < prefix.length && isWs(prefix[pi])) target = nextCol(target, prefix[pi++]);
      while (lcol < target) {
        const c = line[li];
        if (!isWs(c)) return -1;
        lcol = nextCol(lcol, c);
        li++;
      }
      // tab 跨过了前缀末尾：拆不开
      if (lcol !== target) return -1;
      pcol = target;
    } else {
      if (line[li] !== prefix[pi]) return -1;
      li++;
      pi++;
      lcol++;
      pcol++;
    }
  }
  return li;
}

const quoteCount = (s: string) => s.split(">").length - 1;

/** line 是不是这个前缀下的空行（只有 > 和空白，> 的个数和前缀一样） */
export function isBlankFor(line: string, prefix: string): boolean {
  return /^[ \t>]*$/.test(line) && quoteCount(line) === quoteCount(prefix);
}

/** 新出现的空行用的前缀：去掉末尾空白（引用里是 >，列表里是空的） */
export function blankPrefix(prefix: string): string {
  return prefix.replace(/[ \t]+$/, "");
}

/** 剥掉前缀；有一行对不上返回 null（整块不处理） */
export function stripPrefix(lines: readonly string[], prefix: string): Stripped | null {
  const out: Stripped = { prefix, body: [], prefixes: [], blank: [] };
  for (const line of lines) {
    const at = matchPrefix(line, prefix);
    if (at >= 0) {
      out.prefixes.push(line.slice(0, at));
      out.body.push(line.slice(at));
      out.blank.push(false);
    } else if (isBlankFor(line, prefix)) {
      out.prefixes.push(line);
      out.body.push("");
      out.blank.push(true);
    } else {
      return null;
    }
  }
  return out;
}

/**
 * 加回前缀：第 i 行沿用原来第 i 行的前缀写法（原文是空行且还是空的，整行原样）；
 * 变成空行的用去掉末尾空白的前缀；多出来的行用标准前缀。内容不变时逐字还原。
 */
export function joinPrefix(s: Stripped, body: readonly string[]): string[] {
  return body.map((b, i) => {
    if (i < s.body.length) {
      const p = s.prefixes[i];
      if (b === "") return s.blank[i] || s.body[i] === "" ? p : blankPrefix(p);
      return s.blank[i] ? s.prefix + b : p + b;
    }
    return b === "" ? blankPrefix(s.prefix) : s.prefix + b;
  });
}

/** 给新插入的多行文字补前缀（粘贴用）：skipFirst 时第一行接在光标后面不补；空行补 > */
export function prefixLines(lines: readonly string[], prefix: string, skipFirst = false): string[] {
  return lines.map((l, i) => (i === 0 && skipFirst ? l : l === "" ? blankPrefix(prefix) : prefix + l));
}

/** 代码块去掉前缀的内容；前缀不整齐返回 null */
export function blockBody(lines: readonly string[], block: FenceBlock): Stripped | null {
  return stripPrefix(lines.slice(block.from, block.to), block.contentPrefix);
}

/** 把代码块内容换成 body（不带前缀），返回整篇新的行；前缀不整齐返回 null（不改） */
export function replaceBody(lines: readonly string[], block: FenceBlock, body: readonly string[]): string[] | null {
  const s = blockBody(lines, block);
  if (!s) return null;
  return [...lines.slice(0, block.from), ...joinPrefix(s, body), ...lines.slice(block.to)];
}

/**
 * 换内容并重新扫描核对（写文件前用这个）：换完以后这个代码块必须还在同一行开头、围栏一样、
 * 有没有结尾围栏一样、整篇代码块个数一样、读回来的内容正好是 body；任何一条不满足返回 null（不改）。
 * 单看去掉前缀后的文字判断不了的情况都靠它兜住，比如 >``` 开头的引用里，> 后面的一个空格属于引用，
 * 内容「    ```」实际只缩进 3 格，会提前结束代码块。
 */
export function safeReplaceBody(lines: readonly string[], block: FenceBlock, body: readonly string[]): string[] | null {
  if (body.some((l) => /[\r\n]/.test(l))) return null;
  const next = replaceBody(lines, block, body);
  if (!next) return null;
  const before = findFences(lines);
  const after = findFences(next);
  if (after.length !== before.length) return null;
  const nb = after.find((b) => b.open === block.open);
  if (!nb || nb.char !== block.char || nb.len !== block.len || nb.prefix !== block.prefix) return null;
  if (nb.close >= 0 !== block.close >= 0) return null;
  const got = blockBody(next, nb);
  if (!got || got.body.length !== body.length || got.body.some((l, i) => l !== body[i])) return null;
  return next;
}
