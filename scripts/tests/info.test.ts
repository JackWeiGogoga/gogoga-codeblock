import { test } from "node:test";
import assert from "node:assert/strict";
import { findFences } from "../../src/core/fence";
import { applyEdits, COMPAT_PARAMS, editLang, editTitle, INFO_PARAMS, type InfoEdit, parseInfo, setLang, setTitle as setTitleRaw, type TextEdit, titleParam, tokenizeInfo } from "../../src/core/info";

/** 一定写得进去的 */
const setTitle = (info: string, title: string | null): TextEdit[] => {
  const e = setTitleRaw(info, title);
  assert.ok(typeof e !== "string", String(e));
  return e;
};
const r = (from: number, to = from) => ({ from, to });

/** 改完以后：除了 [from,to) 这段，前后逐字不变 */
function onlyChanged(before: string, after: string, oldPart: string, newPart: string) {
  const i = before.indexOf(oldPart);
  assert.ok(i >= 0, `${oldPart} 不在 ${before}`);
  assert.equal(after, before.slice(0, i) + newPart + before.slice(i + oldPart.length));
}

test("标准写法：语言、标题、行高亮、fold", () => {
  const i = parseInfo('ts title="接口请求封装" {1,3-5} fold');
  assert.equal(i.lang, "ts");
  assert.equal(i.title, "接口请求封装");
  assert.deepEqual(i.highlight, [r(1), r(3, 5)]);
  assert.equal(i.fold, "fold");
  assert.equal(i.lineNumbers, null);
  assert.equal(i.startLine, 1);
  assert.deepEqual(i.rest, []);
});

test("空的、只有语言的", () => {
  assert.deepEqual(parseInfo(""), {
    lang: "", title: null, highlight: [], insert: [], delete: [], diff: null, words: [],
    fold: null, foldLabel: null, lineNumbers: null, startLine: 1, rest: [],
  });
  assert.equal(parseInfo("python").lang, "python");
  assert.equal(parseInfo("  python  ").lang, "python");
  assert.equal(parseInfo("Python").lang, "Python", "语言保留原文，归一化交给 lang.ts");
});

test("标题：单引号、空格、中文、标题里有另一种引号", () => {
  assert.equal(parseInfo("js title='a b'").title, "a b");
  assert.equal(parseInfo('js title="他说\'好\'"').title, "他说'好'");
  assert.equal(parseInfo("js title='say \"hi\"'").title, 'say "hi"');
  assert.equal(parseInfo("js title=main.ts").title, "main.ts");
  assert.equal(parseInfo('js title=""').title, null);
  assert.equal(parseInfo('js title="  "').title, null);
});

test("标题：引号没关上就当不认识的参数，原样保留", () => {
  const i = parseInfo('js title="abc def');
  assert.equal(i.title, null);
  assert.deepEqual(i.rest, ['title="abc', "def"]);
});

test("fold / fold=false / fold=true", () => {
  assert.equal(parseInfo("js fold").fold, "fold");
  assert.equal(parseInfo("js fold=false").fold, "open");
  assert.equal(parseInfo("js fold=true").fold, "fold");
  assert.equal(parseInfo("js").fold, null);
  assert.equal(parseInfo("js fold=maybe").fold, null);
  assert.deepEqual(parseInfo("js fold=maybe").rest, ["fold=maybe"]);
});

test("showLineNumbers 三种写法、startLineNumber", () => {
  assert.equal(parseInfo("js showLineNumbers").lineNumbers, true);
  assert.equal(parseInfo("js showLineNumbers=false").lineNumbers, false);
  assert.equal(parseInfo("js showLineNumbers=true").lineNumbers, true);
  const n = parseInfo("js showLineNumbers=10");
  assert.equal(n.lineNumbers, true);
  assert.equal(n.startLine, 10);
  const s = parseInfo("js startLineNumber=7");
  assert.equal(s.lineNumbers, true);
  assert.equal(s.startLine, 7);
  assert.equal(parseInfo("js showLineNumbers=0").startLine, 0);
  assert.deepEqual(parseInfo("js showLineNumbers=-3").rest, ["showLineNumbers=-3"]);
});

