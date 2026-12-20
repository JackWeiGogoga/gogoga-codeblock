import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMON_LANGS, commentFor, indentFor, langDef, langItems, langName, LANGS, normalizeLang, searchLangs } from "../../src/core/lang";
import { formatterFor } from "../../src/core/format/languages";

test("别名：大小写不敏感，归到同一个语言", () => {
  for (const w of ["js", "javascript", "JS", "JavaScript", "mjs", "cjs"]) assert.equal(normalizeLang(w), "javascript", w);
  for (const w of ["ts", "typescript", "mts", "cts"]) assert.equal(normalizeLang(w), "typescript", w);
  for (const w of ["yml", "yaml"]) assert.equal(normalizeLang(w), "yaml", w);
  for (const w of ["sh", "bash", "zsh", "shell"]) assert.equal(normalizeLang(w), "bash", w);
  for (const w of ["py", "python"]) assert.equal(normalizeLang(w), "python", w);
  for (const w of ["md", "markdown"]) assert.equal(normalizeLang(w), "markdown", w);
  for (const w of ["htm", "html"]) assert.equal(normalizeLang(w), "html", w);
  for (const w of ["c++", "cpp"]) assert.equal(normalizeLang(w), "cpp", w);
  for (const w of ["cs", "csharp", "c#"]) assert.equal(normalizeLang(w), "csharp", w);
  for (const w of ["postgres", "postgresql", "psql"]) assert.equal(normalizeLang(w), "postgresql", w);
  for (const w of ["tsql", "mssql"]) assert.equal(normalizeLang(w), "tsql", w);
  for (const w of ["graphql", "gql"]) assert.equal(normalizeLang(w), "graphql", w);
  assert.equal(normalizeLang("jsx"), "jsx");
  assert.equal(normalizeLang("tsx"), "tsx");
});

test("不认识的语言：小写原样返回；空的是空", () => {
  assert.equal(normalizeLang("Brainfuck"), "brainfuck");
  assert.equal(normalizeLang(""), "");
  assert.equal(langDef("brainfuck"), null);
  assert.equal(langDef(""), null);
});

test("显示名", () => {
  assert.equal(langName("ts"), "TypeScript");
  assert.equal(langName("JS"), "JavaScript");
  assert.equal(langName("yml"), "YAML");
  assert.equal(langName("c#"), "C#");
  assert.equal(langName("dataviewjs"), "DataviewJS");
  assert.equal(langName("Brainfuck"), "Brainfuck", "不认识的显示原文");
  assert.equal(langName(""), "");
});

test("语言表自洽：id 和别名不重复、都是小写、都有显示名", () => {
  const seen = new Map<string, string>();
  for (const d of LANGS) {
    assert.ok(d.name.trim(), d.id);
    for (const w of [d.id, ...d.aliases]) {
      assert.equal(w, w.toLowerCase(), w);
      assert.ok(!/\s/.test(w), w);
      assert.ok(!seen.has(w), `${w} 同时属于 ${seen.get(w)} 和 ${d.id}`);
      seen.set(w, d.id);
    }
  }
});

test("常用语言列表：约 30 种、都在语言表里、不重复", () => {
  assert.ok(COMMON_LANGS.length >= 25 && COMMON_LANGS.length <= 35, String(COMMON_LANGS.length));
  assert.equal(new Set(COMMON_LANGS).size, COMMON_LANGS.length);
  for (const id of COMMON_LANGS) assert.ok(LANGS.some((d) => d.id === id), id);
});

test("行注释符号表（规划 F5 的表）", () => {
  const line = (s: string) => ({ line: s });
  const groups: [string, string[]][] = [
    ["//", ["js", "ts", "jsx", "tsx", "java", "c", "cpp", "csharp", "go", "rust", "swift", "kotlin", "scala", "dart", "php", "jsonc", "scss", "less", "dataviewjs"]],
    ["#", ["python", "sh", "bash", "zsh", "yaml", "toml", "ruby", "perl", "r", "powershell", "dockerfile", "makefile"]],
    ["--", ["sql", "mysql", "postgresql", "lua", "haskell"]],
    ["%", ["latex", "tex", "matlab", "erlang"]],
    [";", ["lisp", "clojure", "ini", "asm"]],
    ["%%", ["mermaid"]],
    ['"', ["vim"]],
  ];
  for (const [mark, langs] of groups) for (const l of langs) assert.deepEqual(commentFor(l), line(mark), l);
});

