import { test } from "node:test";
import assert from "node:assert/strict";
import { findFences, splitLines } from "../../src/core/fence";
import { formatCode } from "../../src/core/format";
import { blockBody } from "../../src/core/prefix";
import { editLang, editTitle, type InfoEdit } from "../../src/core/info";
import { changeBody, changeInfo, findRaw, rawOf, rewriteBlock, type Sure } from "../../src/core/rewrite";
import { randomNote } from "./helpers/notes";

const raws = (text: string) => {
  const lines = splitLines(text);
  return findFences(lines).map((b) => ({ raw: rawOf(lines, b), body: blockBody(lines, b)?.body ?? null }));
};
const put = (text: string, raw: string, body: string[]) => {
  const r = rewriteBlock(text, raw, changeBody(body));
  return typeof r === "string" ? r : r.text;
};

test("按原文找：正好一处才改；找不到、多处、写法有歧义都拒绝", () => {
  const one = "前\n\n```js\na\n```\n\n后\n";
  assert.equal(put(one, "```js\na\n```", ["b", "c"]), "前\n\n```js\nb\nc\n```\n\n后\n");
  assert.equal(put(one, "```js\nz\n```", ["b"]), "missing");
  assert.equal(put(one + "\n```js\na\n```\n", "```js\na\n```", ["b"]), "many");
  assert.equal(put(one + "\n```js title=x\na\n```\n", "```js\na\n```", ["b"]), "前\n\n```js\nb\n```\n\n后\n\n```js title=x\na\n```\n", "参数不一样就不算一样");
  const odd = "- a\n  ```js\nx\n  ```\n";
  const found = findRaw(splitLines(odd), rawOf(splitLines(odd), findFences(odd)[0]));
  assert.ok(found === "mismatch", String(found));
});

test("写回会提前结束代码块的内容：拒绝", () => {
  assert.equal(put("```md\na\n```\nb", "```md\na\n```", ["a", "```", "b"]), "breaks");
});

test("CRLF：新写的行也是 CRLF，没改的行逐字不动；LF、CRLF 混着的照各自的", () => {
  assert.equal(put("前\r\n> ```js\r\n> a\r\n> ```\r\n后\r\n", "> ```js\n> a\n> ```", ["b", "", "c"]), "前\r\n> ```js\r\n> b\r\n>\r\n> c\r\n> ```\r\n后\r\n");
  assert.equal(put("前\r\n```js\na\n```\n后\r\n", "```js\na\n```", ["b", "c"]), "前\r\n```js\nb\nc\n```\n后\r\n");
  assert.equal(put("```js\r\na", "```js\na", ["b", "c"]), "```js\r\nb\r\nc", "没有结尾围栏、文件末尾没有换行");
  assert.equal(put("```js\r\na", "```js\na", ["a", "b"]), "```js\r\na\r\nb", "在末尾加行");
  assert.equal(put("```js\r\na\r\nb", "```js\na\nb", ["a"]), "```js\r\na", "删掉末尾的行");
});

/** 随机笔记里逐个改写：原文在这篇里唯一的才改 */
function stress(change: (body: string[]) => string[], crlf: boolean, label: string): number {
  let done = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const lf = randomNote(seed).text;
    const text = crlf ? lf.replace(/\n/g, "\r\n") : lf;
    for (const [i, b] of raws(text).entries()) {
      if (!b.body) {
        assert.ok(["uneven", "breaks", "mismatch", "many"].includes(put(text, b.raw, [])), `${label} seed ${seed}：前缀不整齐要拒绝`);
        continue;
      }
      const next = change(b.body);
      const out = put(text, b.raw, next);
      if (["many", "mismatch", "breaks"].includes(out)) continue;
      assert.notEqual(out, "missing", `seed ${seed}`);
      done++;
      const at = text.split(/\r?\n/);
      const block = findFences(at)[i];
      const now = out.split(/\r?\n/);
      const tail = at.length - block.to;
      assert.deepEqual(now.slice(0, block.from), at.slice(0, block.from), `${label} seed ${seed} 前面`);
      assert.deepEqual(now.slice(now.length - tail), at.slice(at.length - tail), `${label} seed ${seed} 后面`);
      assert.deepEqual(raws(out)[i].body, next, `${label} seed ${seed} 内容`);
      if (crlf) assert.ok(!/[^\r]\n|^\n|\r$/.test(out), `${label} seed ${seed} 有行不是 CRLF`);
    }
  }
  return done;
}