test("兼容写法：title: file: hl: ln: fold:", () => {
  assert.equal(parseInfo("js title:main.ts").title, "main.ts");
  assert.equal(parseInfo('js title:"a b"').title, "a b");
  assert.equal(parseInfo("js title:'a b'").title, "a b");
  assert.equal(parseInfo("js file:app.js").title, "app.js");
  assert.deepEqual(parseInfo("js hl:1,3-5").highlight, [r(1), r(3, 5)]);
  assert.deepEqual(parseInfo("js hl:2,foo,/re/,4").highlight, [r(2), r(4)], "词和正则第一期忽略");
  assert.equal(parseInfo("js ln:true").lineNumbers, true);
  assert.equal(parseInfo("js ln:false").lineNumbers, false);
  const ln = parseInfo("js ln:27");
  assert.equal(ln.lineNumbers, true);
  assert.equal(ln.startLine, 27);
  const f = parseInfo('js fold:"点开看配置"');
  assert.equal(f.fold, "fold");
  assert.equal(f.foldLabel, "点开看配置");
  assert.equal(parseInfo("js fold:").fold, "fold");
});

test("参数顺序随意；同一个参数写两次以最后一个为准", () => {
  const a = parseInfo('ts fold {2} title="x"');
  assert.equal(a.title, "x");
  assert.deepEqual(a.highlight, [r(2)]);
  assert.equal(a.fold, "fold");
  assert.equal(parseInfo('js title="a" title="b"').title, "b");
  assert.equal(parseInfo('js title:a title="b" file:c').title, "c");
  assert.deepEqual(parseInfo("js {1} hl:3").highlight, [r(3)]);
  assert.equal(parseInfo("js fold fold=false").fold, "open");
  assert.equal(parseInfo("js fold=false fold").fold, "fold");
  assert.equal(parseInfo("js showLineNumbers=false ln:true").lineNumbers, true);
  const l = parseInfo("js showLineNumbers=5 showLineNumbers");
  assert.equal(l.lineNumbers, true);
  assert.equal(l.startLine, 1, "后写的不带起始号，起始号回到 1");
});

test("认不出的参数原样保留（EC 的 collapse=）", () => {
  const i = parseInfo('js ins={2} title="x" collapse={1-5} /word/ data-x');
  assert.deepEqual(i.rest, ["collapse={1-5}", "data-x"]);
  assert.equal(i.title, "x");
  assert.deepEqual(i.highlight, []);
});

test("花括号里可以有空格；没关上的不算", () => {
  assert.deepEqual(parseInfo("js { 1, 3-5 } fold").highlight, [r(1), r(3, 5)]);
  assert.equal(parseInfo("js { 1, 3-5 } fold").fold, "fold");
  assert.deepEqual(parseInfo("js {1,3").rest, ["{1,3"]);
});

test("第一个词是参数时没有语言", () => {
  assert.equal(parseInfo('title="x"').lang, "");
  assert.equal(parseInfo('title="x"').title, "x");
  assert.equal(parseInfo("{1,2}").lang, "");
  assert.deepEqual(parseInfo("{1,2}").highlight, [r(1, 2)]);
  // 明确不兼容：js{1,4}、python:main.py 整个当语言词
  assert.equal(parseInfo("js{1,4}").lang, "js{1,4}");
  assert.deepEqual(parseInfo("js{1,4}").highlight, []);
  assert.equal(parseInfo("python:main.py").lang, "python:main.py");
  assert.equal(parseInfo("python:main.py").title, null);
});

test("分词：位置精确，拼回去逐字一致", () => {
  const s = '  ts  title="a b"\t{1, 3}  fold  x=1 ';
  const toks = tokenizeInfo(s);
  assert.deepEqual(toks.map((t) => t.kind), ["lang", "title", "highlight", "fold", "unknown"]);
  for (const t of toks) assert.equal(s.slice(t.from, t.to), t.raw);
  assert.equal(toks[1].raw, 'title="a b"');
  assert.equal(toks[2].raw, "{1, 3}");
  assert.equal(tokenizeInfo('js title:"x"')[1].compat, true);
  assert.equal(tokenizeInfo('js title="x"')[1].compat, false);
});

test("参数名常量：标准和兼容各一份（文档测试用）", () => {
  assert.deepEqual([...INFO_PARAMS], ["title", "{…}", "ins", "del", "diff", "/word/", "fold", "showLineNumbers", "startLineNumber"]);
  assert.deepEqual([...COMPAT_PARAMS], ["title:", "file:", "hl:", "ln:", "fold:"]);
});