test("只有块注释的语言", () => {
  for (const l of ["html", "xml", "markdown", "md", "vue", "svg"]) assert.deepEqual(commentFor(l), { block: ["<!--", "-->"] }, l);
  assert.deepEqual(commentFor("css"), { block: ["/*", "*/"] });
});

test("不知道注释写法的返回 null", () => {
  assert.equal(commentFor("json"), null);
  assert.equal(commentFor("brainfuck"), null);
  assert.equal(commentFor(""), null);
});

test("缩进惯例：Python 4、Go / Makefile tab、YAML 2，其他跟 Obsidian", () => {
  assert.equal(indentFor("py"), 4);
  assert.equal(indentFor("go"), "tab");
  assert.equal(indentFor("makefile"), "tab");
  assert.equal(indentFor("yml"), 2);
  assert.equal(indentFor("js"), null);
  assert.equal(indentFor("brainfuck"), null);
});

test("格式化器映射（规划 F6 的表）", () => {
  const p = (parser: string) => ({ kind: "prettier", parser });
  const cases: [string, unknown][] = [
    ["js", p("babel")], ["javascript", p("babel")], ["jsx", p("babel")], ["mjs", p("babel")], ["cjs", p("babel")], ["dataviewjs", p("babel")],
    ["ts", p("babel-ts")], ["tsx", p("babel-ts")], ["mts", p("babel-ts")], ["cts", p("babel-ts")],
    ["json", p("json")], ["jsonc", p("jsonc")], ["json5", p("json5")],
    ["css", p("css")], ["scss", p("scss")], ["less", p("less")],
    ["html", p("html")], ["htm", p("html")], ["vue", p("vue")],
    ["yaml", p("yaml")], ["yml", p("yaml")], ["md", p("markdown")], ["markdown", p("markdown")],
    ["c", { kind: "clang", filename: "block.c" }], ["c++", { kind: "clang", filename: "block.cpp" }], ["hpp", { kind: "clang", filename: "block.cpp" }],
    ["rust", { kind: "rustfmt" }], ["bash", { kind: "shfmt" }],
    ["cs", { kind: "clang", filename: "block.cs" }], ["objc", { kind: "clang", filename: "block.m" }],
    ["java", p("java")], ["php", p("php")], ["xml", p("xml")], ["plist", p("xml")], ["graphql", p("graphql")], ["gql", p("graphql")],
    ["sql", { kind: "sql", dialect: "sql" }], ["mysql", { kind: "sql", dialect: "mysql" }],
    ["postgres", { kind: "sql", dialect: "postgresql" }], ["psql", { kind: "sql", dialect: "postgresql" }],
    ["sqlite", { kind: "sql", dialect: "sqlite" }], ["plsql", { kind: "sql", dialect: "plsql" }],
    ["tsql", { kind: "sql", dialect: "tsql" }], ["mssql", { kind: "sql", dialect: "tsql" }],
    ["mariadb", { kind: "sql", dialect: "mariadb" }], ["bigquery", { kind: "sql", dialect: "bigquery" }], ["snowflake", { kind: "sql", dialect: "snowflake" }],
  ];
  for (const [l, want] of cases) assert.deepEqual(formatterFor(l), want, l);
  for (const l of ["fish", "zsh", "console", "brainfuck", ""]) assert.equal(formatterFor(l), null, l);
});

test("语言列表：常用的在前、没有重复；Prism 里我们认得的不再列一遍", () => {
  const items = langItems([["js", "javascript"], ["zig"], ["abap", "ABAP9"], []]);
  assert.deepEqual(items.slice(0, COMMON_LANGS.length).map((i) => i.word), [...COMMON_LANGS]);
  assert.equal(new Set(items.map((i) => i.word)).size, items.length);
  assert.ok(items.some((i) => i.word === "abap"));
  assert.equal(items.filter((i) => [i.word, ...i.aliases].includes("js")).length, 1);
});

test("语言列表：搜索完全一样的在前，别名也算", () => {
  const items = langItems([]);
  assert.equal(searchLangs(items, "").length, items.length);
  assert.equal(searchLangs(items, " C ")[0].word, "c");
  assert.equal(searchLangs(items, "py")[0].name, "Python");
  assert.equal(searchLangs(items, "JavaScript")[0].name, "JavaScript");
  assert.deepEqual(searchLangs(items, "没有这个"), []);
});
