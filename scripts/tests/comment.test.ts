import { test } from "node:test";
import assert from "node:assert/strict";
import { toggleComment } from "../../src/core/comment";
import { commentFor, LANGS } from "../../src/core/lang";

function run(text: string, lang: string): string | "nested" {
  const rows = text.split("\n");
  const got = toggleComment(rows.map((t, row) => ({ row, text: t })), commentFor(lang)!);
  if (got === "nested") return got;
  for (const e of [...got].reverse()) rows[e.row] = rows[e.row].slice(0, e.at) + e.ins + rows[e.row].slice(e.at + e.del);
  return rows.join("\n");
}

test("注释：加在最小缩进处，空行不动；再按一次逐字还原", () => {
  for (const [lang, src, want] of [
    ["js", "  if (x) {\n\n    y()\n  }", "  // if (x) {\n\n  //   y()\n  // }"],
    ["py", "a\n  b", "# a\n#   b"],
    ["sql", "select 1", "-- select 1"],
    ["css", "  a: b;\n    c: d;", "  /* a: b; */\n  /*   c: d; */"],
    ["html", "<p>\n  x  ", "<!-- <p> -->\n<!--   x   -->"],
    ["mermaid", "A-->B", "%% A-->B"],
    ["batch", "echo", "REM echo"],
  ]) {
    assert.equal(run(src, lang), want, lang);
    assert.equal(run(want, lang), src, lang + " 还原");
  }
});

test("每种有注释写法的语言：加上再去掉逐字还原", () => {
  const src = "  x = 1\n\n\ty\n    z  ";
  for (const d of LANGS) if (d.comment) assert.equal(run(run(src, d.id), d.id), src, d.id);
});

test("取消：没有空格的也认；词形的注释要整词", () => {
  assert.equal(run("//a\n  // b", "js"), "a\n  b");
  assert.equal(run("REMOVE x", "batch"), "REM REMOVE x");
  assert.equal(run("rem x", "batch"), "x");
  assert.equal(run("<!--a-->", "html"), "a");
  assert.equal(run("<!-- -->", "html"), "");
});

test("有的注释了有的没有：行注释统一再加一层；块注释只包没注释的", () => {
  assert.equal(run("// a\nb", "js"), "// // a\n// b");
  assert.equal(run("<!-- a -->\nb", "html"), "<!-- a -->\n<!-- b -->");
});

test("块注释：行里已经有一段注释，不改", () => {
  assert.equal(run("a: b; /* c */", "css"), "nested");
  assert.equal(run("<!-- a --> x <!-- b -->", "html"), "nested");
});