test("标题写成参数：双引号；有双引号改单引号；两种都有、有反引号的写不了", () => {
  assert.deepEqual(titleParam("接口 封装"), { param: 'title="接口 封装"' });
  assert.deepEqual(titleParam('say "hi"'), { param: `title='say "hi"'` });
  assert.equal(titleParam(`it's "x"`), "quotes");
  assert.equal(titleParam("a`b"), "backtick");
});

test("改语言：只改语言那个词", () => {
  const s = 'ts title="x"  {1,3}  fold';
  const out = applyEdits(s, setLang(s, "typescript")!);
  onlyChanged(s, out, "ts", "typescript");
  assert.equal(applyEdits("js", setLang("js", "python")!), "python");
});

test("改语言：没有语言时插到最前面", () => {
  assert.equal(applyEdits("", setLang("", "js")!), "js");
  assert.equal(applyEdits('title="x"', setLang('title="x"', "js")!), 'js title="x"');
  assert.equal(applyEdits("{1}", setLang("{1}", "js")!), "js {1}");
});

test("改语言：同一个词不改；非法语言拒绝", () => {
  assert.deepEqual(setLang("js fold", "js"), []);
  assert.equal(setLang("js", "a b"), null);
  assert.equal(setLang("js", "a`b"), null);
  assert.equal(setLang("js", "{x}"), null);
  assert.equal(setLang("js", "x=1"), null);
  // 去掉语言：有别的参数时不能去（第一个参数会被当成语言）
  assert.equal(setLang("js fold", ""), null);
  assert.equal(applyEdits("js", setLang("js", "")!), "");
});

test("改标题：已有标准写法只换那一段", () => {
  const s = 'ts   title="old"   {1,3-5} fold ins={2}';
  onlyChanged(s, applyEdits(s, setTitle(s, "新标题")!), 'title="old"', 'title="新标题"');
});

test("改标题：兼容写法改成标准写法，其他不动", () => {
  const s = "ts hl:1 title:old ln:true";
  onlyChanged(s, applyEdits(s, setTitle(s, "new")!), "title:old", 'title="new"');
  const f = "ts file:a.ts";
  onlyChanged(f, applyEdits(f, setTitle(f, "b.ts")!), "file:a.ts", 'title="b.ts"');
});

test("改标题：没有标题时加在语言后面", () => {
  assert.equal(applyEdits("ts", setTitle("ts", "x")!), 'ts title="x"');
  assert.equal(applyEdits("ts {1} fold", setTitle("ts {1} fold", "x")!), 'ts title="x" {1} fold');
  assert.equal(applyEdits("", setTitle("", "x")!), 'title="x"');
  assert.equal(applyEdits("{1}", setTitle("{1}", "x")!), 'title="x" {1}');
});

test("改标题：清空 = 删掉参数和它前面的一个空白", () => {
  assert.equal(applyEdits('ts title="x" {1}', setTitle('ts title="x" {1}', "")!), "ts {1}");
  assert.equal(applyEdits('ts title="x"', setTitle('ts title="x"', null)!), "ts");
  assert.equal(applyEdits('title="x" {1}', setTitle('title="x" {1}', null)!), "{1}");
  assert.deepEqual(setTitle("ts {1}", null), []);
});

test("改标题：写了多次时改最后那个生效的；删除时全删", () => {
  const s = 'ts title="a" fold title:b';
  assert.equal(applyEdits(s, setTitle(s, "c")!), 'ts title="a" fold title="c"');
  assert.equal(parseInfo(applyEdits(s, setTitle(s, "c")!)).title, "c");
  assert.equal(applyEdits(s, setTitle(s, null)!), "ts fold");
});

test("改标题：标题带反引号拒绝；标题不变不改；换行变空格", () => {
  assert.equal(setTitleRaw("ts", "a`b"), "backtick");
  assert.equal(applyEdits("ts", setTitle("ts", " a\nb ")), 'ts title="a b"');
  assert.deepEqual(setTitle('ts title="x"', "x"), []);
  assert.deepEqual(setTitle('ts title="x"', " x "), []);
});

