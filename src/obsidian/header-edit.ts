/**
 * 标题栏里改语言、改标题（规划 F1、2.3、4.6）：只改开头那行里对应的那一段。
 * - 编辑器里（实时预览，包括它的 callout 挂件、canvas 正在编辑的卡片）：一笔改动，一次 Cmd+Z 恢复；
 * - 渲染出来的（阅读视图、嵌入、悬停预览、canvas 卡片）：按原文找唯一的一处，原子写回（writeBlock）。
 * 选语言、写标题要一会儿，期间笔记可能变了：编辑器里的位置跟着改动挪，渲染出来的按原文重新找；
 * 找不到、认不准、写不进去都提示原因，一个字不改。
 */
import { type App, editorInfoField, Menu, Notice, Scope, type TFile } from "obsidian";
import { isolateHistory } from "@codemirror/commands";
import { type EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { canRewrite, type FenceBlock, splitLines } from "../core/fence";
import { cleanTitle, editLang, editTitle, type InfoEdit, parseInfo } from "../core/info";
import { normalizeLang } from "../core/lang";
import { changeInfo, findRaw, rawOf, rewriteBlock, type RewriteFail, type Sure } from "../core/rewrite";
import { addAnchor, anchorField, anchorsOf, dropAnchor } from "../editor/anchor";
import { keepsBlocks, scan } from "../editor/apply";
import { type I18nKey, t } from "../editor/i18n";
import { TitleInput, type TitleEnd } from "../editor/title-input";
import { viewOf } from "./editing";
import { type BlockSource, writeBlock } from "./format";
import { pickLang } from "./lang-picker";
import { markdownViews, sourceFor } from "./sources";

const FAILS: Record<RewriteFail, I18nKey> = {
  missing: "formatMissing",
  many: "formatMany",
  mismatch: "editAmbiguous",
  uneven: "editUneven",
  breaks: "editWouldBreak",
  backtick: "titleBacktick",
  quotes: "titleQuotes",
  params: "paramsChange",
};

/** 要改的那个代码块 */
export interface EditTarget {
  /** 现在的参数 */
  info: string;
  /** 打开输入框 / 列表之前能看出来的问题；null = 可以改 */
  ready(): Promise<RewriteFail | null>;
  /** 改掉；返回写不了的原因，null = 写好了（或者本来就一样） */
  apply(edit: InfoEdit): Promise<RewriteFail | null>;
  /** 编辑器里的：开始跟着这个代码块（input = 输入框画在实时预览的标题栏里） */
  hold?(input: TitleInput | null): void;
  release?(): void;
}

const fileOf = (st: EditorState): TFile | null => st.field(editorInfoField, false)?.file ?? null;

interface Session {
  input: TitleInput;
  target: EditTarget;
  /** 关掉输入框以后重画标题栏 */
  closed: (saved: boolean) => void;
  /** 写完把焦点还回去 */
  back: (() => void) | null;
  scope: Scope;
  /** 已经在写了 */
  ending?: boolean;
}

/** 编辑器里记着的一个代码块：打开时的样子，和它最后所在的那份文档（换了笔记、关了标签页以后还用得上） */
class Held {
  constructor(
    readonly raw: string,
    readonly info: string,
    /** 打开时全篇只有这一处是这个样子：位置丢了才敢按原文找 */
    readonly solo: boolean,
    readonly file: TFile | null,
    public last: EditorState,
  ) {}
}

export class HeaderEdits {
  private session: Session | null = null;
  /** 正在写的：接着做别的之前等它写完 */
  private writing: Promise<unknown> = Promise.resolve();

  constructor(private readonly app: App) {}

  extension(): Extension {
    return [
      anchorField,
      EditorView.updateListener.of((u) => {
        for (const a of anchorsOf(u.state)) if (a.key instanceof Held && a.key.file === fileOf(u.state)) a.key.last = u.state;
      }),
    ];
  }

  /** root 里开着输入框（这时候不要整篇重画） */
  editingIn(root: HTMLElement): boolean {
    const el = this.session?.input.element;
    return !!el && root.contains(el);
  }

  /** 开着输入框的先保存，再做别的 */
  async flush(): Promise<void> {
    if (this.session) this.end(this.session, "blur");
    await this.writing;
  }

  // ---------- 入口 ----------

  async lang(target: EditTarget | null): Promise<boolean> {
    if (!target) return false;
    const bad = await target.ready();
    if (bad) return this.say(bad);
    target.hold?.(null);
    try {
      const current = parseInfo(target.info).lang;
      const word = await pickLang(this.app, current);
      if (word === null || (current && normalizeLang(word) === normalizeLang(current))) return false;
      const fail = await target.apply(editLang(word));
      return fail ? this.say(fail) : true;
    } finally {
      target.release?.();
    }
  }

  async acceptLanguage(target: EditTarget | null, word: string): Promise<boolean> {
    if (!target || parseInfo(target.info).lang) return false;
    target.hold?.(null);
    try {
      await this.flush();
      const bad = await target.ready();
      if (bad) return this.say(bad);
      const fail = await target.apply((info) => parseInfo(info).lang ? "params" : editLang(word)(info));
      return fail ? this.say(fail) : true;
    } finally {
      target.release?.();
    }
  }

  /**
   * 打开标题输入框。show(input) 由调用的地方把输入框画进标题栏；closed(saved) 时画回去。
   * 先打开、后核对：手机上隔一会儿再聚焦，键盘不会弹出来
   */
  title(find: () => EditTarget | null, show: (input: TitleInput, target: EditTarget) => void, closed: (saved: boolean) => void, back: (() => void) | null): void {
    // 别的标题还开着：先存好
    if (this.session) {
      void this.flush().then(() => !this.session && this.title(find, show, closed, back));
      return;
    }
    const target = find();
    if (!target) return;
    const input: TitleInput = new TitleInput(parseInfo(target.info).title ?? "", t("addTitle"), (how) => this.end(session, how));
    // 空的 Scope：写标题时 Obsidian 的快捷键不生效（不然 Cmd+B 会改到编辑器里）
    const session: Session = { input, target, closed, back, scope: new Scope() };
    this.session = session;
    this.app.keymap.pushScope(session.scope);
    show(input, target);
    input.focus();
    void target.ready().then((bad) => {
      if (!bad || this.session !== session) return;
      this.say(bad);
      this.close(session, false);
    });
  }

  /** 手机：长按语言名 */
  menu(at: { x: number; y: number }, hasTitle: boolean, run: { lang: () => void; title: () => void }): void {
    const m = new Menu();
    m.addItem((i) => i.setTitle(t("changeLang")).setIcon("code").onClick(run.lang));
    m.addItem((i) => i.setTitle(t(hasTitle ? "changeTitle" : "addTitle")).setIcon("heading").onClick(run.title));
    m.showAtPosition(at);
  }

  private close(s: Session, saved: boolean): void {
    if (this.session !== s) return;
    this.session = null;
    s.input.close();
    this.app.keymap.popScope(s.scope);
    s.target.release?.();
    s.closed(saved);
  }

  private end(s: Session, how: TitleEnd): void {
    if (this.session !== s || s.ending) return;
    const title = cleanTitle(s.input.draft);
    if (how === "esc" || title === cleanTitle(s.input.initial)) {
      this.close(s, false);
      if (how !== "blur") s.back?.();
      return;
    }
    const edit = editTitle(title);
    // 写不进去的字：回车时留着输入框，改了再试
    const bad = edit(s.target.info);
    if (typeof bad === "string" && how === "enter") {
      this.say(bad);
      return;
    }
    // 先写后关：编辑器里这两步连着做，标题栏不会闪一下旧标题
    s.ending = true;
    s.input.close();
    this.writing = s.target.apply(edit).then(
      (fail) => {
        // 输入框已经没了，把写的字放在提示里，免得白写
        if (fail) new Notice(t(FAILS[fail]) + "\n" + t("titleLost", { title }), 8000);
        this.close(s, !fail);
        if (how === "enter") s.back?.();
      },
      (e: unknown) => {
        console.error("gogoga-codeblock: title", e);
        new Notice(t("titleLost", { title }), 8000);
        this.close(s, false);
      },
    );
  }

  private say(why: RewriteFail): false {
    new Notice(t(FAILS[why]));
    return false;
  }

  // ---------- 改哪里 ----------

  /** 编辑器里开头在第 line 行（0 起）的代码块 */
  inEditor(view: EditorView, line: number): EditTarget | null {
    const { lines, blocks } = scan(view.state.doc);
    const block = blocks.find((b) => b.open === line);
    if (!block || view.state.readOnly) return null;
    const raw = rawOf(lines, block);
    const file = fileOf(view.state);
    const held = new Held(raw, block.info, blocks.filter((b) => rawOf(lines, b) === raw).length === 1, file, view.state);
    // 换了笔记、关了标签页、切到阅读视图以后写回用
    const source = sourceFor(this.app, view.dom, file?.path ?? "");
    return {
      info: block.info,
      ready: () => Promise.resolve(canRewrite(block) ? null : "mismatch"),
      hold: (input) => view.dispatch({ effects: addAnchor({ key: held, pos: view.state.doc.line(line + 1).from, input }) }),
      release: () => {
        if (anchorsOf(view.state).some((a) => a.key === held)) view.dispatch({ effects: dropAnchor(held) });
      },
      apply: (edit) => {
        const here = this.live(view) && fileOf(view.state) === file && anchorsOf(view.state).some((a) => a.key === held);
        if (here) return Promise.resolve(this.write(view, held, edit));
        const b = this.find(held.last, held);
        if (typeof b === "string") return Promise.resolve(b);
        return source ? this.inSource(source, rawOf(scan(held.last.doc).lines, b), { text: held.last.doc.toString(), open: b.open }).apply(edit) : Promise.resolve("missing");
      },
    };
  }

  /** 这个编辑器还在用：标签页没关、没切到阅读视图（切过去以后再改编辑器，内容不会存） */
  private live(view: EditorView): boolean {
    const owner = markdownViews(this.app).find((v) => viewOf(v.editor) === view);
    return owner ? owner.getMode() !== "preview" : view.dom.isConnected;
  }

  /** 记着的那一块现在在哪：位置跟着改动挪过来的，参数或代码至少有一样没变才算数；位置丢了（整篇被换掉）按原文找唯一的一处 */
  private find(st: EditorState, held: Held): FenceBlock | RewriteFail {
    const { lines, blocks } = scan(st.doc);
    const pos = anchorsOf(st).find((a) => a.key === held)?.pos ?? -1;
    const at = pos < 0 ? undefined : blocks.find((b) => st.doc.line(b.open + 1).from === pos);
    const code = (raw: string) => raw.slice(raw.indexOf("\n"));
    let hit = at && (at.info === held.info || code(rawOf(lines, at)) === code(held.raw)) ? at : undefined;
    if (!hit) {
      if (!held.solo) return "missing";
      const same = blocks.filter((b) => rawOf(lines, b) === held.raw);
      if (same.length !== 1) return same.length ? "many" : "missing";
      hit = same[0];
    }
    return canRewrite(hit) ? hit : "mismatch";
  }

  private write(view: EditorView, held: Held, edit: InfoEdit): RewriteFail | null {
    const { state } = view;
    const block = this.find(state, held);
    if (typeof block === "string") return block;
    const edits = edit(block.info);
    if (typeof edits === "string") return edits;
    if (!edits.length) return null;
    const base = state.doc.line(block.open + 1).from + block.infoFrom;
    const tr = state.update({
      changes: edits.map((e) => ({ from: base + e.from, to: base + e.to, insert: e.insert })),
      userEvent: "input",
      annotations: isolateHistory.of("full"),
    });
    if (!keepsBlocks(tr, block.open)) return "breaks";
    view.dispatch(tr);
    return null;
  }

  /** 渲染出来的代码块：raw = 它现在的原文；sure = 编辑器里看着的那一处 */
  inSource(source: BlockSource, raw: string, sure?: Sure): EditTarget {
    return {
      info: findInfo(raw),
      ready: async () => {
        const hit = findRaw(splitLines(await source.read()), raw);
        return typeof hit === "string" ? hit : null;
      },
      apply: async (edit) => {
        const text = await source.read();
        const r = rewriteBlock(text, raw, changeInfo(edit), sure);
        if (typeof r === "string") return r;
        return r.text === text ? null : writeBlock(source, raw, changeInfo(edit), { sure });
      },
    };
  }
}

/** 一个代码块的原文 → 它的参数 */
function findInfo(raw: string): string {
  const m = /(`{3,}|~{3,})(.*)/.exec(raw.split("\n")[0]);
  return m ? m[2].trim() : "";
}
