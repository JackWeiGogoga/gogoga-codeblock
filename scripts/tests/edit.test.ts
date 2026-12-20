import { test } from "node:test";
import assert from "node:assert/strict";
import { history, undo } from "@codemirror/commands";
import { EditorSelection, EditorState } from "@codemirror/state";
import { locateAll, type Located, type Plan, planBackspace, planClose, planComment, planEnter, planOutdent, planPaste, planSelectAll, planTab } from "../../src/core/edit";
import { findFences, splitLines } from "../../src/core/fence";
import { detectUnit } from "../../src/core/indent";
import { blockBody } from "../../src/core/prefix";
import { keepsBlocks, offset, planTransaction, scan, selsOf } from "../../src/editor/apply";
import { randomNote, rng } from "./helpers/notes";

const unit = (rows: readonly string[], lang: string) => detectUnit(rows, lang, "\t");
type Op = (s: Located) => ReturnType<typeof planComment>;
const enter: Op = (s) => planEnter(s, unit);
const bksp: Op = (s) => planBackspace(s, unit);
const tab: Op = (s) => planTab(s, unit);
const outdent: Op = (s) => planOutdent(s, unit);
const close = (c: string): Op => (s) => planClose(s, c);
const paste = (t: string, align = true): Op => (s) => planPaste(s, t, align);

/** § = 光标，¦ = 选区另一端；只支持一个选区，多个 § 是多光标 */
function parse(src: string): EditorState {
  const marks: [string, number][] = [];
  let doc = "";
  for (const c of src) if (c === "§" || c === "¦") marks.push([c, doc.length]); else doc += c;
  const anchor = marks.find((m) => m[0] === "¦");
  const heads = marks.filter((m) => m[0] === "§").map((m) => m[1]);
  const selection = anchor ? EditorSelection.single(anchor[1], heads[0]) : EditorSelection.create(heads.map((h) => EditorSelection.cursor(h)));
  return EditorState.create({ doc, selection, extensions: [history(), EditorState.allowMultipleSelections.of(true)] });
}
function show(state: EditorState): string {
  let out = state.doc.toString();
  const marks = state.selection.ranges.flatMap((r) => (r.empty ? [[r.head, "§"]] : [[r.head, "§"], [r.anchor, "¦"]]) as [number, string][]).sort((a, b) => b[0] - a[0]);
  for (const [p, c] of marks) out = out.slice(0, p) + c + out.slice(p);
  return out;
}
function exec(state: EditorState, op: Op): EditorState | string {
  const { lines, blocks } = scan(state.doc);
  const spots = locateAll(lines, blocks, selsOf(state));
  if (typeof spots === "string") return spots;
  const plan = op(spots);
  if (!plan) return "native";
  if ("error" in plan) return plan.error;
  const tr = planTransaction(state, plan as Plan, "input");
  if (!keepsBlocks(tr)) return "breaks";
  let back = tr.state;
  undo({ state: tr.state, dispatch: (t) => (back = t.state) });
  assert.equal(back.doc.toString(), state.doc.toString(), "一次撤销");
  return tr.state;
}
function run(src: string, op: Op): string {
  const r = exec(parse(src), op);
  return typeof r === "string" ? r : show(r);
}

/** 每种容器：前面的行、开头围栏的前缀、内容前缀 */
const BOXES: Record<string, [string[], string, string]> = {
  顶层: [[], "", ""],
  列表空格: [["- 项"], "  ", "  "],
  列表tab: [["- 项"], "\t", "\t"],
  同一行: [[], "- ", "  "],
  引用: [[], "> ", "> "],
  callout: [["> [!note] 题"], "> ", "> "],
  两层: [[], "> > ", "> > "],
  引用里的列表: [["> - 项"], ">   ", ">   "],
};
const wrap = (box: string, lang: string, body: string, short = true) => {
  const [lead, open, pre] = BOXES[box];
  return ["前文", "", ...lead, open + "```" + lang, ...body.split("\n").map((l) => (l === "" && short ? pre.trimEnd() : pre + l)), pre + "```", "", "后文"].join("\n");
};
function each(lang: string, from: string, op: Op, to: string, opts: { top?: string } = {}) {
  for (const box of Object.keys(BOXES)) {
    const want = box === "顶层" && opts.top ? opts.top : wrap(box, lang, to);
    assert.equal(run(wrap(box, lang, from), op), want, box);
  }
}

test("回车：加一级、拆三行、保持缩进（顶层的交还原生）", () => {
  each("js", "f() {§\n  a\n}", enter, "f() {\n  §\n  a\n}");
  each("js", "  a = {§};\n    b", enter, "  a = {\n    §\n  };\n    b");
  each("js", "  f(¦x, y§)", enter, "  f(\n    §\n  )");
  each("py", "def f():§", enter, "def f():\n    §");
  each("js", "  a§b", enter, "  a\n  §b", { top: "native" });
});