test("随机压力（4.6 第 9 条）：恒等格式化整篇逐字不变", () => {
  for (const crlf of [false, true]) {
    for (let seed = 1; seed <= 600; seed++) {
      const lf = randomNote(seed).text;
      const text = crlf ? lf.replace(/\n/g, "\r\n") : lf;
      for (const b of raws(text)) {
        if (!b.body) continue;
        const out = put(text, b.raw, b.body);
        if (!["many", "mismatch"].includes(out)) assert.equal(out, text, `seed ${seed}`);
      }
    }
  }
});

test("随机压力（4.6 第 9 条）：每行加一个字、插空行，块外逐字不变、块内前缀完整，CRLF 不变", () => {
  for (const crlf of [false, true]) {
    assert.ok(stress((b) => b.map((l) => l + "字"), crlf, "加字") > 500);
    assert.ok(stress((b) => b.flatMap((l) => [l, "", "新"]), crlf, "加行") > 500);
    assert.ok(stress((b) => b.slice(1), crlf, "删行") > 500);
  }
});

test("真的格式化器放进各种容器：前缀完整，再格式化一次不变", async () => {
  const boxes: [string, string][] = [["", ""], ["- 项\n  ", "  "], ["- 项\n\t", "\t"], ["> ", "> "], ["> [!note] 题\n> ", "> "], ["> > ", "> > "]];
  for (const [lead, pre] of boxes) {
    const text = `前文\n\n${lead}\`\`\`js\n${pre}if(a){b()\n${pre.trimEnd()}\n${pre}c()}\n${pre}\`\`\`\n\n后文`;
    const { raw, body } = raws(text)[0];
    const r = await formatCode("js", body!.join("\n"), { unit: "  ", cursor: null });
    assert.ok(r.ok);
    const want = ["if (a) {", "  b();", "", "  c();", "}"].map((l) => (l ? pre + l : pre.trimEnd() === ">" || pre.includes(">") ? pre.trimEnd() : "")).join("\n");
    assert.equal(put(text, raw, r.code.split("\n")), `前文\n\n${lead}\`\`\`js\n${want}\n${pre}\`\`\`\n\n后文`);
  }
});

test("改参数：只动开头那行的那一段；列表、引用、CRLF、没有结尾围栏", () => {
  const line = (text: string, raw: string, edit: InfoEdit, sure?: Sure) => {
    const r = rewriteBlock(text, raw, changeInfo(edit), sure);
    return typeof r === "string" ? r : r.text;
  };
  const doc = "头  \r\n\r\n> - ```ts  title:旧 {2}  \r\n>   x\r\n>   ```\r\n\r\n尾";
  const raw = "> - ```ts  title:旧 {2}  \n>   x\n>   ```";
  assert.equal(line(doc, raw, editTitle("新 题")), doc.replace("title:旧", 'title="新 题"'));
  assert.equal(line(doc, raw, editLang("go")), doc.replace("ts ", "go "));
  assert.equal(line(doc, raw, editTitle("")), doc.replace("  title:旧", ""));
  assert.equal(line("```", "```", editLang("js")), "```js");
  assert.equal(line("~~~~\na\n~~~~", "~~~~\na\n~~~~", editTitle("x")), '~~~~title="x"\na\n~~~~');
  assert.equal(line(doc, raw, editTitle("a`b")), "backtick");
  // 两处一样：认不准；说得准是哪一处、而且整篇没变的才改
  const two = "```js\na\n```\n\n```js\na\n```";
  assert.equal(line(two, "```js\na\n```", editTitle("x")), "many");
  assert.equal(line(two, "```js\na\n```", editTitle("x"), { text: two, open: 4 }), '```js\na\n```\n\n```js title="x"\na\n```');
  assert.equal(line(two + "\n", "```js\na\n```", editTitle("x"), { text: two, open: 4 }), "many");
});
