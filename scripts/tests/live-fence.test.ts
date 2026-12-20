import { test } from "node:test";
import assert from "node:assert/strict";
import { canRewrite, findFences, findLiveFences } from "../../src/core/fence";
import { describeBlocks } from "../../src/core/blocks";

const md = (...lines: string[]) => lines.join("\n");

/**
 * Obsidian 实时预览真机认出的代码块：[名字, 原文, HyperMD-codeblock-begin 所在行, HyperMD-codeblock-end 所在行]。
 * 来自第 4 步探测 e2e/code/p_lenient.py、p_lenient2.py（logs/runs/20261217-143057-code、20261217-143554-code），不含引用（引用里实时预览不当代码块显示）。
 */
const OBSIDIAN: [string, string, number[], number[]][] = [

];

test("照 Obsidian 实时预览认：和真机探测的开头 / 结尾行逐个一致（0 例）", () => {
  for (const [name, src, begins, ends] of OBSIDIAN) {
    const bs = findLiveFences(src);
    assert.deepEqual(bs.map((b) => b.open), begins, name + " 开头");
    assert.deepEqual(bs.filter((b) => b.close >= 0).map((b) => b.close), ends, name + " 结尾");
  }
});

test("列表里缩进写错的一行：Obsidian 照样算在代码块里，标 mismatch，不能改写", () => {
  const src = md("- item", "  ```js", "  a", "b", "  ```", "after");
  const [b] = findLiveFences(src);
  assert.equal(b.open, 1);
  assert.equal(b.close, 4);
  assert.equal(b.to, 4);
  assert.equal(b.mismatch, true);
  assert.equal(canRewrite(b), false);
  // CommonMark（阅读视图）在 b 那行就结束了
  assert.equal(findFences(src)[0].close, -1);
});

test("写对的代码块两种认法一样：不标 mismatch，可以改写", () => {
  for (const src of [
    md("```js", "x", "```"),
    md("- a", "  ```js", "  x", "", "  ```"),
    md("- ```js", "  x", "  ```"),
    md("1. a", "   - b", "     ```", "     x", "     ```", "   - c"),
    md("> ```js", "> x", "> ```"),
    md("````md", "```js", "x", "```", "````"),
  ]) {
    const bs = findLiveFences(src);
    assert.equal(bs.length, 1, src);
    assert.equal(bs[0].mismatch, false, src);
    assert.equal(canRewrite(bs[0]), true, src);
    assert.deepEqual({ ...bs[0], mismatch: false }, findFences(src)[0], src);
  }
});

test("结尾围栏缩进和开头不一样宽：Obsidian 不认它是结尾，一直到文末，标 mismatch", () => {
  const [top] = findLiveFences(md("```js", "x", "  ```", "after"));
  assert.deepEqual([top.close, top.end, top.mismatch], [-1, 3, true]);
  const [list] = findLiveFences(md("- a", "  ```js", "  x", "   ```", "after"));
  assert.deepEqual([list.close, list.mismatch], [-1, true]);
  // 「- ```js」：结尾缩进 0～4 都算，和 CommonMark 一样的就不标
  const [mk] = findLiveFences(md("- ```js", "  x", "  ```"));
  assert.deepEqual([mk.close, mk.mismatch], [2, false]);
  const [mk0] = findLiveFences(md("- ```js", "  x", "```"));
  assert.deepEqual([mk0.close, mk0.mismatch], [2, true]);
});

test("~~~ 的 info 里有反引号：Obsidian 不认是围栏", () => {
  const src = md("~~~ a`b", "x", "~~~");
  assert.equal(findFences(src)[0].open, 0);
  const live = findLiveFences(src);
  assert.deepEqual(live.map((b) => [b.open, b.close, b.mismatch]), [[2, -1, true]]);
});

test("引用里的代码块照 CommonMark（实时预览本来就不当代码块显示）", () => {
  const src = md("> ```js", "> a", "b", "> ```");
  assert.deepEqual(findLiveFences(src).map((b) => ({ ...b, mismatch: false })), findFences(src));
  assert.ok(findLiveFences(src).every((b) => !b.mismatch));
});

test("认不准的块后面的代码块不受连累：开头结尾一致就不标", () => {
  const src = md("- a", "  ```js", "  x", "- b", "  ```", "", "para", "", "```py", "z", "```");
  const bs = findLiveFences(src);
  assert.deepEqual(bs.map((b) => [b.open, b.close, b.mismatch]), [[1, 4, true], [8, 10, false]]);
  // 反过来：CommonMark 把错位的结尾围栏当成新代码块的开头，后面的块也跟着错开，那就都标
  const chain = findLiveFences(md("- a", "  ```js", "  x", "y", "  ```", "", "```py", "z", "```"));
  assert.deepEqual(chain.map((b) => [b.open, b.close, b.mismatch]), [[1, 4, true], [6, 8, true]]);
});

test("显示模型 live：用 Obsidian 的认法；不写 live 按 CommonMark", () => {
  const lines = ["- item", "  ```js", "  a", "b", "  ```"];
  const opts = { lineNumbers: true, others: () => false };
  const [v] = describeBlocks(lines, { ...opts, live: true });
  assert.deepEqual([v.block.close, v.block.mismatch], [4, true]);
  assert.equal(describeBlocks(lines, opts)[0].block.close, -1);
});