test("回车：空行新起的一行带完整前缀（原生会把 > 删掉）", () => {
  assert.equal(run("> ```js\n> a\n>§\n> ```", enter), "> ```js\n> a\n>\n> §\n> ```");
  assert.equal(run("- x\n  ```js\n  a\n§\n  ```", enter), "- x\n  ```js\n  a\n\n  §\n  ```");
});

test("右括号：对齐到配对的那行", () => {
  each("js", "  if (x) {\n    a\n    §\n", close("}"), "  if (x) {\n    a\n  }§\n");
  each("js", "f([\n    §", close("]"), "f([\n]§");
  assert.equal(run("```js\n  a§\n```", close("}")), "native");
  assert.equal(run("```js\n  §\n```", close("}")), "native");
  assert.equal(run("```js\n{\n§}\n```", close("}")), "native");
  assert.equal(run("> ```js\n> {\n>§\n> ```", close("}")), "> ```js\n> {\n> }§\n> ```");
});

test("退格：退一级；容器里的行首接到上一行", () => {
  each("js", "{\n  b\n    §a\n}", bksp, "{\n  b\n  §a\n}");
  each("js", "a\n§b", bksp, "a§b", { top: "native" });
  assert.equal(run("> ```js\n> a\n>\n> §b\n> ```", bksp), "> ```js\n> a\n> §b\n> ```");
  // 第一行内容的行首：列表、引用里拦住、按了没反应（2026-12-17 主人定）
  assert.equal(run("- 项\n  ```js\n  §b\n  ```", bksp), "- 项\n  ```js\n  §b\n  ```");
  assert.equal(run("- 项\n\t```js\n\t§\n\t```", bksp), "- 项\n\t```js\n\t§\n\t```");
  assert.equal(run("- ```js\n  §b\n  ```", bksp), "- ```js\n  §b\n  ```");
  assert.equal(run("> ```js\n> §b\n> ```", bksp), "> ```js\n> §b\n> ```");
  assert.equal(run("> > ```js\n> > §\n> > ```", bksp), "> > ```js\n> > §\n> > ```");
  assert.equal(run("```js\n§b\n```", bksp), "native");
  assert.equal(run("```js\n  a§\n```", bksp), "native");
});

test("Tab / Shift+Tab", () => {
  each("js", "{\n  a\n§b\n}", tab, "{\n  a\n  §b\n}");
  each("js", "{\n  a = §1;", tab, "{\n  a =   §1;");
  each("js", "{\n  a\n}\n¦b\n\nc§", tab, "{\n  a\n}\n  ¦b\n\n  c§");
  each("go", "§", tab, "\t§");
  each("js", "{\n  a\n    §b", outdent, "{\n  a\n  §b");
  each("js", "¦  a\n    b\nc§", outdent, "¦a\n  b\nc§");
  for (const box of Object.keys(BOXES)) assert.equal(run(wrap(box, "js", "a\n§b"), outdent), wrap(box, "js", "a\n§b"), box);
  assert.equal(run("- x\n  ```js\n§  a\n  ```", tab), "- x\n  ```js\n  \t§a\n  ```", "光标在列表缩进里：插在内容前面");
});

test("选区选到下一行行首：那一行不动", () => {
  assert.equal(run("```js\n¦a\n§b\n```", tab), "```js\n\t¦a\n§b\n```");
  assert.equal(run("> ```js\n> ¦a\n§> b\n> ```", planComment), "> ```js\n> // ¦a\n§> b\n> ```");
});

test("注释：单行、多行、空行、不认识的语言", () => {
  each("js", "  a§", planComment, "  // a§");
  each("js", "¦  a\n\n    b§", planComment, "¦  // a\n\n  //   b§");
  each("html", "<p>§", planComment, "<!-- <p>§ -->");
  each("html", "§", planComment, "<!-- § -->");
  each("py", "§", planComment, "# §");
  assert.equal(run("```json\na§\n```", planComment), "unknown");
  assert.equal(run("```\na§\n```", planComment), "unknown");
  assert.equal(run("```css\na /* b */§\n```", planComment), "nested");
});

test("取消注释会露出围栏：不改", () => {
  assert.equal(run("```js\n// ```§\n```", planComment), "breaks");
  assert.equal(run("~~~js\n// ```§\n~~~", planComment), "~~~js\n```§\n~~~");
});

test("退缩进会让 ``` 变成结尾围栏：不改", () => {
  assert.equal(run("```md\n    ```§\n  x\n```", outdent), "breaks");
  assert.equal(run("````md\n    ```§\n  x\n````", outdent), "````md\n  ```§\n  x\n````");
});

