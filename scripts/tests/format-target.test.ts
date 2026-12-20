import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState } from "@codemirror/state";
import { formatTarget, setFormatTarget } from "../../src/editor/format-target";

const raw = "```go\nx:=1\n```";
const doc = `# A\n\n${raw}\n\n# B\n\n${raw}\n`;

function pending() {
  const state = EditorState.create({ doc, extensions: [formatTarget] });
  const from = doc.indexOf(raw);
  return state.update({ effects: setFormatTarget.of({ from, to: from + raw.length }) }).state;
}

test("outside edits, including an identical insertion at the fence boundary, preserve the original range", () => {
  const start = pending();
  const original = start.field(formatTarget)!;
  const insert = raw + "\n\n";
  const state = start.update({ changes: [{ from: original.from, insert }, { from: start.doc.length, insert: "# Tail" }] }).state;
  assert.deepEqual(state.field(formatTarget), { from: original.from + insert.length, to: original.to + insert.length });
  assert.equal(state.doc.sliceString(original.from + insert.length, original.to + insert.length), raw);
});

test("a cut and paste, or a byte-identical replacement, invalidates the original range", () => {
  const start = pending();
  const { from, to } = start.field(formatTarget)!;
  assert.equal(start.update({ changes: [{ from, to }, { from: start.doc.length, insert: raw }] }).state.field(formatTarget), null);
  assert.equal(start.update({ changes: { from, to, insert: raw } }).state.field(formatTarget), null);
});

test("edits within the range invalidate its identity even if later reverted", () => {
  const start = pending();
  const { from } = start.field(formatTarget)!;
  const edited = start.update({ changes: { from: from + 1, insert: "!" } }).state;
  const reverted = edited.update({ changes: { from: from + 1, to: from + 2 } }).state;
  assert.equal(reverted.doc.toString(), doc);
  assert.equal(reverted.field(formatTarget), null);
});
