import { test } from "node:test";
import assert from "node:assert/strict";
import { blockKey, docBlocks, findInSection, findUnique, infoChanged } from "../../src/core/locate";

const md = (...l: string[]) => l.join("\n");

test("blockKey：语言不分大小写、末尾一个换行和行首空白不算；内容不同就不同", () => {
  assert.equal(blockKey("JS", "a\n  b\n"), blockKey("js", "a\n\tb"));
  assert.notEqual(blockKey("js", "a"), blockKey("ts", "a"));
  assert.notEqual(blockKey("js", "a b"), blockKey("js", "ab"));
  assert.notEqual(blockKey("js", "a\n\n"), blockKey("js", "a\n"));
});

test("列表、引用、callout、tab 缩进、CRLF：和渲染出来的代码文字对得上", () => {
  const cases: [string, string, string][] = [
    [md("- x", "  ```py", "  def f():", "", "  \tpass", "  ```"), "py", "def f():\n\n\tpass\n"],
    [md("> ```ts", "> q()", ">", ">   r()", "> ```"), "ts", "q()\n\n  r()\n"],
    [md("> [!note]", "> > ```js title=\"c\" {2}", "> > c1()", "> > ```"), "js", "c1()\n"],
    [md("- a", "\t```go", "\tmain()", "\t```"), "go", "main()\n"],
    ["```js fold\r\na()\r\n```\r\n", "js", "a()\n"],
    [md("```", "纯文本", "```"), "", "纯文本\n"],
    [md("```js", "```"), "js", ""],
    [md("```js", "a", "", "```"), "js", "a\n\n"],
  ];
  for (const [src, lang, code] of cases) assert.equal(docBlocks(src)[0].key, blockKey(lang, code), src);
});

const TWO = md("```js title=\"一\"", "same()", "```", "", "- x", "  ```js {1}", "  same()", "  ```", "  ```js fold", "  same()", "  ```", "", "```ts", "only()", "```");

test("有行范围：只在范围里找，一样的按出现顺序对", () => {
  const bs = docBlocks(TWO);
  const key = blockKey("js", "same()");
  assert.equal(findInSection(bs, 0, 2, key, 0)?.info, 'js title="一"');
  assert.equal(findInSection(bs, 4, 10, key, 0)?.info, "js {1}");
  assert.equal(findInSection(bs, 4, 10, key, 1)?.info, "js fold");
  assert.equal(findInSection(bs, 4, 10, key, 2), null);
  assert.deepEqual(bs.map((b) => b.ordinal), [0, 1, 2, 0]);
});

test("没有行范围（导出 PDF）：只有一处才算数，语言不同也不算", () => {
  const bs = docBlocks(TWO);
  assert.equal(findUnique(bs, blockKey("js", "same()")), "many");
  assert.equal(findUnique(bs, blockKey("js", "only()")), "none");
  const one = findUnique(bs, blockKey("ts", "only()"));
  assert.equal(typeof one === "object" && one.info, "ts");
});

test("infoChanged：只改参数才算变；代码变了、块没了不算（Obsidian 自己会重新渲染）", () => {
  const key = blockKey("ts", "only()");
  assert.equal(infoChanged(docBlocks(TWO), key, 0, "ts"), false);
  assert.equal(infoChanged(docBlocks(TWO.replace("```ts", "```ts {1}")), key, 0, "ts"), true);
  assert.equal(infoChanged(docBlocks(TWO.replace("only()", "other()")), key, 0, "ts"), false);
  assert.equal(infoChanged(docBlocks("> 插一行\n\n" + TWO), key, 0, "ts"), false);
});

test("没写语言、参数写在最前面：渲染结果里 language- 后面是第一个词，照样对得上", () => {
  for (const [info, cls] of [['title="a b" fold', 'title="a'], ["{1}", "{1}"], ["fold", "fold"], ["", ""]]) {
    const [b] = docBlocks("```" + info + "\nx\n```\n");
    assert.equal(b.key, blockKey(cls, "x\n"), info);
  }
});