test("粘贴：去公共缩进、对齐、补前缀", () => {
  each("js", "{\n  §\n}", paste("    a {\n\n      b\n    }"), "{\n  a {\n\n    b\n  }§\n}");
  each("js", "  x = §;", paste("{\r\n  a\r\n}"), "  x = {\n    a\n  }§;");
  each("js", "{\n¦  a\n§  b\n}", paste("  c\n  d\n"), "{\nc\nd\n§  b\n}");
  assert.equal(run("> ```js\n>§\n> ```", paste("a\nb")), "> ```js\n> a\n> b§\n> ```");
  assert.equal(run("```js\n§\n```", paste("单行")), "native");
});

test("粘贴为纯文本：不整理，只补前缀；顶层交还原生", () => {
  each("js", "  §", paste("    a\n  b", false), "      a\n  b§", { top: "native" });
});

test("粘贴的内容会提前结束代码块：不接管", () => {
  assert.equal(run("```md\n§\n```", paste("a\n```\nb")), "breaks");
  assert.equal(run("````md\n§\n````", paste("a\n```\nb")), "````md\na\n```\nb§\n````");
});

test("多光标：都在内容里一起处理；跨了内外、落在围栏行交还原生", () => {
  assert.equal(run("```js\nf {§\nb§\n```", enter), "```js\nf {\n\t§\nb\n§\n```");
  assert.equal(run("§前\n```js\nf {§\n```", enter), "outside");
  assert.equal(run("```js§\na\n```", tab), "outside");
  assert.equal(run("```js\n¦a\n```\n后§", tab), "outside");
  assert.equal(run("```js\n  §  §a\n```", bksp), "native", "两个光标的改动重叠");
  assert.equal(run("```js\n§a\n```\n\n> ```py\n> b§\n> ```", planComment), "```js\n// §a\n```\n\n> ```py\n> # b§\n> ```");
});

test("认不准的不改：有歧义、前缀不整齐", () => {
  assert.equal(run("- a\n  ```js\nx§\n  ```", tab), "mismatch");
  assert.equal(run("> ```js\n> a§\n>b\n> ```", tab), "uneven");
});

test("Cmd+A：选中内容（不含围栏行），已经选中就交还", () => {
  const all = (src: string) => {
    const st = parse(src);
    const { lines, blocks } = scan(st.doc);
    const s = planSelectAll(lines, blocks, selsOf(st));
    return s && show(st.update({ selection: EditorSelection.single(offset(st.doc, s.anchor), offset(st.doc, s.head)) }).state);
  };
  for (const box of Object.keys(BOXES)) {
    assert.equal(all(wrap(box, "js", "a\n b§\nc")), wrap(box, "js", "¦a\n b\nc§"), box);
    assert.equal(all(wrap(box, "js", "¦a\n b\nc§")), null, box);
  }
  assert.equal(all("```js\n§\n```"), null);
  assert.equal(all("```js§\na\n```"), null);
  assert.equal(all("x§\n```js\na\n```"), null);
});

test("随机压力：每种操作在随机笔记的随机位置做，代码块外逐字不变、前缀完整、一次撤销", () => {
  const ops: Op[] = [enter, bksp, tab, outdent, planComment, close("}"), paste("  a {\n\n    b\n  }"), paste("x\n  y\n", false), paste("a\n```\n~~~\nb")];
  let done = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const r = rng(seed * 31337);
    const { text } = randomNote(seed);
    const state = EditorState.create({ doc: text, extensions: [history(), EditorState.allowMultipleSelections.of(true)] });
    const { lines, blocks } = scan(state.doc);
    for (const block of blocks) {
      if (block.to <= block.from) continue;
      const at = () => {
        const line = block.from + r.int(block.to - block.from);
        return offset(state.doc, { line, ch: r.int(lines[line].length + 1) });
      };
      const a = at();
      const st = state.update({ selection: EditorSelection.single(a, r.chance(0.5) ? a : at()) }).state;
      const out = exec(st, r.pick(ops));
      if (typeof out === "string") continue;
      done++;
      const now = splitLines(out.doc.toString());
      const label = `seed ${seed}\n${show(st)}\n=====\n${show(out)}`;
      const tail = lines.length - block.to;
      assert.deepEqual(now.slice(0, block.from), lines.slice(0, block.from), label);
      assert.deepEqual(now.slice(now.length - tail), lines.slice(block.to), label);
      const nb = findFences(now).find((b) => b.open === block.open);
      assert.ok(nb, label);
      assert.ok(blockBody(now, nb), "前缀不整齐\n" + label);
    }
  }
  assert.ok(done > 800, `真正改了的次数太少：${done}`);
});
