import { test } from "node:test";
import assert from "node:assert/strict";
import { DICTS, setLanguage, t } from "../../src/editor/i18n";
import { DEFAULT_SETTINGS, MAX_FOLD_LINES, normalizeFoldLines, normalizeSettings } from "../../src/core/settings";

test("界面文字：中英文 key 一一对应、都不是空的", () => {
  assert.deepEqual(Object.keys(DICTS.zh).sort(), Object.keys(DICTS.en).sort());
  for (const d of [DICTS.en, DICTS.zh]) for (const [k, v] of Object.entries(d)) assert.ok(v.trim(), k);
});

test("设置：没存过 / 存坏了都回到默认值", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings("x"), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({ whatsNew: "no", lastSeenVersion: 3 }), DEFAULT_SETTINGS);
});

test("设置：存过的值保留，不认识的字段丢掉", () => {
  assert.deepEqual(normalizeSettings({ whatsNew: false, lastSeenVersion: "0.1.0", junk: 1 }), { appearance: true, lineNumbers: true, shiki: false, foldLines: 30, editing: true, whatsNew: false, lastSeenVersion: "0.1.0" });
  assert.deepEqual(normalizeSettings({ appearance: false, lineNumbers: false }), { appearance: false, lineNumbers: false, shiki: false, foldLines: 30, editing: true, whatsNew: true });
});

test("设置：外观和行号默认开（规划拍板问题 2、F1）", () => {
  assert.equal(DEFAULT_SETTINGS.appearance, true);
  assert.equal(DEFAULT_SETTINGS.lineNumbers, true);
  assert.deepEqual(normalizeSettings({ appearance: "no" }).appearance, true);
});

test("界面文字：跟着界面语言切换，zh-TW 也算中文", () => {
  setLanguage("zh-TW");
  assert.equal(t("settingsGeneral"), "通用");
  setLanguage("fr");
  assert.equal(t("settingsGeneral"), "General");
  setLanguage(null);
  assert.equal(t("settingsGeneral"), "General");
});

test("设置：长代码自动收起默认 30 行，填 0 不收起，坏值回到默认（规划拍板问题 3、F2）", () => {
  assert.equal(DEFAULT_SETTINGS.foldLines, 30);
  assert.equal(normalizeSettings({ foldLines: 0 }).foldLines, 0);
  assert.equal(normalizeSettings({ foldLines: 12 }).foldLines, 12);
  assert.equal(normalizeFoldLines(12.7), 12);
  assert.equal(normalizeFoldLines(1e9), MAX_FOLD_LINES);
  for (const bad of [-1, "20", null, undefined, NaN, Infinity]) assert.equal(normalizeFoldLines(bad), 30, String(bad));
});
