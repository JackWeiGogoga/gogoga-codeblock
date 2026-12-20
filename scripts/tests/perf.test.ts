import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorSelection, EditorState } from "@codemirror/state";
import { locateAll, planEnter } from "../../src/core/edit";
import { findFences, splitLines } from "../../src/core/fence";
import { detectUnit } from "../../src/core/indent";
import { parseInfo } from "../../src/core/info";
import { blockBody } from "../../src/core/prefix";
import { keepsBlocks, planTransaction, scan, selsOf } from "../../src/editor/apply";

/** 取几次里最快的一次，避开 CI 机器偶尔的抖动 */
function best(fn: () => void, times = 5): number {
  let min = Infinity;
  for (let i = 0; i < times; i++) {
    const t = performance.now();
    fn();
    min = Math.min(min, performance.now() - t);
  }
  return min;
}

test("5000 行、200 个代码块的笔记：整篇扫描 + 解析 info + 剥前缀在几十毫秒内", () => {
  const parts: string[] = [];
  for (let i = 0; i < 200; i++) {
    const p = ["", "> ", "  ", "> > "][i % 4];
    if (p === "  ") parts.push("- 列表项");
    parts.push(`${p}\`\`\`ts title="块 ${i}" {1,3-5} fold`);
    for (let j = 0; j < 20; j++) parts.push(`${p}const v${j} = ${j}; // ${"x".repeat(j)}`);
    parts.push(`${p}\`\`\``, "", "正文段落，有 **粗体** 和 `行内代码`。", "");
  }
  const lines = splitLines(parts.join("\n"));
  assert.ok(lines.length >= 5000, String(lines.length));
  let count = 0;
  const ms = best(() => {
    const blocks = findFences(lines);
    for (const b of blocks) {
      parseInfo(b.info);
      assert.ok(blockBody(lines, b));
    }
    count = blocks.length;
  });
  assert.equal(count, 200);
  assert.ok(ms < 50, `用了 ${ms.toFixed(1)} ms`);
});

test("3000 行的单个代码块：扫描在几毫秒内", () => {
  const lines = ["```js", ...Array.from({ length: 3000 }, (_, i) => `  line(${i});`), "```"];
  const ms = best(() => assert.equal(findFences(lines).length, 1));
  assert.ok(ms < 20, `用了 ${ms.toFixed(1)} ms`);
});

test("5000 行笔记里的 3000 行代码块按一次回车：认代码块、算改动、改完核对，远低于 50 ms", () => {
  const doc = [...Array.from({ length: 2000 }, (_, i) => `正文 ${i}`), "", "> ```js", ...Array.from({ length: 3000 }, (_, i) => `>   f${i}() {`), "> ```"].join("\n");
  const ms = best(() => {
    const state = EditorState.create({ doc, selection: EditorSelection.cursor(doc.length - 6) });
    const { lines, blocks } = scan(state.doc);
    const spots = locateAll(lines, blocks, selsOf(state));
    assert.ok(typeof spots !== "string");
    const plan = planEnter(spots, (rows, lang) => detectUnit(rows, lang, "\t"));
    assert.ok(plan && keepsBlocks(planTransaction(state, plan, "input")));
  });
  assert.ok(ms < 50, `用了 ${ms.toFixed(1)} ms`);
});
