import { test } from "node:test";
import assert from "node:assert/strict";
import { splitLines } from "../../src/editor/split-lines";

/** 够用的假节点：文字、元素、cloneNode(false)、appendChild */
class N {
  childNodes: N[] = [];
  constructor(readonly nodeType: number, public nodeValue: string | null, readonly cls = "") {}
  cloneNode(): N {
    return new N(this.nodeType, this.nodeValue, this.cls);
  }
  appendChild(n: N): N {
    this.childNodes.push(n);
    return n;
  }
}
const T = (s: string) => new N(3, s);
const E = (cls: string, ...kids: N[]) => {
  const e = new N(1, null, cls);
  e.childNodes = kids;
  return e;
};
const show = (n: N): string => (n.nodeType === 3 ? (n.nodeValue ?? "") : `<${n.cls}>${n.childNodes.map(show).join("")}</>`);
const text = (n: N): string => (n.nodeType === 3 ? (n.nodeValue ?? "") : n.childNodes.map(text).join(""));
const split = (...nodes: N[]) => splitLines(nodes as unknown as Node[]).map((l) => (l as unknown as N[]).map(show).join(""));

test("按行拆：每行带着自己的换行，末尾换行不多出一行，空行保留", () => {
  assert.deepEqual(split(T("a\n\nb\n")), ["a\n", "\n", "b\n"]);
  assert.deepEqual(split(T("a\nb")), ["a\n", "b"]);
  assert.deepEqual(split(T("a")), ["a"]);
  assert.deepEqual(split(), []);
  assert.deepEqual(split(T("")), []);
});

test("token 在行中间、换行在 token 之间", () => {
  assert.deepEqual(split(E("k", T("const")), T(" a\n"), E("k", T("let")), T(" b\n")), ["<k>const</> a\n", "<k>let</> b\n"]);
});

test("跨行的 token（多行注释、嵌套）：每行复制一份外壳", () => {
  assert.deepEqual(split(T("x "), E("c", T("/* 1\n2\n3 */")), T(" y\n")), ["x <c>/* 1\n</>", "<c>2\n</>", "<c>3 */</> y\n"]);
  assert.deepEqual(split(E("t", T("`a"), E("i", T("${\n}")), T("\nb`"))), ["<t>`a<i>${\n</></>", "<t><i>}</>\n</>", "<t>b`</>"]);
  assert.deepEqual(split(E("c", T("// a\n")), T("b")), ["<c>// a\n</>", "b"]);
});

test("拆完文字逐字不变，原来的节点没动", () => {
  const src = [E("c", T("/*\n\n中文\t*/\n")), T("  x\n\n"), E("s", T("`1\n"), E("i", T("2")), T("\n`"))];
  const before = src.map(show).join("");
  const lines = splitLines(src as unknown as Node[]) as unknown as N[][];
  assert.equal(lines.flat().map(text).join(""), src.map(text).join(""));
  assert.equal(lines.length, text(E("", ...src)).split("\n").length);
  assert.equal(src.map(show).join(""), before);
});
