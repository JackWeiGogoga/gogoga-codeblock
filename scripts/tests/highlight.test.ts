import assert from "node:assert/strict";
import { test } from "node:test";
import { Highlighting, verifyTheme } from "../../src/core/highlight";

import { builtins, cleanJsonc, MAX_THEME_SIZE, parseTheme } from "../../src/core/themes";
import { deleteTheme, normalizeSettings } from "../../src/core/settings";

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

test("JSONC keeps quoted comments and escaped quotes, removes only trailing commas", () => {
  const url = 'http://site/a/*b*/",}\\';
  const input = '{// comment\r\n "url":' + JSON.stringify(url) + ', "a":[1,/*x*/2, //x\n],}';
  assert.deepEqual(JSON.parse(cleanJsonc(input)), { url, a: [1,2] });
  assert.throws(() => cleanJsonc("{}/*"));
});

test("reject malformed, oversized, inherited and unsafe themes", () => {
  const parse = (s: string) => parseTheme(s, "test.json");
  assert.throws(() => parse("{"));
  assert.throws(() => parse(" ".repeat(MAX_THEME_SIZE+1)), /themeSize/);
  assert.throws(() => parse('{"include":"./base","tokenColors":[]}'), /themeInclude/);
  for (const rules of [null, [], [{}], [{ settings:{} }], [{ scope:42, settings:{ foreground:"#fff" } }]]) {
    assert.throws(() => parse(JSON.stringify({ tokenColors: rules })), /themeInvalid/);
  }
  for (const bad of ["red", "#123;display:none", "#12", "url(x)"]) {
    assert.throws(() => parse(JSON.stringify({ settings: [{ settings: { foreground: bad } }] })), /themeColor/);
    assert.throws(() => parse(JSON.stringify({ colors: { "editor.background": bad }, tokenColors:[{}] })), /themeColor/);
  }
});

test("imports, sync round trip, theme defaults and deletion from both modes", async () => {
  const rules = [{ scope:"keyword", settings:{ foreground:"#ff0000" } }];
  const theme = parseTheme(JSON.stringify({ colors: { "editor.background":"#123456", "editor.foreground":"#abcdef" }, tokenColors: rules }), "demo.jsonc");
  assert.equal(theme.type,"dark");
  assert.equal(parseTheme(JSON.stringify({ settings: [{ settings: { background:"#fff" } }] }),"a").type,"light");
  await verifyTheme(theme);
  const settings = normalizeSettings(JSON.parse(JSON.stringify({ shikiLightTheme:theme.id, shikiDarkTheme:theme.id, customThemes:[theme] })));
  const h = new Highlighting(settings);
  try {
    assert.ok(await h.load("javascript"));
    assert.deepEqual(h.loadedThemes(),[theme.id]);
    assert.equal(h.props["--ggc-bg-light"],"#123456");
    assert.equal(h.props["--ggc-fg-dark"],"#abcdef");
    h.tokens("javascript", 'const warm = "start";');
    assert.match(h.tokens("javascript","foo")![0][0].style,/#abcdef/i);
    deleteTheme(settings,theme.id);
    assert.equal(h.matches(settings),false);
    assert.equal(settings.shikiLightTheme,"light-plus");
    assert.equal(settings.shikiDarkTheme,"dark-plus");
    assert.deepEqual(settings.customThemes,[]);
  } finally { h.dispose(); }
});

test("all 15 builtins load only as selected, including opposite brightness", async () => {
  assert.equal(builtins.length,15);
  assert.equal(builtins.filter(t => t.type === "light").length,6);
  for (const { id } of builtins) {
    const h = new Highlighting(normalizeSettings({ shikiLightTheme:id }));
    try {
      assert.deepEqual(h.loadedThemes(),[]);
      assert.ok(await h.load("javascript"),id);
      assert.deepEqual(new Set(h.loadedThemes()),new Set([id,"dark-plus"]));
      assert.match(h.props["--ggc-bg-light"],/^#/);
      assert.match(h.props["--ggc-fg-light"],/^#/);
      h.tokens("javascript", "let warm = 1;");
      assert.ok(h.tokens("javascript","let x = 2"),id);
    } finally { h.dispose(); }
  }
});
