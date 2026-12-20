import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictIds, DISPLAY_PLUGINS, findConflicts, KEY_PLUGINS, shouldNotify } from "../../src/core/conflicts";
import { normalizeSettings } from "../../src/core/settings";

const ON = { appearance: true, editing: true };
const on = (...ids: string[]) => new Map(ids.map((id) => [id, id.toUpperCase()]));

test("冲突名单：显示类、按键类；别的插件和格式化类不算", () => {
  const c = findConflicts(on("dataview", "code-styler", "code-suite", "prettier", "simple-code-formatter", "gogoga-codeblock"), ON);
  assert.deepEqual(c.display.map((f) => f.name), ["CODE-STYLER", "CODE-SUITE"]);
  assert.deepEqual(c.keys.map((f) => f.id), ["code-suite"]);
  assert.deepEqual(conflictIds(c), ["code-styler", "code-suite"]);
  assert.deepEqual(conflictIds(findConflicts(on("dataview", "prettier"), ON)), []);
  assert.ok(KEY_PLUGINS.every((id) => DISPLAY_PLUGINS.includes(id)));
});

test("我们自己关掉的那一项不算冲突", () => {
  const p = on("code-styler", "code-suite");
  assert.deepEqual(conflictIds(findConflicts(p, { appearance: false, editing: true })), ["code-suite"]);
  assert.deepEqual(conflictIds(findConflicts(p, { appearance: false, editing: false })), []);
});

test("不再提示：记下的不弹，来了新的再弹", () => {
  const c = findConflicts(on("code-styler"), ON);
  assert.equal(shouldNotify(c, []), true);
  assert.equal(shouldNotify(c, ["code-styler"]), false);
  assert.equal(shouldNotify(findConflicts(on("code-styler", "code-block-pro"), ON), ["code-styler"]), true);
  assert.equal(shouldNotify(findConflicts(on(), ON), []), false);
});

test("设置：不再提示的名单读坏了不报错", () => {
  assert.deepEqual(normalizeSettings({ ignoredConflicts: ["a", 1, null] }).ignoredConflicts, ["a"]);
  assert.equal("ignoredConflicts" in normalizeSettings({ ignoredConflicts: "a" }), false);
});
