import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COMPAT_PARAMS, INFO_PARAMS, parseInfo } from "../../src/core/info";
import { highlightedRows } from "../../src/core/lines";

// skills/gogoga-codeblock/SKILL.md 是给 AI 看的写法说明，docs/format.md 和中文版是给人看的完整写法。
// 这里从参数解析器导出的常量里取参数名，逐个查三份文档的行内代码里有没有写到：
// 加了新参数却忘了写文档时这里会挂。挂了就去三份文档里补上。
// 另外把文档里的示例开头行交给解析器，读出来要和文档说的一样。

const DOCS = ["skills/gogoga-codeblock/SKILL.md", "docs/format.md", "docs/format.zh-CN.md"];

/** 文档里所有行内代码（`…`）按空白拆开的片段；代码块不算，那是示例 */
function codeTokens(doc: string): Set<string> {
  const prose = doc.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "");
  const out = new Set<string>();
  for (const m of prose.matchAll(/`+ ?([^`\n]+?) ?`+/g)) for (const part of m[1].split(/\s+/)) if (part) out.add(part);
  return out;
}

/** 参数写到了：`{…}` 是任意一段花括号；以 : 结尾的兼容写法看开头；其余是 `名字` 或 `名字=…` */
function mentions(tokens: Set<string>, p: string): boolean {
  const all = [...tokens];
  if (p === "{…}") return all.some((t) => /^\{[\d,-]+\}$/.test(t));
  if (p.endsWith(":")) return all.some((t) => t.startsWith(p));
  return all.some((t) => t === p || t.startsWith(`${p}=`));
}

test("取参数名的办法还管用（常量里是已知的那些）", () => {
  for (const p of ["title", "fold", "showLineNumbers", "startLineNumber"]) assert.ok((INFO_PARAMS as readonly string[]).includes(p), `INFO_PARAMS 里没有 ${p}`);
  for (const p of ["title:", "file:", "hl:", "ln:", "fold:"]) assert.ok((COMPAT_PARAMS as readonly string[]).includes(p), `COMPAT_PARAMS 里没有 ${p}`);
  // 去掉代码块后还取得到行内代码
  assert.ok(codeTokens("a `x=1 y` b\n```\n`z`\n```\n").has("y"));
  assert.ok(!codeTokens("```\n`z`\n```\n").has("z"));
});

for (const doc of DOCS) {
  test(`${doc} 写到了每个参数（标准写法和兼容写法）`, () => {
    const tokens = codeTokens(readFileSync(doc, "utf8"));
    const missing = [...INFO_PARAMS, ...COMPAT_PARAMS].filter((p) => !mentions(tokens, p));
    assert.deepEqual(missing, [], `这些参数 ${doc} 里没写（行内代码里要出现）：${missing.join(" ")}`);
    // fold=false、showLineNumbers=false 这两个取值意思不一样，单独查
    for (const v of ["fold=false", "showLineNumbers=false"]) assert.ok(tokens.has(v), `${doc} 里没写 ${v}`);
  });
}

test("文档里的示例开头行：解析结果和文档说的一样", () => {
  const ex = parseInfo('python title="app/models.py" showLineNumbers=120 {122}');
  assert.equal(ex.lang, "python");
  assert.equal(ex.title, "app/models.py");
  assert.equal(ex.lineNumbers, true);
  assert.equal(ex.startLine, 120);
  // {122} 从 120 数起是第三行（0 起是 2）
  assert.deepEqual(highlightedRows(ex.highlight, 3, ex.startLine), [2]);
  // 「showLineNumbers=10 时 {12} 高亮第三行」
  const ten = parseInfo("ts showLineNumbers=10 {12}");
  assert.deepEqual(highlightedRows(ten.highlight, 5, ten.startLine), [2]);
  assert.equal(parseInfo('yaml title="docker-compose.yml" fold').fold, "fold");
  assert.equal(parseInfo("yaml fold=true").fold, "fold");
  const long = parseInfo("text fold=false showLineNumbers=false");
  assert.equal(long.fold, "open");
  assert.equal(long.lineNumbers, false);
  assert.equal(parseInfo("ts startLineNumber=10").startLine, 10);
  assert.equal(parseInfo("ts showLineNumbers=true").lineNumbers, true);
  assert.equal(parseInfo(`ts title='say "hi"'`).title, 'say "hi"');
  assert.equal(parseInfo('ts title=""').title, null);
  // 写两次以后一个为准；认不出的留着
  const twice = parseInfo('ts title="a" title="b" collapse={2}');
  assert.equal(twice.title, "b");
  assert.deepEqual(twice.rest, ["collapse={2}"]);
  // 参数写在最前面
  assert.equal(parseInfo("fold").lang, "");
  assert.equal(parseInfo("fold").fold, "fold");
  assert.equal(parseInfo('title="notes"').title, "notes");
  assert.equal(parseInfo("{2}").highlight.length, 1);
  // 兼容写法
  assert.equal(parseInfo('ts title:"a b"').title, "a b");
  assert.equal(parseInfo("ts file:main.ts").title, "main.ts");
  assert.deepEqual(parseInfo("ts hl:1,3-5").highlight, parseInfo("ts {1,3-5}").highlight);
  assert.equal(parseInfo("ts ln:false").lineNumbers, false);
  assert.equal(parseInfo("ts ln:27").startLine, 27);
  const fl = parseInfo('sql fold:"Click to see the query"');
  assert.equal(fl.fold, "fold");
  assert.equal(fl.foldLabel, "Click to see the query");
});
