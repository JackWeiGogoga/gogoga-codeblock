import { test } from "node:test";
import assert from "node:assert/strict";
import { findFences, splitLines } from "../../src/core/fence";
import { BUILTIN_OTHERS, copyText, describeBlocks, isOtherLang } from "../../src/core/blocks";

const md = (...l: string[]) => l.join("\n");
const opts = { lineNumbers: true, others: (l: string) => isOtherLang(l, ["base", "MyProc"]) };

test("显示模型：语言名、标题、行号、高亮行", () => {
  const lines = splitLines(md('```ts title="接口" {1,3}', "a", "b", "c", "```"));
  const [v] = describeBlocks(lines, opts);
  assert.equal(v.lang, "typescript");
  assert.equal(v.langName, "TypeScript");
  assert.equal(v.title, "接口");
  assert.equal(v.other, false);
  assert.equal(v.lineNumbers, true);
  assert.equal(v.start, 1);
  assert.deepEqual(v.highlight, [0, 2]);
  assert.equal(v.block.open, 0);
});

test("显示模型：没写语言、兼容写法、不认识的语言", () => {
  const lines = splitLines(md("```", "x", "```", "```py title:main.py hl:2 ln:false", "a", "b", "```", "```Brainfuck", "```"));
  const [a, b, c] = describeBlocks(lines, opts);
  assert.equal(a.lang, "");
  assert.equal(a.langName, "");
  assert.equal(a.title, null);
  assert.equal(b.langName, "Python");
  assert.equal(b.title, "main.py");
  assert.deepEqual(b.highlight, [1]);
  assert.equal(b.lineNumbers, false);
  assert.equal(c.langName, "Brainfuck");
});

test("行号：全局关时单块 showLineNumbers 打开；起始号影响高亮", () => {
  const lines = splitLines(md("```js showLineNumbers=10 {11}", "a", "b", "```", "```js", "x", "```"));
  const [a, b] = describeBlocks(lines, { ...opts, lineNumbers: false });
  assert.equal(a.lineNumbers, true);
  assert.equal(a.start, 10);
  assert.deepEqual(a.highlight, [1]);
  assert.equal(b.lineNumbers, false);
});

test("别的插件的代码块：内置名单 + 登记表，大小写不敏感", () => {
  for (const l of ["mermaid", "math", "query", "dataview", "dataviewjs", "tasks", "base", "Mermaid", "myproc"]) assert.equal(opts.others(l), true, l);
  for (const l of ["js", "", "mermaidx"]) assert.equal(opts.others(l), false, l);
  assert.ok(BUILTIN_OTHERS.includes("mermaid"));
  const lines = splitLines(md("```mermaid", "graph TD", "```", "```js", "```"));
  const [m, j] = describeBlocks(lines, opts);
  assert.equal(m.other, true);
  assert.equal(j.other, false);
});

test("复制：去掉前缀、不含围栏行；引用空行是空的", () => {
  const lines = splitLines(md("> - ```js", ">   a", ">", ">     b", ">   ```"));
  assert.equal(copyText(lines, findFences(lines)[0]), "a\n\n  b");
  const top = splitLines(md("```", "x", "  y", "```"));
  assert.equal(copyText(top, findFences(top)[0]), "x\n  y");
  const empty = splitLines(md("```", "```"));
  assert.equal(copyText(empty, findFences(empty)[0]), "");
});

test("复制：前缀不整齐时尽量去掉前缀，不丢代码", () => {
  const lines = splitLines(md("  ```js", " a", "  b", "    c", "  ```"));
  assert.equal(copyText(lines, findFences(lines)[0]), "a\nb\n  c");
});
