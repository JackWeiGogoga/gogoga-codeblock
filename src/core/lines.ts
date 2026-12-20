/** 行高亮写法 {1,3-5} / hl:1,3-5 的解析和输出（纯 TS） */

/** 一段行号，两头都含，按显示出来的行号算（默认从 1 数） */
export interface LineRange {
  from: number;
  to: number;
}

/** 排序、合并重叠和相邻的段 */
function normalize(ranges: LineRange[]): LineRange[] {
  const sorted = ranges.slice().sort((a, b) => a.from - b.from || a.to - b.to);
  const out: LineRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.from <= last.to + 1) last.to = Math.max(last.to, r.to);
    else out.push({ from: r.from, to: r.to });
  }
  return out;
}

/** "1,3-5" → 段列表；认不出的部分跳过；倒序的 5-3 当 3-5 */
export function parseRanges(spec: string): LineRange[] {
  const out: LineRange[] = [];
  for (const part of spec.split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) continue;
    out.push({ from: Math.min(a, b), to: Math.max(a, b) });
  }
  return normalize(out);
}

/** "{1,3-5}" → 段列表；不是完整的花括号返回 null */
export function parseBraces(word: string): LineRange[] | null {
  if (!word.startsWith("{") || !word.endsWith("}") || word.length < 2) return null;
  return parseRanges(word.slice(1, -1));
}

/** 段列表 → "1,3-5"（先合并） */
export function formatRanges(ranges: readonly LineRange[]): string {
  return normalize(ranges.slice()).map((r) => (r.from === r.to ? String(r.from) : `${r.from}-${r.to}`)).join(",");
}

/** 第 n 行（显示的行号）在不在高亮里 */
export function inRanges(ranges: readonly LineRange[], n: number): boolean {
  return ranges.some((r) => n >= r.from && n <= r.to);
}

/** 代码块共 count 行、第一行显示成 start 时，要高亮的是第几行（0 起）；越界的忽略 */
export function highlightedRows(ranges: readonly LineRange[], count: number, start = 1): number[] {
  const rows = new Set<number>();
  for (const r of ranges) {
    const a = Math.max(r.from - start, 0);
    const b = Math.min(r.to - start, count - 1);
    for (let i = a; i <= b; i++) rows.add(i);
  }
  return [...rows].sort((x, y) => x - y);
}
