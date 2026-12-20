import { test } from "node:test";
import assert from "node:assert/strict";
import { barTarget, defaultFold, foldPlan, isLong, toggleFold, type FoldBlock } from "../../src/core/fold";
import { parseInfo } from "../../src/core/info";

const blk = (rows: number, o: Partial<FoldBlock> = {}): FoldBlock => ({ fold: null, rows, limit: 30, from: 1, close: rows + 1, end: rows + 1, ...o });

test("长代码自动收起：29 / 30 行不收，31 行收起只露前 30 行（F2 边界）", () => {
  assert.equal(defaultFold(blk(29)), "open");
  assert.equal(defaultFold(blk(30)), "open");
  assert.equal(defaultFold(blk(31)), "partial");
  const p = foldPlan(blk(31), "partial");
  assert.deepEqual(p.hide, [31, 31]);
  assert.equal(p.bar, "expand");
  assert.deepEqual(p.fade, [28, 29]);
  assert.deepEqual(foldPlan(blk(120), "partial").hide, [31, 120]);
});

test("设置填 0 不收起；fold=false 不参与自动收起", () => {
  assert.equal(defaultFold(blk(500, { limit: 0 })), "open");
  assert.equal(isLong(blk(500, { limit: 0 })), false);
  assert.equal(defaultFold(blk(500, { fold: "open" })), "open");
  assert.deepEqual(foldPlan(blk(500, { fold: "open" }), "open"), { hide: null, bar: null, fade: [] });
});

test("fold：默认整块收起，藏起内容和结尾围栏；空代码块不收", () => {
  assert.equal(defaultFold(blk(3, { fold: "fold" })), "full");
  assert.deepEqual(foldPlan(blk(3, { fold: "fold" }), "full"), { hide: [1, 4], bar: null, fade: [] });
  assert.equal(defaultFold(blk(0, { fold: "fold" })), "open");
  // 长代码写了 fold：也是整块收起
  assert.equal(defaultFold(blk(100, { fold: "fold" })), "full");
});

test("info 写法：fold、fold=false、fold=true、兼容写法 fold:\"说明\"", () => {
  assert.equal(parseInfo("js fold").fold, "fold");
  assert.equal(parseInfo("js fold=false").fold, "open");
  assert.equal(parseInfo("js fold=true").fold, "fold");
  const c = parseInfo('js fold:"点开看"');
  assert.equal(c.fold, "fold");
  assert.equal(c.foldLabel, "点开看");
  assert.equal(parseInfo("js").fold, null);
});

test("展开后底部是「收起」，回到只露前 N 行；折叠按钮在展开 / 整块收起之间切换", () => {
  assert.deepEqual(foldPlan(blk(40), "open"), { hide: null, bar: "collapse", fade: [] });
  assert.equal(barTarget("open"), "partial");
  assert.equal(barTarget("partial"), "open");
  assert.equal(toggleFold("open"), "full");
  assert.equal(toggleFold("full"), "open");
  assert.equal(toggleFold("partial"), "open");
  // 短代码展开着没有底部条
  assert.equal(foldPlan(blk(5), "open").bar, null);
  // 短代码不会进 partial：按 partial 算也是展开
  assert.equal(foldPlan(blk(5), "partial").hide, null);
});

test("没闭合的长代码：藏到最后一行；整块收起时没有结尾围栏也藏内容", () => {
  const b = blk(40, { close: -1, end: 40 });
  assert.deepEqual(foldPlan(b, "partial").hide, [31, 40]);
  assert.equal(foldPlan(b, "open").bar, null);
  assert.deepEqual(foldPlan(blk(3, { close: -1, end: 3 }), "full").hide, [1, 3]);
});

test("自动收起行数很小（1、2）：渐隐行不出负数", () => {
  assert.deepEqual(foldPlan(blk(5, { limit: 1 }), "partial").fade, [0]);
  assert.deepEqual(foldPlan(blk(5, { limit: 2 }), "partial").fade, [0, 1]);
});
