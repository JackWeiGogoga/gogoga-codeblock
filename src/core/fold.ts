/**
 * 折叠和长代码自动收起的规则（纯 TS；实时预览和阅读视图共用）。规划 F2：
 * - info 写了 fold（或兼容写法 fold:"说明"）：默认整块收起，只剩标题栏；
 * - 内容超过 limit 行（设置，默认 30，0 = 不收起）且没写 fold=false：默认只显示前 limit 行，底部「展开全部（共 N 行）」；
 *   展开后底部变成「收起」；
 * - 展开 / 收起只是显示状态，不写文件。
 */
import type { FoldMode } from "./info";

/** open = 全部展开；full = 整块收起（只剩标题栏）；partial = 只显示前 limit 行 */
export type FoldState = "open" | "full" | "partial";

export interface FoldInput {
  /** info 里的 fold / fold=false */
  fold: FoldMode;
  /** 内容行数（不含围栏行） */
  rows: number;
  /** 设置里的自动收起行数；0 = 不收起 */
  limit: number;
}

/** 长代码：参与自动收起（超过 limit 行，且没写 fold=false） */
export function isLong(b: FoldInput): boolean {
  return b.limit > 0 && b.fold !== "open" && b.rows > b.limit;
}

/** 没被用户点过时的默认状态 */
export function defaultFold(b: FoldInput): FoldState {
  if (b.fold === "fold" && b.rows > 0) return "full";
  return isLong(b) ? "partial" : "open";
}

/** 标题栏上的折叠按钮：收起着就展开，展开着就整块收起 */
export function toggleFold(state: FoldState): FoldState {
  return state === "open" ? "full" : "open";
}

/** 底部那条：「展开全部」→ 展开；「收起」→ 回到只显示前 limit 行 */
export function barTarget(state: FoldState): FoldState {
  return state === "partial" ? "open" : "partial";
}

export interface FoldPlan {
  /** 藏起来的行 [hideFrom, hideTo]（0 起，含两头，整篇的行号）；null = 不藏 */
  hide: [number, number] | null;
  /**
   * 底部那条：expand = 「展开全部（共 N 行）」，collapse = 「收起」，null = 没有。
   * 有结尾围栏时放在结尾围栏那行（换掉 ```），没有结尾围栏（没闭合）时换掉藏起来的那段。
   */
  bar: "expand" | "collapse" | null;
  /** 渐隐的行（内容行序号，0 起）：收起时露出来的最后两行 */
  fade: number[];
}

export interface FoldBlock extends FoldInput {
  /** 第一行内容在整篇里的行号（0 起） */
  from: number;
  /** 结尾围栏行；-1 = 没有 */
  close: number;
  /** 这个代码块占的最后一行 */
  end: number;
}

/** 按状态算出要藏哪些行、底部放什么 */
export function foldPlan(b: FoldBlock, state: FoldState): FoldPlan {
  if (state === "full") {
    if (b.rows === 0 && b.close < 0) return { hide: null, bar: null, fade: [] };
    return { hide: [b.from, b.end], bar: null, fade: [] };
  }
  if (state === "partial" && isLong(b)) {
    const fade = [b.limit - 2, b.limit - 1].filter((r) => r >= 0);
    return { hide: [b.from + b.limit, b.from + b.rows - 1], bar: "expand", fade };
  }
  return { hide: null, bar: isLong(b) && b.close >= 0 ? "collapse" : null, fade: [] };
}
