import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRanges, highlightedRows, inRanges, parseBraces, parseRanges } from "../../src/core/lines";

const r = (from: number, to = from) => ({ from, to });

test("行号范围：单行、范围、多段", () => {
  assert.deepEqual(parseRanges("1"), [r(1)]);
  assert.deepEqual(parseRanges("1,3-5"), [r(1), r(3, 5)]);
  assert.deepEqual(parseRanges("7-8,1,3-5"), [r(1), r(3, 5), r(7, 8)]);
});

test("行号范围：空格、倒序、重叠、相邻都整理好", () => {
  assert.deepEqual(parseRanges(" 1 , 3 - 5 "), [r(1), r(3, 5)]);
  assert.deepEqual(parseRanges("5-3"), [r(3, 5)]);
  assert.deepEqual(parseRanges("1-4,3-6"), [r(1, 6)]);
  assert.deepEqual(parseRanges("1-2,3"), [r(1, 3)]);
  assert.deepEqual(parseRanges("2,2,2"), [r(2)]);
});

test("行号范围：认不出的部分跳过、不报错", () => {
  assert.deepEqual(parseRanges(""), []);
  assert.deepEqual(parseRanges("a,2,-,3-,x-4,-1"), [r(2)]);
  // 0 留着：showLineNumbers=0 时第一行就是 0
  assert.deepEqual(parseRanges("0"), [r(0)]);
  assert.deepEqual(parseRanges("1,,3"), [r(1), r(3)]);
  assert.deepEqual(parseRanges("foo"), []);
  assert.deepEqual(parseRanges("1.5"), []);
  // 太大的数不要生成巨大数组
  assert.deepEqual(parseRanges("1-99999999"), [r(1, 99999999)]);
});

test("花括号写法：{1,3-5}；不是花括号返回 null", () => {
  assert.deepEqual(parseBraces("{1,3-5}"), [r(1), r(3, 5)]);
  assert.deepEqual(parseBraces("{ 1, 3-5 }"), [r(1), r(3, 5)]);
  assert.deepEqual(parseBraces("{}"), []);
  assert.equal(parseBraces("1,3-5"), null);
  assert.equal(parseBraces("{1,3"), null);
  assert.equal(parseBraces("js{1,4}"), null);
});

test("输出：合并后写成最短的形式", () => {
  assert.equal(formatRanges([r(3, 5), r(1)]), "1,3-5");
  assert.equal(formatRanges([r(1, 2), r(3)]), "1-3");
  assert.equal(formatRanges([]), "");
  assert.equal(formatRanges(parseRanges("5-3,9,8")), "3-5,8-9");
});

test("判断某行是否高亮", () => {
  const rs = parseRanges("1,3-5");
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => inRanges(rs, n)), [true, false, true, true, true, false]);
});

test("高亮的行：按显示的行号算，越界忽略", () => {
  const rs = parseRanges("1,3-5,40");
  assert.deepEqual(highlightedRows(rs, 4), [0, 2, 3]);
  // 起始号 10：第 10 行是第一行
  assert.deepEqual(highlightedRows(parseRanges("10,12"), 3, 10), [0, 2]);
  assert.deepEqual(highlightedRows(parseRanges("1-3"), 5, 10), []);
  assert.deepEqual(highlightedRows(parseRanges("1-99999999"), 3), [0, 1, 2]);
  assert.deepEqual(highlightedRows(rs, 0), []);
});
