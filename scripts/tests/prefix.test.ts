import { test } from "node:test";
import assert from "node:assert/strict";
import { findFences, splitLines } from "../../src/core/fence";
import { blankPrefix, blockBody, isBlankFor, joinPrefix, matchPrefix, prefixLines, replaceBody, safeReplaceBody, stripPrefix } from "../../src/core/prefix";

test("matchPrefix：逐字相同", () => {
  assert.equal(matchPrefix("> x", "> "), 2);
  assert.equal(matchPrefix("  x", "  "), 2);
  assert.equal(matchPrefix("x", ""), 0);
  assert.equal(matchPrefix("> > x", "> > "), 4);
  assert.equal(matchPrefix(">x", "> "), -1);
  assert.equal(matchPrefix(" x", "  "), -1);
  assert.equal(matchPrefix("x", "> "), -1);
});

test("matchPrefix：空白按列宽算（tab 到 4 的倍数）", () => {
  assert.equal(matchPrefix("\tx", "    "), 1);
  assert.equal(matchPrefix("    x", "\t"), 4);
  assert.equal(matchPrefix("  \tx", "    "), 3);
  assert.equal(matchPrefix(">   x", ">\t"), 4, "> 后面的 tab 到第 4 列");
  // tab 跨过前缀的末尾：拆不开，算不一致
  assert.equal(matchPrefix("\tx", "  "), -1);
  assert.equal(matchPrefix(" > x", "> "), -1, "> 的位置不同");
});

test("isBlankFor：空行可以只有 > 或完全为空", () => {
  assert.equal(isBlankFor(">", "> "), true);
  assert.equal(isBlankFor("", "  "), true);
  assert.equal(isBlankFor("  ", "    "), true);
  assert.equal(isBlankFor("> >", "> > "), true);
  assert.equal(isBlankFor(">>", "> > "), true);
  assert.equal(isBlankFor("", "> "), false, "引用里的空行没有 > 就不是这块的");
  assert.equal(isBlankFor(">", "> > "), false);
  assert.equal(isBlankFor("x", "  "), false);
});

test("blankPrefix：新出现的空行用的前缀（去掉末尾空白）", () => {
  assert.equal(blankPrefix("> "), ">");
  assert.equal(blankPrefix("  "), "");
  assert.equal(blankPrefix("> > "), "> >");
  assert.equal(blankPrefix(">   "), ">");
  assert.equal(blankPrefix("  > "), "  >");
  assert.equal(blankPrefix(""), "");
});

test("剥 / 加前缀往返逐字不变", () => {
  const cases: [string[], string][] = [
    [["> a", ">", "> ", ">   b", "> "], "> "],
    [["  a", "", "    b", "  "], "  "],
    [["\ta", "    b", ""], "\t"],
    [["> > a", "> >", ">>", "> > "], "> > "],
    [[], "> "],
    [["x", "", "  y"], ""],
  ];
  for (const [lines, p] of cases) {
    const s = stripPrefix(lines, p);
    assert.ok(s, JSON.stringify(lines));
    assert.deepEqual(joinPrefix(s, s.body), lines, JSON.stringify(lines));
  }
});

test("剥前缀：内容", () => {
  const s = stripPrefix(["> a", ">", ">   b"], "> ")!;
  assert.deepEqual(s.body, ["a", "", "  b"]);
  assert.deepEqual(s.blank, [false, true, false]);
  assert.deepEqual(stripPrefix(["\tx"], "    ")!.body, ["x"]);
});

test("剥前缀：有一行不一致就整块拒绝", () => {
  assert.equal(stripPrefix(["> a", "b"], "> "), null);
  assert.equal(stripPrefix(["  a", " b"], "  "), null);
  assert.equal(stripPrefix(["  a", "\tb"], "  "), null);
  assert.equal(stripPrefix(["> a", ""], "> "), null);
});

