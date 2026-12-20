import { test } from "node:test";
import assert from "node:assert/strict";
import { canFormat, failure, formatCode } from "../../src/core/format";
import { formatterFor } from "../../src/core/format/languages";
import { LANGS } from "../../src/core/lang";

const go = async (lang: string, code: string, unit = "  ", cursor: number | null = null) => formatCode(lang, code, { unit, cursor });
async function ok(lang: string, code: string, unit = "  "): Promise<string> {
  const r = await go(lang, code, unit);
  assert.ok(r.ok, `${lang}: ${r.ok ? "" : r.message}`);
  return r.code;
}

/** 每种语言：[代码, 整齐的结果, 语法错误的代码, 出错的行]；Markdown 没有语法错误 */
const JS: [string, string, string, number] = ["const a={b:1}\nif(a){go( a )}", "const a = { b: 1 };\nif (a) {\n  go(a);\n}", "const a = 1;\nlet = = 2;", 2];
const TS: typeof JS = ["const a:number=1\nfunction f<T>(x:T):T{return x}", "const a: number = 1;\nfunction f<T>(x: T): T {\n  return x;\n}", "type A = ;\n", 1];
const JSON_: typeof JS = ['{"a":1,\n"b":[1,2]}', '{ "a": 1, "b": [1, 2] }', '{\n  "a": 1,\n  "b": \n}', 4];
const SQL: typeof JS = ["select a,b from t where a=1", "select\n  a,\n  b\nfrom\n  t\nwhere\n  a = 1", "select a\nfrom (b", 2];
const SAMPLES: Record<string, [string, string, string, number] | [string, string]> = {
  javascript: JS, dataviewjs: JS, typescript: TS,
  jsx: ["const a=<div  id='x'>{b}</div>", 'const a = <div id="x">{b}</div>;', "const a = <div>\n  <b>\n</div>;", 3],
  tsx: ["const a:A=<B<C>  x={1}/>", "const a: A = <B<C> x={1} />;", "const a: = <B/>;", 1],
  json: JSON_, jsonc: ['// 说明\n{"a":1}', '// 说明\n{ "a": 1 }', '{\n  "a" 1\n}', 2], json5: ["{a:1,b:'x'}", '{ a: 1, b: "x" }', "{\n  a: 1\n  b: 2\n}", 3],
  css: ["a{color:red;b:c}", "a {\n  color: red;\n  b: c;\n}", "a {\n  color: red;\n", 1],
  scss: ["$x:1px;\na{&:hover{b:$x}}", "$x: 1px;\na {\n  &:hover {\n    b: $x;\n  }\n}", "a {\n  b: c;\n}}\n", 3],
  less: ["@x:1px;\na{.m();b:@x}", "@x: 1px;\na {\n  .m();\n  b: @x;\n}", "a {\n  b: c;\n", 1],
  html: ["<div><p>a</p><p>b</p></div>", "<div>\n  <p>a</p>\n  <p>b</p>\n</div>", "<div>\n  </p>\n</div>", 2],
  vue: ["<template><a  :b='c+1'/></template>\n<script>\nlet a=1\n</script>", '<template><a :b="c + 1" /></template>\n<script>\nlet a = 1;\n</script>', "<template>\n  <a></b>\n</template>", 2],
  yaml: ["a:   1\nb:\n    - x\n    -   y", "a: 1\nb:\n  - x\n  - y", "a: 1\nb: [1, 2\nc: 3", 3],
  markdown: ["# 标题\n* a\n* b", "# 标题\n\n- a\n- b"],
  graphql: ["query{a(b:1){c}}", "query {\n  a(b: 1) {\n    c\n  }\n}", "query {\n  a(\n}", 3],
  python: ["x=1", "x = 1", "def f(:\n  pass", 1],
  go: ["x:=1", "x := 1", "package main\nvar = 1", 2],
};

const CASES = new Map(Object.entries(SAMPLES));
for (const { id } of LANGS) {
  if (formatterFor(id)?.kind === "sql") CASES.set(id, SQL);
}

test("格式化样例（含 SQL 各方言）：典型输出、再格式化一次不变", async () => {
  for (const [lang, sample] of CASES) {
    const out = await ok(lang, sample[0]);
    assert.equal(out, sample[1], lang);
    assert.equal(await ok(lang, out), out, `${lang} 再来一次`);
  }
});

test("语法错误样例给出行列号和一行说明", async () => {
  for (const [lang, sample] of CASES) {
    if (sample.length === 2) continue;
    const [, , bad, line] = sample;
    const r = await go(lang, bad);
    assert.ok(!r.ok, `${lang} 应该报错`);
    assert.equal(r.line, line, `${lang}: ${r.message} (${r.line}:${r.col})`);
    assert.ok(r.col !== null && r.col >= 1 && r.message && !/\n|\(\d+:\d+\)/.test(r.message), `${lang}: ${r.message}`);
  }
});

test("规划 F6 表里的语言和别名都能格式化，其他的不能", () => {
  const yes = "js javascript jsx mjs cjs dataviewjs ts typescript tsx mts cts json jsonc json5 css scss less html htm vue yaml yml md markdown graphql gql sql mysql postgresql postgres psql sqlite plsql tsql mssql mariadb bigquery snowflake redshift duckdb hive sparksql trino python py py3 python3 go golang java c cpp cs objc rust bash php xml JS Json";
  for (const l of yes.split(" ")) assert.ok(canFormat(l), l);
  for (const l of ["", "sh", "zsh", "mermaid", "dataview", "没听过"]) assert.ok(!canFormat(l), l);
});

test("缩进跟着代码块：tab、4 空格；YAML 不用 tab", async () => {
  assert.equal(await ok("js", "if(a){b()}", "\t"), "if (a) {\n\tb();\n}");
  assert.equal(await ok("js", "if(a){b()}", "    "), "if (a) {\n    b();\n}");
  assert.equal(await ok("sql", "select a", "\t"), "select\n\ta");
  assert.equal(await ok("yaml", "a:\n    - {b: 1}\n", "\t"), "a:\n  - { b: 1 }");
});

test("空的、只有空白的代码原样；dataviewjs 顶层 return / await 不报错", async () => {
  assert.equal(await ok("js", ""), "");
  assert.equal(await ok("css", "  \n"), "  \n");
  assert.equal(await ok("dataviewjs", "if(!a)return\nawait b()"), "if (!a) return;\nawait b();");
});

test("光标留在原来那段代码上", async () => {
  for (const [lang, code, word] of [["js", "if(a){go( bb )}", "bb"], ["sql", "select a,bb from t", "bb"], ["yaml", "a:   1\nbb:   2", "bb"]]) {
    const r = await go(lang, code, "  ", code.indexOf(word) + 1);
    assert.ok(r.ok && r.cursor !== null);
    assert.equal(r.code.slice(r.cursor - 1, r.cursor + 1), word, lang);
  }
});

test("错误整理：行号超出代码落到最后一行；没有位置的只有说明；太长截断", () => {
  const at = (line: number, column: number) => Object.assign(new SyntaxError("x (9:1)\n> 9 |"), { loc: { start: { line, column } } });
  assert.deepEqual(failure(at(9, 1), "a\nbc"), { ok: false, message: "x", line: 2, col: 3 });
  assert.deepEqual(failure(new Error("坏了"), "a"), { ok: false, message: "坏了", line: null, col: null });
  assert.equal(failure("y".repeat(500), "a").message.length, 201);
});
