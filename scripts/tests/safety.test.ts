import { test } from "node:test";
import assert from "node:assert/strict";
import { findFences, splitLines } from "../../src/core/fence";
import { blockBody, safeReplaceBody } from "../../src/core/prefix";
import { checkRewrite, randomNote, rng } from "./helpers/notes";

const N = 600;

test("随机笔记：找到的代码块和生成时记下的一致（位置、内容、前缀不整齐的被拒绝）", () => {
  for (let seed = 1; seed <= N; seed++) {
    const note = randomNote(seed);
    const lines = splitLines(note.text);
    const got = findFences(lines);
    const label = `seed ${seed}\n${note.text}`;
    assert.deepEqual(got.map((b) => b.open), note.blocks.map((b) => b.open), label);
    got.forEach((b, i) => {
      assert.equal(b.close >= 0, note.blocks[i].closed, label);
      assert.deepEqual(blockBody(lines, b)?.body ?? null, note.blocks[i].body, label);
    });
  }
});

test("恒等改写：整篇逐字不变", () => {
  for (let seed = 1; seed <= N; seed++) {
    const { text } = randomNote(seed);
    const { out } = checkRewrite(text, (body) => body, `seed ${seed}`);
    assert.equal(out, text, `seed ${seed}`);
  }
});

test("每行加一个字：块外逐字不变、块内前缀完整", () => {
  for (let seed = 1; seed <= N; seed++) {
    checkRewrite(randomNote(seed).text, (body) => body.map((l) => l + "字"), `seed ${seed}`);
  }
});

test("增删行、加空行、清空：块外逐字不变、引用不断", () => {
  for (let seed = 1; seed <= N; seed++) {
    const r = rng(seed * 7919);
    const { text } = randomNote(seed);
    checkRewrite(text, (body) => {
      const out = [...body];
      const ops = 1 + r.int(4);
      for (let k = 0; k < ops; k++) {
        const at = r.int(out.length + 1);
        const op = r.int(4);
        if (op === 0) out.splice(at, 0, "");
        else if (op === 1) out.splice(at, 0, "  新的一行");
        else if (op === 2 && out.length) out.splice(Math.min(at, out.length - 1), 1);
        else out.splice(at, 0, "", "");
      }
      return r.chance(0.1) ? [] : out;
    }, `seed ${seed}`);
  }
});

test("朴素实现（不剥前缀直接改）会被框架抓到", () => {
  // 确认框架真的测到东西：引用里加空行不补 > 时引用断开
  const text = ["> ```js", "> a", "> ```"].join("\n");
  const broken = text.replace("> a", "> a\n\n> b");
  const before = findFences(text);
  const after = findFences(broken);
  assert.equal(before.length, 1);
  assert.notEqual(after[0].close, 4, "空行没有 > 时代码块应该在那里断开");
});

test("插入会结束代码块的行：safeReplaceBody 一律拒绝，其余照常改，块外逐字不变", () => {
  const danger = ["```", "~~~", "   ```", "    ```", "\t```", " ````", "~~~~~", "`````  "];
  let refused = 0;
  for (let seed = 1; seed <= N; seed++) {
    const r = rng(seed * 104729);
    const { results } = checkRewrite(randomNote(seed).text, (body) => {
      const out = [...body];
      out.splice(r.int(out.length + 1), 0, r.chance(0.5) ? r.pick(danger) : "安全的一行");
      return out;
    }, `seed ${seed}`, safeReplaceBody);
    refused += results.filter((x) => x.before && !x.after).length;
  }
  assert.ok(refused > 100, `危险的改写应该有不少被拒绝（实际 ${refused}）`);
});