test("写回后再解析：标题能原样读回（各种引号、反斜杠、大括号）；写不了的不改", () => {
  for (const t of ["a", "a b", '"q"', "'q'", "中文 标题", "x=1 {2}", "{1,3}", "fold", "C:\\a\\", "\\", "a\\\"b", 'title="x"', "}{", "a=b:c", "“中文引号”"]) {
    for (const info of ["js fold", "js title:old fold", "", "{1} fold", "title='x' {2}", "fold", "js unknown x=1"]) {
      const edits = editTitle(t)(info);
      assert.ok(typeof edits !== "string", `${info} ← ${t}`);
      const out = applyEdits(info, edits);
      assert.deepEqual(parseInfo(out), { ...parseInfo(info), title: t }, out);
    }
  }
  assert.equal(editTitle(`'a' "b"`)("js"), "quotes");
  assert.equal(editTitle("a`b")("js"), "backtick");
});

const apply = (edit: InfoEdit, info: string) => {
  const e = edit(info);
  return typeof e === "string" ? e : applyEdits(info, e);
};

test("没写语言但有参数：加语言后参数的意思不变", () => {
  const cases = ["{1,3}", 'title="a b" {1}', "title:x hl:1", "fold", "fold {2}", "showLineNumbers fold", "hl:1,2", "ln:5", "file:a.ts", 'fold:"说明" x', "foo=1 fold", "startLineNumber=3"];
  for (const info of cases) {
    assert.equal(parseInfo(info).lang, "", info);
    const out = apply(editLang("python"), info);
    assert.equal(out, `python ${info}`);
    assert.deepEqual(parseInfo(out), { ...parseInfo(info), lang: "python" }, info);
  }
  assert.equal(apply(editLang("js"), ""), "js");
  assert.equal(apply(editLang("fold"), "js"), "params");
});

test("删标题：后面的词会变成语言的不改", () => {
  assert.equal(apply(editTitle(""), "title=x foo"), "params");
  assert.equal(apply(editTitle(""), "title=x fold"), "fold");
  assert.equal(apply(editTitle(""), "js title=x foo"), "js foo");
});

test("随机的 info：改语言、改标题以后别的参数、空白逐字不变", () => {
  const words = ["js", "ts", "{1,3}", "{ 2 }", "fold", "fold=false", "title=x", 'title="a b"', "title:y", "file:z", "hl:1", "ln:false", "x=1", "foo", 'a="b', "showLineNumbers=3"];
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let n = 0; n < 4000; n++) {
    const info = Array.from({ length: rnd(5) }, () => words[rnd(words.length)]).join(["  ", " ", "\t"][rnd(3)]);
    const before = parseInfo(info);
    const a = apply(editLang("go"), info);
    if (a !== "params") {
      assert.deepEqual(parseInfo(a), { ...before, lang: "go" }, info);
      assert.equal(a.slice(2).trimStart(), before.lang ? info.slice(before.lang.length).trimStart() : info, info);
    }
    const b = apply(editTitle("新 题"), info);
    if (b !== "params") assert.deepEqual(parseInfo(b), { ...before, title: "新 题" }, info);
    const c = apply(editTitle(""), info);
    if (c !== "params") assert.deepEqual(parseInfo(c), { ...before, title: null }, info);
  }
});

test("applyEdits：多段从后往前改", () => {
  assert.equal(applyEdits("abcdef", [{ from: 0, to: 1, insert: "X" }, { from: 4, to: 6, insert: "" }]), "Xbcd");
});

test("和 fence.ts 配合：按 infoFrom 在开头那行原地改，行里其他字逐字不变", () => {
  const lines = ['> - ```ts  title:旧 {2}  ', ">   x", ">   ```"];
  const [b] = findFences(lines);
  const line = lines[b.open];
  const shift = (edits: { from: number; to: number; insert: string }[]) => edits.map((e) => ({ ...e, from: e.from + b.infoFrom, to: e.to + b.infoFrom }));
  assert.equal(applyEdits(line, shift(setTitle(b.info, "新")!)), '> - ```ts  title="新" {2}  ');
  assert.equal(applyEdits(line, shift(setLang(b.info, "js")!)), "> - ```js  title:旧 {2}  ");
  const [e] = findFences(["~~~", "~~~"]);
  assert.equal(applyEdits("~~~", setLang(e.info, "py")!.map((x) => ({ ...x, from: x.from + e.infoFrom, to: x.to + e.infoFrom }))), "~~~py");
});
