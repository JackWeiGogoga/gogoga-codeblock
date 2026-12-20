import { test } from "node:test";
import assert from "node:assert/strict";
import { fenceAt, findFences, inContent, isClosingFence, splitLines, type FenceBlock } from "../../src/core/fence";

const md = (...lines: string[]) => lines.join("\n");
/** 只取关心的几个字段，方便比对 */
const brief = (b: FenceBlock) => ({ open: b.open, close: b.close, from: b.from, to: b.to, info: b.info });
const briefs = (src: string) => findFences(src).map(brief);

test("splitLines：\\n 和 \\r\\n 都按行切，\\r 不留在行里", () => {
  assert.deepEqual(splitLines("a\nb"), ["a", "b"]);
  assert.deepEqual(splitLines("a\r\nb\r\n"), ["a", "b", ""]);
  assert.deepEqual(splitLines(""), [""]);
});

test("最基本：``` 和 ~~~", () => {
  assert.deepEqual(briefs(md("x", "```js", "a", "b", "```", "y")), [{ open: 1, close: 4, from: 2, to: 4, info: "js" }]);
  assert.deepEqual(briefs(md("~~~ py ", "a", "~~~")), [{ open: 0, close: 2, from: 1, to: 2, info: "py" }]);
  const [b] = findFences(md("```ts title=\"x\"", "```"));
  assert.equal(b.char, "`");
  assert.equal(b.len, 3);
  assert.equal(b.prefix, "");
  assert.equal(b.contentPrefix, "");
  assert.equal(b.quote, 0);
  assert.equal(b.list, false);
  assert.equal(b.callout, false);
  assert.equal(b.end, 1);
});

test("info 在开头那行里的列范围", () => {
  const line = '  ```  ts title="x"  ';
  const [b] = findFences(md(line, "  ```"));
  assert.equal(line.slice(b.infoFrom, b.infoTo), 'ts title="x"');
  const [e] = findFences(md("```", "```"));
  assert.equal(e.info, "");
  assert.equal(e.infoFrom, 3);
  assert.equal(e.infoTo, 3);
});

test("结束围栏：同字符、长度 ≥ 开头、后面只能有空白", () => {
  assert.deepEqual(briefs(md("````md", "```js", "x", "```", "````")), [{ open: 0, close: 4, from: 1, to: 4, info: "md" }]);
  assert.deepEqual(briefs(md("```", "~~~", "`````", "x")), [{ open: 0, close: 2, from: 1, to: 2, info: "" }]);
  assert.deepEqual(briefs(md("```", "``` x", "```  ", "y")), [{ open: 0, close: 2, from: 1, to: 2, info: "" }]);
  assert.deepEqual(briefs(md("~~~", "~~", "~~~~")), [{ open: 0, close: 2, from: 1, to: 2, info: "" }]);
});

test("没闭合的围栏到文末", () => {
  const [b] = findFences(md("a", "```js", "x", "y"));
  assert.deepEqual(brief(b), { open: 1, close: -1, from: 2, to: 4, info: "js" });
  assert.equal(b.end, 3);
  const [c] = findFences("```");
  assert.deepEqual(brief(c), { open: 0, close: -1, from: 1, to: 1, info: "" });
  assert.equal(c.end, 0);
});

test("反引号围栏的 info 里有反引号就不是代码块；~~~ 可以有", () => {
  assert.deepEqual(briefs(md("``` a`b", "x", "```")), [{ open: 2, close: -1, from: 3, to: 3, info: "" }]);
  assert.deepEqual(briefs(md("~~~ a`b", "x", "~~~")), [{ open: 0, close: 2, from: 1, to: 2, info: "a`b" }]);
});

test("少于 3 个不算；行内代码不算", () => {
  assert.deepEqual(briefs(md("``js", "x", "``")), []);
  assert.deepEqual(briefs(md("a ```js``` b")), []);
});

test("开头缩进 ≤ 3；4 格是缩进代码块，里面的 ``` 不算", () => {
  const [b] = findFences(md("   ```js", "   x", "   ```"));
  assert.equal(b.prefix, "   ");
  assert.equal(b.close, 2);
  assert.deepEqual(briefs(md("    ```js", "    x", "    ```")), []);
  assert.deepEqual(briefs(md("\t```js", "x")), []);
});

test("结束围栏缩进 ≤ 3，多了就是内容", () => {
  assert.deepEqual(briefs(md("```", "    ```", "   ```")), [{ open: 0, close: 2, from: 1, to: 2, info: "" }]);
});

