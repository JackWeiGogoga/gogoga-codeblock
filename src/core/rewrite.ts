/**
 * 按原文改写整篇里的一个代码块（纯 TS；阅读视图的格式化用，第 8 步改语言、改标题也用）。
 * 不靠渲染时记的行号：拿「改之前的那段代码块原文」在现在的内容里重新找，正好一处才改；
 * 换行符照原样（CRLF 文件新写的行也用 CRLF），没改到的行逐字不动。
 */
import { canRewrite, type FenceBlock, findFences, findLiveFences, splitLines } from "./fence";
import { applyEdits, type InfoEdit, type InfoFail } from "./info";
import { safeReplaceBody } from "./prefix";

/** missing = 找不到（或者已经被改了）；many = 有几处一样；mismatch = 范围有歧义；uneven = 前缀不整齐；breaks = 改完代码块会走样；其余是参数写不进去的原因 */
export type RewriteFail = "missing" | "many" | "mismatch" | "uneven" | "breaks" | InfoFail;
/** 给出整篇（不带换行符的行）和代码块，返回改好的整篇；只能动 block.open～block.end 这几行 */
export type BlockChange = (lines: readonly string[], block: FenceBlock) => string[] | RewriteFail;

/** 一个代码块的原文：从开头围栏行到最后一行 */
export const rawOf = (lines: readonly string[], b: FenceBlock): string => lines.slice(b.open, b.end + 1).join("\n");

/** 确定是哪一处：整篇是 text（\n 换行）时，就是开头在第 open 行的那个 */
export interface Sure {
  text: string;
  open: number;
}

/** 按原文找，正好一处（或者 sure 说得准是哪一处）而且能改写才返回 */
export function findRaw(lines: readonly string[], raw: string, sure?: Sure): FenceBlock | RewriteFail {
  let hit = findFences(lines).filter((b) => rawOf(lines, b) === raw);
  if (hit.length > 1 && sure && lines.join("\n") === sure.text) hit = hit.filter((b) => b.open === sure.open);
  if (hit.length !== 1) return hit.length ? "many" : "missing";
  const live = findLiveFences(lines).find((b) => b.open === hit[0].open);
  return live && canRewrite(live) ? live : "mismatch";
}

export function rewriteBlock(text: string, raw: string, change: BlockChange, sure?: Sure): { text: string } | RewriteFail {
  const lines = splitLines(text);
  const block = findRaw(lines, raw, sure);
  if (typeof block === "string") return block;
  const next = change(lines, block);
  if (typeof next === "string") return next;
  const tail = lines.length - block.end - 1;
  const old = lines.slice(block.open, block.end + 1);
  const now = next.slice(block.open, next.length - tail);
  // 代码块外必须逐字没动
  if (next.slice(0, block.open).some((l, i) => l !== lines[i]) || next.slice(next.length - tail).some((l, i) => l !== lines[block.end + 1 + i])) return "breaks";
  const after = findLiveFences(next).find((b) => b.open === block.open);
  if (!after || !canRewrite(after) || after.end !== block.open + now.length - 1) return "breaks";

  const segs = text.split("\n");
  const cr = segs[block.open].endsWith("\r") ? "\r" : "";
  let head = 0;
  while (head < old.length && head < now.length && old[head] === now[head]) head++;
  let foot = 0;
  while (foot < old.length - head && foot < now.length - head && old[old.length - 1 - foot] === now[now.length - 1 - foot]) foot++;
  if (head === old.length && head === now.length) return { text };
  const out = [...segs.slice(0, block.open + head), ...now.slice(head, now.length - foot).map((l) => l + cr), ...segs.slice(block.end + 1 - foot)];
  // 代码块到整篇末尾（没有结尾围栏）：最后一行后面没有换行，不带 \r；原来的最后一行后面多了行的，补上 \r
  if (cr && tail === 0) {
    const bare = (l: string) => (l.endsWith("\r") ? l.slice(0, -1) : l);
    const last = out.length - 1;
    if (head === old.length) out[block.open + head - 1] = bare(out[block.open + head - 1]) + cr;
    out[last] = bare(out[last]);
  }
  return { text: out.join("\n") };
}

/** 换掉代码内容（body 不带前缀） */
export const changeBody =
  (body: readonly string[]): BlockChange =>
  (lines, block) =>
    safeReplaceBody(lines, block, body) ?? "breaks";

/** 只改开头那行的参数：换掉的就是 edit 给出的那几段，这一行别的字不动 */
export const changeInfo =
  (edit: InfoEdit): BlockChange =>
  (lines, block) => {
    const edits = edit(block.info);
    if (typeof edits === "string") return edits;
    const line = applyEdits(lines[block.open], edits.map((e) => ({ ...e, from: e.from + block.infoFrom, to: e.to + block.infoFrom })));
    return lines.map((l, i) => (i === block.open ? line : l));
  };