test("加前缀：改过的内容每行加回；空行补 >；多出来的行用标准前缀", () => {
  const s = stripPrefix(["> a", "> b"], "> ")!;
  assert.deepEqual(joinPrefix(s, ["a", "", "c", ""]), ["> a", ">", "> c", ">"]);
  assert.deepEqual(joinPrefix(s, ["x"]), ["> x"]);
  const t = stripPrefix(["  a", ""], "  ")!;
  assert.deepEqual(joinPrefix(t, ["", "b", ""]), ["", "  b", ""]);
  // 原来是只有 > 的空行，现在有字：用标准前缀
  const u = stripPrefix([">", "> b"], "> ")!;
  assert.deepEqual(joinPrefix(u, ["a", "b"]), ["> a", "> b"]);
  // 每行保留自己原来的前缀写法（tab / 空格）
  const v = stripPrefix(["\ta", "    b"], "    ")!;
  assert.deepEqual(joinPrefix(v, ["a2", "b2", "c"]), ["\ta2", "    b2", "    c"]);
});

test("prefixLines：粘贴多行，第 2 行起补前缀，空行补 >", () => {
  assert.deepEqual(prefixLines(["a", "", "b"], "> ", true), ["a", ">", "> b"]);
  assert.deepEqual(prefixLines(["a", "b"], "  "), ["  a", "  b"]);
  assert.deepEqual(prefixLines(["a", ""], "  "), ["  a", ""]);
});

test("blockBody / replaceBody：按代码块拿内容、换内容", () => {
  const lines = splitLines(["- x", "  ```js", "  a", "", "  b", "  ```", "end"].join("\n"));
  const [b] = findFences(lines);
  const body = blockBody(lines, b)!;
  assert.deepEqual(body.body, ["a", "", "b"]);
  const out = replaceBody(lines, b, ["A", "B"])!;
  assert.deepEqual(out, ["- x", "  ```js", "  A", "  B", "  ```", "end"]);
});

test("replaceBody：引用里多出来的空行补 >，引用不断", () => {
  const lines = splitLines(["> ```js", "> a", "> ```", "> after"].join("\n"));
  const [b] = findFences(lines);
  const out = replaceBody(lines, b, ["a", "", "b"])!;
  assert.deepEqual(out, ["> ```js", "> a", ">", "> b", "> ```", "> after"]);
  const again = findFences(out);
  assert.equal(again.length, 1);
  assert.equal(again[0].close, 4);
});

test("replaceBody：前缀不整齐的块拒绝", () => {
  // 列表里内容行缩进不够会结束列表，所以这里用顶格围栏缩进 2 格、内容 1 格的情况
  const lines = ["  ```js", " a", "  ```"];
  const [b] = findFences(lines);
  assert.equal(b.close, 2);
  assert.equal(blockBody(lines, b), null);
  assert.equal(replaceBody(lines, b, ["x"]), null);
});

test("safeReplaceBody：>``` 引用里「    ```」只缩进 3 格，会结束代码块，拒绝", () => {
  const lines = [">```js", ">a", ">```", "after"];
  const [b] = findFences(lines);
  assert.equal(b.close, 2);
  assert.ok(replaceBody(lines, b, ["    ```"]), "朴素替换照样换了");
  assert.equal(findFences(replaceBody(lines, b, ["    ```"])!)[0].close, 1, "换完代码块提前结束");
  assert.equal(safeReplaceBody(lines, b, ["    ```"]), null);
  assert.equal(safeReplaceBody(lines, b, ["\t```"]), null, "> 后面的 tab 也算");
  assert.deepEqual(safeReplaceBody(lines, b, ["     ```", "b"]), [">```js", ">     ```", ">b", ">```", "after"]);
});

test("safeReplaceBody：结束围栏、换行符拒绝；正常内容放行", () => {
  const lines = ["- x", "  ```js", "  a", "  ```"];
  const [b] = findFences(lines);
  assert.equal(safeReplaceBody(lines, b, ["```"]), null);
  assert.equal(safeReplaceBody(lines, b, ["a\nb"]), null);
  assert.deepEqual(safeReplaceBody(lines, b, ["```js", "~~~"]), ["- x", "  ```js", "  ```js", "  ~~~", "  ```"]);
  // 没有结尾围栏的块（到文末）也能改
  const open = ["```", "a"];
  assert.deepEqual(safeReplaceBody(open, findFences(open)[0], ["b", "c"]), ["```", "b", "c"]);
});