test("frontmatter 里的 ``` 不算；不在第一行的 --- 不是 frontmatter", () => {
  assert.deepEqual(briefs(md("---", "a: ```", "```", "---", "```js", "x", "```")), [{ open: 4, close: 6, from: 5, to: 6, info: "js" }]);
  assert.deepEqual(briefs(md("x", "---", "```", "---", "```")), [{ open: 2, close: 4, from: 3, to: 4, info: "" }]);
  // 没有结束的 --- 就不是 frontmatter
  assert.deepEqual(briefs(md("---", "```", "y", "```")), [{ open: 1, close: 3, from: 2, to: 3, info: "" }]);
});

test("$$ 公式块里的 ``` 不算；一行写完的 $$x$$ 不开块", () => {
  assert.deepEqual(briefs(md("$$", "```", "$$", "```js", "x", "```")), [{ open: 3, close: 5, from: 4, to: 5, info: "js" }]);
  assert.deepEqual(briefs(md("$$x$$", "```js", "x", "```")), [{ open: 1, close: 3, from: 2, to: 3, info: "js" }]);
  // 代码块里的 $$ 不开公式
  assert.deepEqual(briefs(md("```", "$$", "```", "```", "$$", "```")), [{ open: 0, close: 2, from: 1, to: 2, info: "" }, { open: 3, close: 5, from: 4, to: 5, info: "" }]);
});

test("HTML 块里的 ``` 不算（<pre>、注释、<div> 到空行）", () => {
  assert.deepEqual(briefs(md("<pre>", "```", "</pre>", "```js", "```")), [{ open: 3, close: 4, from: 4, to: 4, info: "js" }]);
  assert.deepEqual(briefs(md("<!--", "```", "-->", "```js", "```")), [{ open: 3, close: 4, from: 4, to: 4, info: "js" }]);
  assert.deepEqual(briefs(md("<div>", "```", "", "```js", "```")), [{ open: 3, close: 4, from: 4, to: 4, info: "js" }]);
});

test("代码块可以打断段落", () => {
  assert.deepEqual(briefs(md("para", "```js", "x", "```")), [{ open: 1, close: 3, from: 2, to: 3, info: "js" }]);
});

test("列表里的代码块：前缀、内容前缀、列表标记换成空白", () => {
  const src = md("- item", "  ```js", "  a", "", "    b", "  ```", "after");
  const [b] = findFences(src);
  assert.deepEqual(brief(b), { open: 1, close: 5, from: 2, to: 5, info: "js" });
  assert.equal(b.prefix, "  ");
  assert.equal(b.contentPrefix, "  ");
  assert.equal(b.list, true);

  const [c] = findFences(md("- ```js", "  a", "  ```"));
  assert.equal(c.prefix, "- ");
  assert.equal(c.contentPrefix, "  ");
  assert.equal(c.close, 2);

  const [d] = findFences(md("10. ```js", "    a", "    ```"));
  assert.equal(d.contentPrefix, "    ");
  assert.equal(d.close, 2);
});

test("列表里的代码块：缩进不够的一行让列表结束，代码块跟着结束", () => {
  const blocks = findFences(md("- item", "  ```js", "  a", "b", "  ```"));
  assert.deepEqual(blocks.map(brief), [
    { open: 1, close: -1, from: 2, to: 3, info: "js" },
    { open: 4, close: -1, from: 5, to: 5, info: "" },
  ]);
  assert.equal(blocks[0].end, 2);
});

test("tab 缩进的列表", () => {
  const [b] = findFences(md("- a", "\t- b", "\t  ```py", "\t  x", "\t  ```"));
  assert.equal(b.prefix, "\t  ");
  assert.equal(b.close, 4);
  const [c] = findFences(md("- a", "\t```py", "\tx", "\t```"));
  assert.equal(c.prefix, "\t");
  assert.equal(c.close, 3);
  assert.equal(c.list, true);
});

test("嵌套列表", () => {
  const [b] = findFences(md("1. a", "   - b", "     ```js", "     x", "     ```", "   - c"));
  assert.deepEqual(brief(b), { open: 2, close: 4, from: 3, to: 4, info: "js" });
  assert.equal(b.contentPrefix, "     ");
});

test("引用里的代码块", () => {
  const [b] = findFences(md("> ```js", "> a", ">", "> ```", "after"));
  assert.deepEqual(brief(b), { open: 0, close: 3, from: 1, to: 3, info: "js" });
  assert.equal(b.prefix, "> ");
  assert.equal(b.contentPrefix, "> ");
  assert.equal(b.quote, 1);
  const [c] = findFences(md(">```js", ">a", ">```"));
  assert.equal(c.prefix, ">");
  assert.equal(c.close, 2);
});

