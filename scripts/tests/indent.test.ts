import { test } from "node:test";
import assert from "node:assert/strict";
import { backspaceCount, dedentAll, dedentCount, detectUnit, enterRule, maskCode, matchOpener, tabText } from "../../src/core/indent";

test("缩进单位：按代码块自己的写法，看不出来按语言惯例，再按 fallback", () => {
  assert.equal(detectUnit(["{", "  a", "  b", "}"], "js", "\t"), "  ");
  assert.equal(detectUnit(["{", "    a", "}"], "js", "\t"), "    ");
  assert.equal(detectUnit(["{", "\ta", "}"], "js", "  "), "\t");
  assert.equal(detectUnit(["a {", "  b {", "    c {", "      d", "}"], "js", "\t"), "  ");
  assert.equal(detectUnit(["/**", " * 说明", " */", "f() {", "    a", "}"], "js", "\t"), "    ", "注释的一格不算");
  assert.equal(detectUnit([""], "python", "\t"), "    ");
  assert.equal(detectUnit([""], "go", "  "), "\t");
  assert.equal(detectUnit(["all:"], "makefile", "  "), "\t");
  assert.equal(detectUnit([], "yaml", "\t"), "  ");
  assert.equal(detectUnit(["a"], "js", "   "), "   ");
  assert.equal(detectUnit(["x"], "", "\t"), "\t");
});

test("回车：行尾开括号加一级，注释和字符串里的不算", () => {
  const cases: [string, string, string, string][] = [
    ["if (x) {", "", "js", "indent"],
    ["if (x) { // 说明", "", "js", "indent"],
    ["if (x) { /* a */", "", "js", "indent"],
    ["// if {", "", "js", "keep"],
    ['s = "{"', "", "js", "keep"],
    ['u = "http://x" + {', "", "js", "indent"],
    ["impl<'a> Foo {", "", "rust", "indent"],
    ["foo(", "", "js", "indent"],
    ["a = [", "", "", "indent"],
    ["a = {", "}", "js", "split"],
    ["f({", "})", "js", "split"],
    ["f(", "]", "js", "indent"],
    ["def f():", "", "python", "indent"],
    ["def f():  # 说明", "", "py", "indent"],
    ["x[1:", "2]", "python", "keep"],
    ["a:", "", "yml", "indent"],
    ["a: 1", "", "yaml", "keep"],
    ["case 1:", "", "js", "keep"],
    ["<div class=\"a\">", "", "html", "indent"],
    ["<div>", "</div>", "html", "split"],
    ["<br>", "", "html", "keep"],
    ["<br/>", "", "html", "keep"],
    ["</div>", "", "html", "keep"],
    ["<Foo a={1}>", "", "tsx", "indent"],
    ["let a: Foo<Bar>", "", "tsx", "keep"],
    ["<a title=\"x>y\">", "", "html", "indent"],
    ["a > b", "", "html", "keep"],
    ["<div>", "", "js", "keep"],
    ["", "", "js", "keep"],
  ];
  for (const [b, a, lang, want] of cases) assert.equal(enterRule(b, a, lang), want, `${lang}: ${b}|${a}`);
});

test("盖掉字符串和注释", () => {
  assert.equal(maskCode("a('(') // )", "js").code, "a(sss) ");
  assert.equal(maskCode("echo $# # 注释", "bash").code, "echo $# ");
  assert.equal(maskCode("50\\% {", "latex").code, "50\\% {");
  assert.equal(maskCode("it's {", "js").code, "it's {");
});

test("右括号：找到配对的那行，跳过里面已经配好的、字符串里的", () => {
  const rows = ["  if (x) {", "    a({", "    })", "    s = '{'", "    "];
  assert.equal(matchOpener(rows, 4, "}", "js"), "  ");
  assert.equal(matchOpener(rows, 4, "]", "js"), null);
  assert.equal(matchOpener(["\tf(", "\t\t"], 1, ")", "js"), "\t");
});

test("退格、Shift+Tab、Tab 的字符数", () => {
  assert.equal(backspaceCount("    ", "  "), 2);
  assert.equal(backspaceCount("     ", "    "), 1);
  assert.equal(backspaceCount("   ", "    "), 3);
  assert.equal(backspaceCount("\t\t", "\t"), 1);
  assert.equal(backspaceCount("\t ", "    "), 1);
  assert.equal(dedentCount("    a", "  "), 2);
  assert.equal(dedentCount(" a", "    "), 1);
  assert.equal(dedentCount("\ta", "  "), 1);
  assert.equal(dedentCount("    a", "\t"), 4);
  assert.equal(dedentCount("a", "\t"), 0);
  assert.equal(tabText("   ", "    "), " ");
  assert.equal(tabText("", "  "), "  ");
  assert.equal(tabText("a = ", "    "), "    ");
  assert.equal(tabText("  ", "\t"), "\t");
});

test("去公共缩进：空行不算、不留多余空白", () => {
  assert.deepEqual(dedentAll(["    a", "", "      b", "  ", "    c"]), ["a", "", "  b", "", "c"]);
  assert.deepEqual(dedentAll(["def f():", "    return 1"]), ["def f():", "    return 1"]);
  assert.deepEqual(dedentAll(["\ta", "\t\tb"]), ["a", "\tb"]);
  assert.deepEqual(dedentAll(["\ta", "    b"]), ["\ta", "    b"]);
});
