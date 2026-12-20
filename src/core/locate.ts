/**
 * 渲染出来的代码块（pre > code）对应原文里的哪一个围栏代码块（纯 TS，阅读视图和导出 PDF 用）。
 * 按「语言词 + 代码文字」认，不靠渲染时记的行号（阅读视图按段落缓存 DOM，上面插了行也不会重画）：
 * - 有 section（行范围）：在这个范围里按出现顺序对第几个一样的；
 * - 没有 section（导出 PDF、实时预览里的 callout 挂件）：整篇里找，只有一处对上才算数。
 */
import { copyText } from "./blocks";
import { type FenceBlock, findFences, splitLines } from "./fence";
import { rawOf } from "./rewrite";

/** info 的第一个词：渲染结果里 language- 后面的就是它（没写语言、参数写在最前面的也一样） */
const firstWord = (info: string) => /^\S*/.exec(info)?.[0] ?? "";

export interface DocBlock {
  block: FenceBlock;
  info: string;
  /** 语言词 + 代码文字 */
  key: string;
  /** 整篇里 key 一样的代码块中的第几个（0 起） */
  ordinal: number;
  /** 整个代码块的原文（写回时按它找） */
  raw: string;
  /** 开头那行的原文、整篇的行数：核对编辑器里是不是同一篇内容用 */
  head: string;
  total: number;
}

/** 比对用的键：语言词不分大小写；行首空白不算（tab 展开、围栏自己的缩进各家去得不一样），末尾一个换行不算 */
export function blockKey(lang: string, code: string): string {
  const body = code
    .replace(/\r?\n$/, "")
    .split(/\r?\n/)
    .map((l) => l.trimStart())
    .join("\n");
  return lang.trim().toLowerCase() + "\n" + body;
}

let last: { text: string; blocks: DocBlock[] } | null = null;

/** 整篇的围栏代码块（CommonMark 的认法，和阅读视图一致）；同一篇连着问很多次，记住上一次的结果 */
export function docBlocks(text: string): DocBlock[] {
  if (last && last.text === text) return last.blocks;
  const lines = splitLines(text);
  const seen = new Map<string, number>();
  const blocks = findFences(lines).map((block) => {
    // 渲染出来的代码每行都带换行（含最后一行），没有内容行的是空的
    const key = blockKey(firstWord(block.info), block.to > block.from ? copyText(lines, block) + "\n" : "");
    const ordinal = seen.get(key) ?? 0;
    seen.set(key, ordinal + 1);
    return { block, info: block.info, key, ordinal, raw: rawOf(lines, block), head: lines[block.open], total: lines.length };
  });
  last = { text, blocks };
  return blocks;
}

/** 第 from～to 行（0 起，含两头）里第 nth 个 key 一样的代码块 */
export function findInSection(blocks: readonly DocBlock[], from: number, to: number, key: string, nth: number): DocBlock | null {
  return blocks.filter((b) => b.key === key && b.block.open >= from && b.block.open <= to)[nth] ?? null;
}

/** 整篇里找：none = 没有；many = 有多处，认不准；否则是唯一的那处 */
export function findUnique(blocks: readonly DocBlock[], key: string): DocBlock | "none" | "many" {
  const hit = blocks.filter((b) => b.key === key);
  return hit.length === 0 ? "none" : hit.length === 1 ? hit[0] : "many";
}

/** 渲染时的参数 info 现在变了没有：代码没变、只有参数变时 Obsidian 不重新渲染，要自己重画 */
export function infoChanged(blocks: readonly DocBlock[], key: string, ordinal: number, info: string): boolean {
  const now = blocks.find((b) => b.key === key && b.ordinal === ordinal);
  return now !== undefined && now.info !== info;
}