test("引用里的代码块：一行没有 > 就结束（空行也是）", () => {
  const blocks = findFences(md("> ```js", "> a", "", "> b", "> ```"));
  assert.deepEqual(brief(blocks[0]), { open: 0, close: -1, from: 1, to: 2, info: "js" });
  // 第二个 > ``` 开了新块，到文末
  assert.deepEqual(blocks.slice(1).map(brief), [{ open: 4, close: -1, from: 5, to: 5, info: "" }]);
  const lazy = findFences(md("> ```js", "> a", "b", "```"));
  assert.deepEqual(lazy.map(brief), [
    { open: 0, close: -1, from: 1, to: 2, info: "js" },
    { open: 3, close: -1, from: 4, to: 4, info: "" },
  ]);
});

test(">``` 引用：> 后面的一个空格属于引用，「>    ```」是结束围栏", () => {
  assert.deepEqual(briefs(md(">```js", ">    ```", "x")), [{ open: 0, close: 1, from: 1, to: 1, info: "js" }]);
  assert.deepEqual(briefs(md(">```js", ">     ```", ">```")), [{ open: 0, close: 2, from: 1, to: 2, info: "js" }]);
});

test("callout 和两层引用", () => {
  const [b] = findFences(md("> [!note] 标题", "> ```ts", "> x", "> ```"));
  assert.equal(b.callout, true);
  assert.equal(b.quote, 1);
  assert.equal(b.close, 3);
  const [c] = findFences(md("> > ```ts", "> > x", "> >", "> > ```"));
  assert.equal(c.quote, 2);
  assert.equal(c.contentPrefix, "> > ");
  assert.equal(c.close, 3);
  assert.equal(c.callout, false);
  const [d] = findFences(md("> [!tip]- 折叠的", "> > [!info]", "> > ```", "> > x", "> > ```"));
  assert.equal(d.callout, true);
  assert.equal(d.quote, 2);
  assert.equal(d.close, 4);
});

test("引用里的列表、列表里的引用", () => {
  const [b] = findFences(md("> - a", ">   ```js", ">   x", ">   ```"));
  assert.equal(b.contentPrefix, ">   ");
  assert.equal(b.quote, 1);
  assert.equal(b.list, true);
  assert.equal(b.close, 3);
  const [c] = findFences(md("> - ```js", ">   x", ">   ```"));
  assert.equal(c.prefix, "> - ");
  assert.equal(c.contentPrefix, ">   ");
  assert.equal(c.close, 2);
  const [d] = findFences(md("- a", "  > ```js", "  > x", "  > ```"));
  assert.equal(d.contentPrefix, "  > ");
  assert.equal(d.close, 3);
});

test("段落的懒续行让引用保持，后面的 > ``` 还在引用里", () => {
  const [b] = findFences(md("> para", "lazy", "> ```js", "> x", "> ```"));
  assert.deepEqual(brief(b), { open: 2, close: 4, from: 3, to: 4, info: "js" });
  assert.equal(b.quote, 1);
});

test("代码块内容里的 >、-、# 都只是文字", () => {
  const blocks = findFences(md("```md", "> ```", "- ```", "# x", "```"));
  assert.deepEqual(blocks.map(brief), [{ open: 0, close: 4, from: 1, to: 4, info: "md" }]);
});

test("一篇里多个代码块、紧挨着的代码块", () => {
  assert.deepEqual(briefs(md("```a", "```", "```b", "x", "```")), [
    { open: 0, close: 1, from: 1, to: 1, info: "a" },
    { open: 2, close: 4, from: 3, to: 4, info: "b" },
  ]);
});

test("\\r\\n 换行", () => {
  assert.deepEqual(briefs("```js\r\nx\r\n```\r\n"), [{ open: 0, close: 2, from: 1, to: 2, info: "js" }]);
});

test("fenceAt / inContent", () => {
  const blocks = findFences(md("a", "```js", "x", "```", "b"));
  assert.equal(fenceAt(blocks, 0), null);
  assert.equal(fenceAt(blocks, 1)?.open, 1);
  assert.equal(fenceAt(blocks, 3)?.open, 1);
  assert.equal(fenceAt(blocks, 4), null);
  assert.equal(inContent(blocks[0], 1), false);
  assert.equal(inContent(blocks[0], 2), true);
  assert.equal(inContent(blocks[0], 3), false);
  const open = findFences(md("```", "x"));
  assert.equal(fenceAt(open, 1)?.open, 0);
  assert.equal(inContent(open[0], 1), true);
});

test("isClosingFence（格式化结果检查用）", () => {
  assert.equal(isClosingFence("```", "`", 3), true);
  assert.equal(isClosingFence("   ````  ", "`", 3), true);
  assert.equal(isClosingFence("```", "`", 4), false);
  assert.equal(isClosingFence("    ```", "`", 3), false);
  assert.equal(isClosingFence("```js", "`", 3), false);
  assert.equal(isClosingFence("~~~", "`", 3), false);
  assert.equal(isClosingFence("~~~~", "~", 3), true);
});
