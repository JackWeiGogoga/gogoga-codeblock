import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";

test("main.js 体积：目标 2.2 MB 以内，硬上限 3 MB（规划 4.5）", (t) => {
  if (!existsSync("dist/main.js")) return t.skip("还没构建");
  const mb = statSync("dist/main.js").size / 1e6;
  assert.ok(mb <= 3, `超过硬上限：${mb.toFixed(2)} MB`);
  assert.ok(mb <= 2.2, `超过目标：${mb.toFixed(2)} MB`);
});
