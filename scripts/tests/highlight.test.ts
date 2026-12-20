import assert from "node:assert/strict";
import { test } from "node:test";
import { Highlighting } from "../../src/core/highlight";

test("JavaScript highlights separate scopes, preserves text and rejects over-limit input", async () => {
  const highlight = new Highlighting();
  try {
    assert.equal(await highlight.load("javascript"), true);
    // Warm up the grammar, as the elapsed time on a loaded CI machine is not deterministic.
    highlight.tokens("javascript", 'const warm = "start";');
    const text = 'const text = "hello"; // remark';
    const tokens = highlight.tokens("javascript", text)?.[0];
    assert.equal(tokens?.map((token) => token.text).join(""), text);
    const styles = ["const", '"hello"', "// remark"].map((s) => tokens?.find((token) => token.text.includes(s))?.style);
    assert.ok(styles.every(Boolean));
    assert.equal(new Set(styles).size, 3);
    assert.equal(highlight.tokens("javascript", "x".repeat(2001)), null);
    assert.equal(await highlight.load("clojure"), false);
  } finally {
    highlight.dispose();
  }
});

test("a timed-out TextMate scan falls back instead of painting a partial result", async (t) => {
  const highlight = new Highlighting();
  try {
    assert.equal(await highlight.load("javascript"), true);
    let now = 1000;
    t.mock.method(Date, "now", () => (now += 150));
    assert.equal(highlight.tokens("javascript", 'const text = "hello"; // remark'), null);
  } finally {
    highlight.dispose();
  }
});
