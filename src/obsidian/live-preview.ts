/**
 * 实时预览（CM6 扩展）：标题栏、折叠和长代码收起、行号、行高亮。只在 Obsidian 原生渲染上加装饰，不替换任何代码块。
 * - modelField：整篇的代码块显示模型（core/blocks），文档变了、设置变了、切换源码 / 实时预览时重算；
 * - headerField：开头那行（光标不在这行时）的围栏文字换成标题栏，行加 ggc-begin（藏掉原生的语言 / 复制按钮）；
 * - lineDecos（ViewPlugin，只算视口里的）：内容行加 ggc-line / ggc-hl，行号是放在容器前缀后面的小挂件；
 * - foldField：每块的展开 / 收起（键是开头那行的行首位置，随编辑挪），只是显示状态：不进撤销历史、不写文件；
 *   foldDecoField 按状态藏起收起的行，结尾围栏未选中时隐去字符或换成「展开全部 / 收起」；
 *   光标落进藏起来的行（按行跳转、搜索结果、反链）就展开那一块。
 * 别的插件的代码块（mermaid、dataview…）、引用 / callout 里的代码块一律不加装饰。源码模式不加装饰。
 */
import { editorLivePreviewField } from "obsidian";
import { type EditorState, type Extension, Prec, type Range, RangeSetBuilder, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { type BlockView, copyText, describeBlocks, diffClass, isOtherLang } from "../core/blocks";
import { canHighlight, type ColorToken, highlightLanguage, type Highlighting, MAX_HIGHLIGHT_LENGTH } from "../core/highlight";
import { parseInfo } from "../core/info";
import { canRewrite } from "../core/fence";
import { langName } from "../core/lang";
import type { CodeBlockSettings } from "../core/settings";
import { MAX_SUGGEST_LENGTH, suggestLanguage } from "../core/suggest-lang";
import { isBlankFor, matchPrefix, stripPrefix } from "../core/prefix";
import { renderFoldBar, renderHeader, renderLineNo } from "../editor/header";
import type { HeaderEdits } from "./header-edit";
import { anchorsOf } from "../editor/anchor";
import type { TitleInput } from "../editor/title-input";
import { barTarget, defaultFold, type FoldState, foldPlan, toggleFold } from "../core/fold";
import { t } from "../editor/i18n";
import { wordRanges } from "../core/words";

export interface LiveHost {
  settings(): CodeBlockSettings;
  highlighting: Highlighting;
  /** 别的插件登记的代码块语言 */
  registered(): string[];
  touch: boolean;
  icon(el: HTMLElement, name: string): void;
  writeClipboard(text: string): Promise<boolean>;
  canFormat(lang: string): boolean;
  /** 格式化编辑器里第 line 行所在的代码块；返回出错的是第几行内容 */
  formatEditor(view: EditorView, line: number): Promise<number | null>;
  /** 标题栏里改语言、改标题 */
  edits: HeaderEdits;
}

/** 设置或登记表变了：重算 */
export const refreshEffect = StateEffect.define<null>();
/** 设一块的展开 / 收起：pos = 开头那行的行首 */
const foldEffect = StateEffect.define<{ pos: number; state: FoldState }>({ map: (v, ch) => ({ pos: ch.mapPos(v.pos, -1), state: v.state }) });
/** 鼠标移到哪个代码块上（开头那行的行号，0 起；-1 = 没有） */
const hoverEffect = StateEffect.define<number>();
const endFence = Decoration.mark({ class: "ggc-end-fence" });
const wordMark = Decoration.mark({ class: "ggc-word" });
const colorsReady = StateEffect.define<null>();
const formatterChanged = StateEffect.define<null>();

interface Model {
  on: boolean;
  views: BlockView[];
  /** 自动收起行数（设置） */
  limit: number;
}

function docLines(state: EditorState): string[] {
  return Array.from(state.doc.iterLines());
}

/** 列表里的缩进画出来有多宽（CSS 长度）：tab 跳到 --list-indent 的整数倍，把它前面的几个空格也算进去 */
function prefixWidth(prefix: string): string {
  const tabs = prefix.split("\t").length - 1;
  return `calc(${tabs} * var(--list-indent) + ${prefix.length - prefix.lastIndexOf("\t") - 1} * 1ch)`;
}

class HeaderWidget extends WidgetType {
  constructor(
    readonly host: LiveHost,
    readonly blockAt: (state: EditorState, open: number) => BlockView | undefined,
    readonly langName: string,
    readonly title: string | null,
    readonly indent: string,
    readonly folded: boolean,
    readonly foldHint: string | null,
    readonly toggle: (view: EditorView, line: number) => void,
    readonly formattable: boolean,
    readonly suggestion: string | null,
    /** 正在写标题 */
    readonly input: TitleInput | null,
  ) {
    super();
  }
  eq(o: HeaderWidget): boolean {
    return o.langName === this.langName && o.title === this.title && o.indent === this.indent && o.folded === this.folded && o.foldHint === this.foldHint && o.formattable === this.formattable && o.suggestion === this.suggestion && o.input === this.input;
  }
  toDOM(view: EditorView): HTMLElement {
    const lineOf = (): number => {
      // 标题栏重画过，这个 DOM 已经不在页面上：posAtDOM 不一定报错，会给出乱的位置
      if (!el.isConnected) return -1;
      try {
        return view.state.doc.lineAt(view.posAtDOM(el)).number - 1;
      } catch {
        return -1;
      }
    };
    const { edits } = this.host;
    /** 开着的标题先存好，再看现在是第几行；存的就是这一块时标题栏换了新的 DOM，用先前的行号（改标题不增减行） */
    const flushed = async () => {
      const before = lineOf();
      await edits.flush();
      const now = lineOf();
      return now < 0 ? before : now;
    };
    const pickLang = () => {
      void flushed().then((line) => edits.lang(edits.inEditor(view, line)));
    };
    const editTitle = () => {
      // 写完焦点还给编辑器，光标还在原来的地方
      edits.title(() => edits.inEditor(view, lineOf()), (input, target) => target.hold?.(input), () => undefined, () => view.focus());
    };
    const el = renderHeader(view.dom.ownerDocument, { langName: this.langName, title: this.title, indent: this.indent, formattable: this.formattable, foldable: true, folded: this.folded, foldHint: this.foldHint }, {
      icon: (el, name) => this.host.icon(el, name),
      touch: this.host.touch,
      hover: false,
      input: this.input,
      pickLang,
      suggestion: this.suggestion ? {
        label: t("applySuggestedLanguage", { lang: langName(this.suggestion) }),
        accept: () => {
          const line = lineOf();
          if (line < 0 || !this.suggestion || isOtherLang(this.suggestion, this.host.registered())) return;
          const block = this.blockAt(view.state, line);
          if (block && languageSuggestion(view.state, block) === this.suggestion) void edits.acceptLanguage(edits.inEditor(view, line), this.suggestion);
        },
      } : undefined,
      editTitle,
      menu: (at) => edits.menu(at, this.title !== null, { lang: pickLang, title: editTitle }),
      text: { addTitle: t("addTitle"), changeLang: t("changeLang"), format: t("formatCode"), plain: t("plainText"), copy: t("copyCode"), copied: t("copied"), fold: t("foldCode"), unfold: t("unfoldCode") },
      format: () => {
        void flushed().then((line) => {
          if (line >= 0) void this.host.formatEditor(view, line);
        });
      },
      toggleFold: () => {
        const line = lineOf();
        if (line >= 0) this.toggle(view, line);
      },
      copy: async () => {
        // 按挂件现在的位置找代码块（行号可能已经变了）
        const line = lineOf();
        if (line < 0) return false;
        const v = this.blockAt(view.state, line);
        if (!v) return false;
        return this.host.writeClipboard(copyText(docLines(view.state), v.block));
      },
    });
    return el;
  }
  /** 标题栏里的点击不交给编辑器（不进入编辑、不移动光标） */
  ignoreEvent(): boolean {
    return true;
  }
}

/** 长代码底部那条（换掉结尾围栏那行的 ```；没闭合时换掉藏起来的那段） */
class FoldBarWidget extends WidgetType {
  constructor(
    readonly host: LiveHost,
    readonly expand: boolean,
    readonly text: string,
    readonly indent: string,
    readonly click: (view: EditorView, line: number) => void,
  ) {
    super();
  }
  eq(o: FoldBarWidget): boolean {
    return o.expand === this.expand && o.text === this.text && o.indent === this.indent;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = renderFoldBar(view.dom.ownerDocument, { text: this.text, expand: this.expand, indent: this.indent }, {
      icon: (e, name) => this.host.icon(e, name),
      click: () => {
        let line = -1;
        try {
          line = view.state.doc.lineAt(view.posAtDOM(el)).number - 1;
        } catch {
          return;
        }
        this.click(view, line);
      },
    });
    return el;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

const suggestions = new WeakMap<BlockView, string | null>();
function languageSuggestion(state: EditorState, v: BlockView): string | null {
  const bk = v.block;
  if (v.lang || state.readOnly || !canRewrite(bk) || bk.from >= bk.to) return null;
  const prior = suggestions.get(v);
  if (prior !== undefined) return prior;
  const { doc } = state;
  let word = null;
  if (doc.line(bk.to).to - doc.line(bk.from + 1).from <= MAX_SUGGEST_LENGTH) {
    const lines = Array.from(doc.iterLines(bk.from + 1, bk.to + 1));
    word = suggestLanguage(stripPrefix(lines, bk.contentPrefix)?.body.join("\n") ?? "");
  }
  suggestions.set(v, word);
  return word;
}

class LineNoWidget extends WidgetType {
  constructor(
    readonly n: number,
    readonly digits: number,
  ) {
    super();
  }
  eq(o: LineNoWidget): boolean {
    return o.n === this.n && o.digits === this.digits;
  }
  toDOM(view: EditorView): HTMLElement {
    return renderLineNo(view.dom.ownerDocument, this.n, this.digits);
  }
  ignoreEvent(): boolean {
    return false;
  }
}

/** 阅读视图和实时预览共用一份折叠状态：阅读视图从这里读、写同一个标签页编辑器里的状态（line = 开头那行，0 起） */
export interface LiveFolds {
  /** 用户点过的状态；没点过是 undefined */
  get(state: EditorState, line: number): FoldState | undefined;
  set(view: EditorView, line: number, next: FoldState): void;
  /** 第 line 行藏在收起的部分里的话，展开那一块 */
  reveal(view: EditorView, line: number): void;
}

export function liveExtension(host: LiveHost): { extension: Extension; folds: LiveFolds; refreshFormatting(): void; refreshSettings(): void } {
  const editors = new Set<EditorView>();
  const compute = (state: EditorState): Model => {
    const s = host.settings();
    const live = state.field(editorLivePreviewField, false) === true;
    if (!s.appearance || !live) return { on: false, views: [], limit: 0 };
    const reg = host.registered();
    // 引用 / callout 里的代码块：实时预览原生就不当代码块显示（引用里是行内代码样式，callout 光标在外时整块渲染成挂件，
    // 第 3 步探测 p_sections），这里也不加；callout 渲染出来的那份归阅读视图的后处理器管
    const views = describeBlocks(docLines(state), { lineNumbers: s.lineNumbers, others: (l) => isOtherLang(l, reg), live: true }).filter((v) => !v.other && v.block.quote === 0);
    return { on: true, views, limit: s.foldLines };
  };

  const OFF: Model = { on: false, views: [], limit: 0 };
  const modelField = StateField.define<Model>({
    create: compute,
    update(v, tr) {
      const live = (st: EditorState) => st.field(editorLivePreviewField, false);
      if (tr.docChanged || tr.effects.some((e) => e.is(refreshEffect)) || live(tr.startState) !== live(tr.state)) return compute(tr.state);
      return v;
    },
  });

  // 扩展刚装上 / 卸下时，个别视图更新可能拿到还没有这些字段的状态：读的时候一律带兜底
  const model = (st: EditorState): Model => st.field(modelField, false) ?? OFF;
  const hoverOf = (st: EditorState): number => st.field(hoverField, false) ?? -1;
  const blockAt = (st: EditorState, open: number) => model(st).views.find((x) => x.block.open === open);
  const hoverField = StateField.define<number>({
    create: () => -1,
    update(v, tr) {
      for (const e of tr.effects) if (e.is(hoverEffect)) v = e.value;
      return tr.docChanged ? -1 : v;
    },
  });

  /** 每块的展开 / 收起（用户点过的；没点过的按 defaultFold） */
  const foldField = StateField.define<ReadonlyMap<number, FoldState>>({
    create: () => new Map(),
    update(v, tr) {
      let next: Map<number, FoldState> | null = null;
      if (tr.docChanged && v.size) {
        next = new Map();
        for (const [pos, st] of v) next.set(tr.changes.mapPos(pos, -1), st);
      }
      for (const e of tr.effects) {
        if (!e.is(foldEffect)) continue;
        next ??= new Map(v);
        next.set(e.value.pos, e.value.state);
      }
      return next ?? v;
    },
  });
  const foldsOf = (st: EditorState): ReadonlyMap<number, FoldState> => st.field(foldField, false) ?? new Map<number, FoldState>();
  const rowsOf = (v: BlockView) => v.block.to - v.block.from;
  const foldInput = (v: BlockView, limit: number) => ({ fold: v.fold, rows: rowsOf(v), limit, from: v.block.from, close: v.block.close, end: v.block.end });
  const foldStateOf = (st: EditorState, v: BlockView): FoldState =>
    foldsOf(st).get(st.doc.line(v.block.open + 1).from) ?? defaultFold(foldInput(v, model(st).limit));
  /** 每块藏起来的范围（字符位置，含两头的行） */
  const hidden = (st: EditorState): { v: BlockView; from: number; to: number }[] => {
    const m = model(st);
    if (!m.on) return [];
    const out: { v: BlockView; from: number; to: number }[] = [];
    for (const v of m.views) {
      const p = foldPlan(foldInput(v, m.limit), foldStateOf(st, v));
      if (p.hide && p.hide[0] <= p.hide[1]) out.push({ v, from: st.doc.line(p.hide[0] + 1).from, to: st.doc.line(p.hide[1] + 1).to });
    }
    return out;
  };
  /** 设一块的状态；光标会落进新藏起来的部分时挪到代码块后面（不然下一次移动光标又自动展开） */
  const putFold = (view: EditorView, line: number, next: FoldState) => {
    const st = view.state;
    const effects = foldEffect.of({ pos: st.doc.line(line + 1).from, state: next });
    const after = st.update({ effects, annotations: Transaction.addToHistory.of(false) }).state;
    const head = st.selection.main.head;
    const hit = hidden(after).find((h) => h.v.block.open === line && head >= h.from && head <= h.to);
    let selection: { anchor: number } | undefined;
    if (hit) {
      const end = hit.v.block.end;
      selection = { anchor: end + 2 <= st.doc.lines ? st.doc.line(end + 2).from : st.doc.line(line + 1).to };
    }
    view.dispatch({ effects, selection, annotations: Transaction.addToHistory.of(false) });
  };
  const setFold = (view: EditorView, line: number, pick: (cur: FoldState) => FoldState) => {
    const v = blockAt(view.state, line);
    if (v) putFold(view, line, pick(foldStateOf(view.state, v)));
  };
  const toggleAt = (view: EditorView, line: number) => setFold(view, line, toggleFold);
  const barAt = (view: EditorView, line: number) => {
    const v = model(view.state).views.find((x) => line >= x.block.open && line <= x.block.end);
    if (v) setFold(view, v.block.open, barTarget);
  };

  const headers = (state: EditorState): DecorationSet => {
    const m = model(state);
    const b = new RangeSetBuilder<Decoration>();
    if (!m.on) return b.finish();
    const doc = state.doc;
    for (const v of m.views) {
      const line = doc.line(v.block.open + 1);
      const fs = foldStateOf(state, v);
      const folded = foldPlan(foldInput(v, m.limit), fs).hide !== null;
      // 整块收起时只剩标题栏这一行：带上原生结尾行的类，下面的圆角、边框跟着主题走
      const alone = fs === "full" && folded;
      // 正在写标题：光标跑到这行上也留着标题栏，输入框不能没
      const input = anchorsOf(state).find((a) => a.input && a.pos === line.from)?.input ?? null;
      const cursorOn = !input && state.selection.ranges.some((r) => r.to >= line.from && r.from <= line.to);
      // 前缀全是空白（列表里的缩进）时从行首换：开头那行的缩进 Obsidian 画成有宽度的，内容行里没有，不换就和行号错开；
      // 带列表标记（- ```）时留着标记
      const whole = /^[ \t]*$/.test(v.block.prefix);
      const start = whole ? line.from : line.from + v.block.prefix.length;
      const replaced = !cursorOn && start < line.to;
      // ggc-raw：这行显示原文（手机上行高照样 32px，样式里不用 :has 去判断）
      b.add(line.from, line.from, Decoration.line({ class: (alone ? "ggc-begin HyperMD-codeblock-end HyperMD-codeblock-end-bg" : "ggc-begin") + (replaced ? "" : " ggc-raw") }));
      if (replaced) {
        const hint = alone ? (v.foldLabel ?? t("foldedLines", { n: rowsOf(v) })) : null;
        const suggestion = languageSuggestion(state, v);
        const offered = suggestion && !isOtherLang(suggestion, host.registered()) ? suggestion : null;
        b.add(start, line.to, Decoration.replace({ widget: new HeaderWidget(host, blockAt, v.langName, v.title, whole ? v.block.prefix : "", folded, hint, toggleAt, host.canFormat(parseInfo(v.block.info).lang), offered, input) }));
      }
    }
    return b.finish();
  };

  const headerField = StateField.define<DecorationSet>({
    create: headers,
    update(v, tr) {
      const changed =
        tr.docChanged ||
        tr.selection ||
        tr.effects.some((effect) => effect.is(formatterChanged)) ||
        model(tr.startState) !== model(tr.state) ||
        anchorsOf(tr.startState) !== anchorsOf(tr.state) ||
        foldsOf(tr.startState) !== foldsOf(tr.state);
      return changed ? headers(tr.state) : v;
    },
    // 原生也替换了开头那行的文字（空挂件 + 语言 / 复制按钮）：提到最高优先级，重叠时我们的标题栏在外层
    provide: (f) => Prec.highest(EditorView.decorations.from(f)),
  });

  /** 收起时藏起内容，结尾围栏按需显示底部按钮。 */
  const folds = (state: EditorState): DecorationSet => {
    const m = model(state);
    const b = new RangeSetBuilder<Decoration>();
    if (!m.on) return b.finish();
    const doc = state.doc;
    const touches = (from: number, to: number) => state.selection.ranges.some((r) => r.to >= from && r.from <= to);
    for (const v of m.views) {
      const bk = v.block;
      let p = foldPlan(foldInput(v, m.limit), foldStateOf(state, v));
      // 光标在要藏的行里（刚回车进去、刚跳转过来）：这次先不藏，autoUnfold 紧接着把这块设成展开。
      // 藏起来的话 CM 会把光标挪出块替换的范围，接着打的字就落到别处
      if (p.hide && p.hide[0] <= p.hide[1]) {
        const from = doc.line(p.hide[0] + 1).from;
        const to = doc.line(p.hide[1] + 1).to;
        const head = state.selection.main.head;
        if (head >= from && head <= to) p = foldPlan(foldInput(v, m.limit), "open");
      }
      p.fade.forEach((row, i) => {
        const line = doc.line(bk.from + row + 1);
        b.add(line.from, line.from, Decoration.line({ class: i === p.fade.length - 1 ? "ggc-fade-2" : "ggc-fade-1" }));
      });
      const barText = p.bar === "expand" ? t("expandAll", { n: rowsOf(v) }) : t("collapseLong");
      const hide = p.hide && p.hide[0] <= p.hide[1] ? p.hide : null;
      if (hide && p.bar === "expand" && bk.close < 0) {
        // 没闭合：藏起来的那段换成一条
        b.add(doc.line(hide[0] + 1).from, doc.line(hide[1] + 1).to, Decoration.replace({ block: true, widget: new FoldBarWidget(host, true, barText, "", barAt) }));
        continue;
      }
      if (hide) b.add(doc.line(hide[0] + 1).from, doc.line(hide[1] + 1).to, Decoration.replace({ block: true }));
      if (bk.close < 0 || (hide && hide[1] >= bk.close)) continue;
      const line = doc.line(bk.close + 1);
      if (touches(line.from, line.to)) continue;
      const prefix = line.text.length - line.text.trimStart().length;
      if (!p.bar) {
        // 只隐藏字符的绘制，保留围栏的位置和点击、方向键进入编辑的能力。
        b.add(line.from + prefix, line.from + line.text.trimEnd().length, endFence);
        continue;
      }
      const whole = /^[ \t]*$/.test(bk.prefix);
      const start = whole ? line.from : line.from + prefix;
      if (start < line.to) {
        b.add(line.from, line.from, Decoration.line({ class: "ggc-barline" }));
        b.add(start, line.to, Decoration.replace({ widget: new FoldBarWidget(host, p.bar === "expand", barText, whole ? line.text.slice(0, prefix) : "", barAt) }));
      }
    }
    return b.finish();
  };
  const foldDecoField = StateField.define<DecorationSet>({
    create: folds,
    update(v, tr) {
      const changed = tr.docChanged || tr.selection || model(tr.startState) !== model(tr.state) || foldsOf(tr.startState) !== foldsOf(tr.state);
      return changed ? folds(tr.state) : v;
    },
    provide: (f) => Prec.highest(EditorView.decorations.from(f)),
  });

  /** 光标落进藏起来的行（按行跳转、搜索结果、反链、在露出的最后一行回车）：展开那一块。等这次更新完再派发 */
  const autoUnfold = ViewPlugin.fromClass(
    class {
      constructor(readonly view: EditorView) {}
      update(u: ViewUpdate) {
        if (!u.selectionSet && !u.docChanged) return;
        if (!this.inside(u.state)) return;
        // 跳转时 Obsidian 紧跟着还会派发滚动之类的更新：到时候按那时的状态再找一次
        queueMicrotask(() => {
          const st = this.view.state;
          const hit = this.inside(st);
          if (hit) this.view.dispatch({ effects: foldEffect.of({ pos: st.doc.line(hit.v.block.open + 1).from, state: "open" }), annotations: Transaction.addToHistory.of(false) });
        });
      }
      inside(st: EditorState) {
        const head = st.selection.main.head;
        return hidden(st).find((h) => head >= h.from && head <= h.to);
      }
    },
  );

  const lineDecos = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private readonly requested = new Map<string, Highlighting>();
      private destroyed = false;
      private deferred = false;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      destroy(): void {
        this.destroyed = true;
      }
      update(u: ViewUpdate) {
        // 输入法组字中只跟着改动挪，不重算（组字结束再算）
        if (u.view.composing) {
          this.deferred = true;
          this.decorations = this.decorations.map(u.changes);
          return;
        }
        if (this.deferred || u.docChanged || u.viewportChanged || model(u.startState) !== model(u.state) ||
            u.transactions.some((tr) => tr.effects.some((e) => e.is(colorsReady)))) {
          this.deferred = false;
          this.decorations = this.build(u.view);
        }
      }
      colors(view: EditorView, block: BlockView): ColorToken[][] | null {
        if (!host.settings().shiki) return null;
        const bk = block.block;
        const lang = highlightLanguage(parseInfo(bk.info).lang);
        const { doc } = view.state;
        if (!lang || bk.from >= bk.to || doc.line(bk.to).to - doc.line(bk.from + 1).from > MAX_HIGHLIGHT_LENGTH) return null;
        const lines = Array.from(doc.iterLines(bk.from + 1, bk.to + 1));
        const text = stripPrefix(lines, bk.contentPrefix)?.body.join("\n");
        if (!text || !canHighlight(text)) return null;
        if (host.highlighting.loaded(lang)) return host.highlighting.tokens(lang, text);
        if (this.requested.get(lang) !== host.highlighting) {
          const service = host.highlighting;
          this.requested.set(lang, service);
          void service.load(lang).then((loaded) => {
            if (this.requested.get(lang) === service) this.requested.delete(lang);
            if (loaded && !this.destroyed) view.dispatch({ effects: colorsReady.of(null) });
          });
        }
        return null;
      }
      build(view: EditorView): DecorationSet {
        const b = new RangeSetBuilder<Decoration>();
        const m = model(view.state);
        if (!m.on) return b.finish();
        const doc = view.state.doc;
        const colors = new Map<BlockView, ColorToken[][] | null>();
        const words: Range<Decoration>[] = [];
        let done = -1;
        for (const { from, to } of view.visibleRanges) {
          // 相邻的可见范围可能落在同一行：已经加过的行跳过（RangeSetBuilder 要求按位置递增）
          const first = Math.max(doc.lineAt(from).number - 1, done + 1);
          const last = doc.lineAt(to).number - 1;
          for (const v of m.views) {
            const bk = v.block;
            if (bk.end < first || bk.open > last) continue;
            if (!colors.has(v)) colors.set(v, this.colors(view, v));
            const tokenLines = colors.get(v);
            const palette = tokenLines ? host.highlighting.style : "";
            if (palette && bk.open >= first && bk.open <= last) {
              const start = doc.line(bk.open + 1).from;
              b.add(start, start, Decoration.line({ class: "ggc-themed", attributes: { style: palette } }));
            }
            const hl = new Set(v.highlight);
            const digits = String(v.start + Math.max(bk.to - bk.from - 1, 0)).length;
            for (let i = Math.max(bk.from, first); i < Math.min(bk.to, last + 1); i++) {
              const line = doc.line(i + 1);
              const row = i - bk.from;
              let cls = "ggc-line";
              if (hl.has(row)) cls += " ggc-hl";
              let at = matchPrefix(line.text, bk.contentPrefix);
              if (at < 0) at = isBlankFor(line.text, bk.contentPrefix) ? line.length : 0;
              const content = line.text.slice(at);
              cls += diffClass(v, row, content);
              for (const hit of wordRanges(content, v.words)) {
                words.push(wordMark.range(line.from + at + hit.from, line.from + at + hit.to));
              }
              // 折下来的行对齐代码起点：整行往右让出「前缀 + 行号」，第一行再缩回来（样式见 .ggc-has-ln）
              const indent = v.lineNumbers && bk.contentPrefix;
              if (v.lineNumbers) cls += ` ggc-has-ln ggc-d${Math.min(digits, 6)}`;
              if (indent) cls += " ggc-in";
              if (palette) cls += " ggc-themed";
              const prefix = indent ? `--ggc-pre: ${prefixWidth(bk.contentPrefix)}; --ggc-own: ${prefixWidth(line.text.slice(0, at))};` : "";
              const attributes = prefix || palette ? { style: prefix + palette } : undefined;
              b.add(line.from, line.from, Decoration.line({ class: cls, attributes }));
              let pos = line.from + at;
              if (v.lineNumbers) b.add(pos, pos, Decoration.widget({ widget: new LineNoWidget(v.start + row, digits), side: -1 }));
              for (const token of tokenLines?.[row] ?? []) {
                const end = pos + token.text.length;
                if (end > pos) b.add(pos, end, Decoration.mark({ class: "ggc-shiki", attributes: { style: token.style } }));
                pos = end;
              }
            }
            if (bk.close >= first && bk.close <= last && bk.close >= 0) {
              const end = doc.line(bk.close + 1);
              b.add(end.from, end.from, Decoration.line(palette ? { class: "ggc-end ggc-themed", attributes: { style: palette } } : { class: "ggc-end" }));
            }
          }
          done = Math.max(done, last);
        }
        const decorations = b.finish();
        return words.length ? decorations.update({ add: words, sort: true }) : decorations;
      }
    },
    { decorations: (p) => p.decorations },
  );

  /** 鼠标在哪个代码块上：直接给那个标题栏加 is-hover（不重画挂件，复制后的对勾不会被冲掉） */
  const hoverMarks = ViewPlugin.fromClass(
    class {
      // 直接监听编辑器根元素：鼠标落在别人的挂件上（比如列表行的折叠小三角）时 CM 不把事件交给扩展（t_copy 抓到）
      private readonly move = (e: MouseEvent) => this.onMove(e);
      private readonly leave = () => {
        if (hoverOf(this.view.state) !== -1) this.view.dispatch({ effects: hoverEffect.of(-1) });
      };
      constructor(readonly view: EditorView) {
        view.dom.addEventListener("mousemove", this.move);
        view.dom.addEventListener("mouseleave", this.leave);
        editors.add(view);
      }
      destroy() {
        this.view.dom.removeEventListener("mousemove", this.move);
        this.view.dom.removeEventListener("mouseleave", this.leave);
        editors.delete(this.view);
      }
      onMove(e: MouseEvent) {
        const view = this.view;
        const m = model(view.state);
        if (host.touch || !m.on) return;
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
        const line = view.state.doc.lineAt(pos).number - 1;
        const hit = m.views.find((v) => line >= v.block.open && line <= v.block.end);
        const open = hit ? hit.block.open : -1;
        if (open !== hoverOf(view.state)) view.dispatch({ effects: hoverEffect.of(open) });
      }
      update(u: ViewUpdate) {
        if (hoverOf(u.startState) !== hoverOf(u.state) || u.selectionSet || u.docChanged || u.viewportChanged || model(u.startState) !== model(u.state) || anchorsOf(u.startState) !== anchorsOf(u.state)) this.mark();
      }
      mark() {
        const view = this.view;
        const hover = hoverOf(view.state);
        // 等这次更新画完再改类
        view.requestMeasure({
          read: () => null,
          write: () => {
            for (const el of Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".ggc-header"))) {
              let line = -1;
              try {
                line = view.state.doc.lineAt(view.posAtDOM(el)).number - 1;
              } catch {
                // 挂件已经不在文档里
              }
              el.classList.toggle("is-hover", hover >= 0 && line === hover);
            }
          },
        });
      }
    },
  );

  return {
    extension: [modelField, hoverField, foldField, headerField, foldDecoField, lineDecos, hoverMarks, autoUnfold],
    refreshSettings() {
      for (const view of editors) view.dispatch({ effects: refreshEffect.of(null) });
    },
    refreshFormatting() {
      for (const view of editors) view.dispatch({ effects: formatterChanged.of(null) });
    },
    folds: {
      get: (st, line) => foldsOf(st).get(st.doc.line(line + 1).from),
      set: putFold,
      reveal: (view, line) => {
        const { from } = view.state.doc.line(line + 1);
        const hit = hidden(view.state).find((h) => from >= h.from && from <= h.to);
        if (hit) putFold(view, hit.v.block.open, "open");
      },
    },
  };
}
