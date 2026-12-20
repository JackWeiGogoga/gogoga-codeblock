/**
 * 一键格式化（规划 F6、4.6）：标题栏按钮、命令、Shift+Alt+F 都走这里。
 * - 编辑器里（实时预览、源码模式、canvas 正在编辑的卡片）：一笔改动写进编辑器，一次 Cmd+Z 恢复；
 * - 渲染出来的（阅读视图、嵌入、悬停预览、canvas 卡片）：按原文在文件里找唯一的一处，原子写回。
 * 格式化是异步的：写之前再核对这一块的原文没变。认不准、语法错误、结果会让代码块走样，都只提示、一个字不改。
 */
import { type App, editorInfoField, type MarkdownView, Notice, type Plugin, TFile } from "obsidian";
import { isolateHistory } from "@codemirror/commands";
import { EditorSelection, type Extension, Prec, StateEffect, StateField, type TransactionSpec } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { canRewrite, type FenceBlock, fenceAt, inContent, splitLines } from "../core/fence";
import type { FormatProvider, FormatResult } from "../format-provider";
import { detectUnit } from "../core/indent";
import { parseInfo } from "../core/info";
import { langName } from "../core/lang";
import { blockBody, joinPrefix, type Stripped } from "../core/prefix";
import { type BlockChange, changeBody, findRaw, rawOf, rewriteBlock, type RewriteFail, type Sure } from "../core/rewrite";
import { keepsBlocks, scan } from "../editor/apply";
import { formatTarget, setFormatTarget } from "../editor/format-target";
import { type I18nKey, t } from "../editor/i18n";
import { editorUnit, viewOf, vimOwnsKeys } from "./editing";

/** 格式化完的结果：null = 成功或者没什么可标的；数字 = 语法错误在第几行内容（0 起），调用的地方把那行闪一下 */
export type ErrorRow = number | null;

/** 出错行红底多久 */
export const FLASH_MS = 2000;
/** 过了这么久还没好才提示「正在准备」 */
const SLOW_MS = 300;

const FAILS: Record<RewriteFail, I18nKey> = {
  missing: "formatMissing",
  many: "formatMany",
  mismatch: "editAmbiguous",
  uneven: "editUneven",
  breaks: "editWouldBreak",
  // 改参数才会有
  backtick: "titleBacktick",
  quotes: "titleQuotes",
  params: "paramsChange",
};

/** 渲染出来的代码块的原文在哪里：笔记文件，或 canvas 的文字卡片。第 8 步改语言、改标题也用 */
export interface BlockSource {
  read(signal?: AbortSignal): Promise<string>;
  /** 原子地读改写；源快照失效时不调用 change，change 返回 null 时不写。 */
  write(change: (text: string) => string | null, snapshot?: string): Promise<void>;
}

/** 比内容时不管换行符：编辑器里一律是 \n，只差换行符的不用存（存了 CRLF 文件会整篇变样） */
const lf = (s: string) => s.replace(/\r\n/g, "\n");

/** 笔记文件：打开着、还没存盘的先存，免得照着旧内容找 */
export function fileSource(app: App, file: TFile, views: () => MarkdownView[]): BlockSource {
  const path = file.path;
  return {
    async read(signal) {
      for (const v of views()) {
        if (v.file === file && lf(v.getViewData()) !== lf(await app.vault.read(file)) && !signal?.aborted) await v.save();
      }
      return app.vault.read(file);
    },
    async write(change, snapshot) {
      let before = "";
      let wrote = false;
      await app.vault.process(file, (data) => {
        if (snapshot !== undefined && (data !== snapshot || file.path !== path || app.vault.getAbstractFileByPath(path) !== file ||
          views().some((v) => v.file === file && v.getMode() !== "preview" && lf(v.getViewData()) !== lf(data)))) return data;
        const next = change(data);
        before = lf(data);
        wrote = next !== null;
        return next ?? data;
      });
      // 打开着的视图稍后才读到新内容；等它跟上，不然接着做的事会拿旧内容当成没存盘的
      for (let i = 0; wrote && i < 50 && views().some((v) => v.file === file && lf(v.getViewData()) === before); i++) await sleep(20);
    },
  };
}

/** 按原文 raw 找到唯一的一处，用 change 改掉；不能改就返回原因，文件不动 */
export async function writeBlock(source: BlockSource, raw: string, change: BlockChange, options?: { sure?: Sure; snapshot?: string; signal?: AbortSignal }): Promise<RewriteFail | null> {
  let fail: RewriteFail | null = "missing";
  await source.write((text) => {
    if (options?.signal?.aborted) return null;
    const r = rewriteBlock(text, raw, change, options?.sure);
    if (typeof r === "string") {
      fail = r;
      return null;
    }
    fail = null;
    return r.text === text ? null : r.text;
  }, options?.snapshot);
  return fail;
}

const flashEffect = StateEffect.define<number | null>({ map: (v, ch) => (v === null ? null : ch.mapPos(v)) });
const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(v, tr) {
    let next = v.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(flashEffect)) continue;
      next = e.value === null ? Decoration.none : Decoration.set([Decoration.line({ class: "ggc-error-line" }).range(tr.state.doc.lineAt(e.value).from)]);
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

interface FormatSession {
  provider: FormatProvider;
  controller: AbortController;
}

export class Formatting {
  /** 正在格式化的编辑器 / 代码块：没完之前再点不重复做 */
  private readonly busy = new WeakSet<object>();
  private readonly timers = new WeakMap<EditorView, number>();
  private session: FormatSession | null = null;

  constructor(
    private readonly app: App,
    private readonly opts: {
      /** 快捷键跟着「编辑增强」开关 */
      keys: () => boolean;
      /** 让编辑器第 line 行露出来（收起着的展开） */
      reveal: (view: EditorView, line: number) => void;
    },
  ) {}

  register(plugin: Plugin): void {
    plugin.registerEditorExtension(this.extension());
  }

  setProvider(plugin: Plugin, provider: FormatProvider | null): boolean {
    const previous = this.session;
    if ((previous?.provider ?? null) === provider) return false;
    previous?.controller.abort();
    this.session = provider ? { provider, controller: new AbortController() } : null;
    if (provider && !previous) this.addCommand(plugin);
    if (!provider) plugin.removeCommand("format-code");
    return true;
  }

  get signal(): AbortSignal | undefined {
    return this.session?.controller.signal;
  }

  canFormat(lang: string): boolean {
    return this.session?.provider.canFormat(lang) ?? false;
  }

  private addCommand(plugin: Plugin): void {
    plugin.addCommand({
      id: "format-code",
      name: t("cmdFormat"),
      editorCheckCallback: (checking, editor) => {
        if (!this.session) return false;
        const view = viewOf(editor);
        if (!view || this.lineIn(view) < 0) return false;
        if (!checking) void this.inEditor(view, this.lineIn(view));
        return true;
      },
    });
  }

  /** Shift+Alt+F：Mac 上 key 是「Ï」，只能按 e.code 认（第 0 步 V4）。光标不在代码块里不拦 */
  private extension(): Extension {
    return [
      flashField,
      formatTarget,
      Prec.high(
        EditorView.domEventHandlers({
          keydown: (e, view) => {
            if (e.code !== "KeyF" || !e.shiftKey || !e.altKey || e.metaKey || e.ctrlKey) return false;
            if (!this.session || !this.opts.keys() || e.isComposing || view.composing || vimOwnsKeys(view) || this.lineIn(view) < 0) return false;
            e.preventDefault();
            if (!e.repeat) void this.inEditor(view, this.lineIn(view));
            return true;
          },
        }),
      ),
    ];
  }

  /** 光标所在的行（0 起），不在代码块里（含围栏行）是 -1 */
  private lineIn(view: EditorView): number {
    if (view.state.readOnly) return -1;
    const { blocks } = scan(view.state.doc);
    const line = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
    return fenceAt(blocks, line) ? line : -1;
  }

  // ---------- 编辑器 ----------

  /** 格式化编辑器里第 line 行所在的代码块 */
  async inEditor(view: EditorView, line: number): Promise<ErrorRow> {
    const session = this.session;
    if (!session || this.busy.has(view) || view.state.readOnly) return null;
    this.busy.add(view);
    try {
      return await this.editBlock(view, line, session);
    } finally {
      if (view.state.field(formatTarget, false)) view.dispatch({ effects: setFormatTarget.of(null) });
      this.busy.delete(view);
    }
  }

  private async editBlock(view: EditorView, line: number, session: FormatSession): Promise<ErrorRow> {
    const start = view.state;
    const { lines, blocks } = scan(start.doc);
    const block = fenceAt(blocks, line);
    if (!block) return null;
    const body = this.check(lines, block);
    if (!body) return null;
    const head = start.selection.main.head;
    const cursor = cursorIn(start.doc.lineAt(head).number - 1, head - start.doc.lineAt(head).from, block, body);
    const path = pathOf(view);
    const raw = rawOf(lines, block);
    view.dispatch({ effects: setFormatTarget.of({ from: start.doc.line(block.open + 1).from, to: start.doc.line(block.end + 1).to }) });

    const r = await this.run(session, parseInfo(block.info).lang, body.body, cursor);
    if (!r || session.controller.signal.aborted) return null;

    const { state } = view;
    const target = state.field(formatTarget, false);
    if (!target || pathOf(view) !== path || state.readOnly) return this.say("formatChanged");
    const now = scan(state.doc);
    const opening = state.doc.lineAt(target.from);
    const at = fenceAt(now.blocks, opening.number - 1);
    if (!at || !canRewrite(at) || opening.from !== target.from || at.open !== opening.number - 1 ||
      state.doc.line(at.end + 1).to !== target.to || at.contentPrefix !== block.contentPrefix || rawOf(now.lines, at) !== raw) return this.say("formatChanged");
    if (!r.ok) {
      this.sayError(r, block);
      if (r.line === null) return null;
      this.flash(view, at.from + r.line - 1);
      return r.line - 1;
    }
    const next = joinPrefix(body, r.code.split("\n"));
    const from = state.doc.line(at.from + 1).from;
    const old = state.doc.sliceString(from, state.doc.line(at.to).to);
    const text = next.join("\n");
    if (text === old) return this.say("formatTidy");
    const d = diff(old, text);
    const spec: TransactionSpec = {
      changes: { from: from + d.from, to: from + d.to, insert: d.insert },
      userEvent: "input.format",
      annotations: isolateHistory.of("full"),
    };
    if (r.cursor !== null && state.selection.ranges.length === 1 && state.selection.main.head === head && state.doc === start.doc) {
      const upto = r.code.slice(0, r.cursor).split("\n");
      const row = upto.length - 1;
      const pre = next[row].length - r.code.split("\n")[row].length;
      spec.selection = EditorSelection.cursor(from + next.slice(0, row).reduce((n, l) => n + l.length + 1, 0) + pre + upto[row].length);
      spec.scrollIntoView = true;
    }
    const tr = state.update(spec);
    if (!keepsBlocks(tr)) return this.say("editWouldBreak");
    view.dispatch(tr);
    return null;
  }

  private flash(view: EditorView, line: number): void {
    this.opts.reveal(view, line);
    const pos = view.state.doc.line(line + 1).from;
    view.dispatch({ effects: [flashEffect.of(pos), EditorView.scrollIntoView(pos)] });
    window.clearTimeout(this.timers.get(view));
    this.timers.set(
      view,
      window.setTimeout(() => view.dispatch({ effects: flashEffect.of(null) }), FLASH_MS),
    );
  }

  // ---------- 渲染出来的代码块 ----------

  /** raw = 这个代码块现在的原文；key 只用来防止连点 */
  async inSource(source: BlockSource, raw: string, key: object): Promise<ErrorRow> {
    const session = this.session;
    if (!session || this.busy.has(key)) return null;
    const { signal } = session.controller;
    this.busy.add(key);
    try {
      const snapshot = await source.read(signal);
      if (signal.aborted) return null;
      const lines = splitLines(snapshot);
      const block = findRaw(lines, raw);
      if (typeof block === "string") return this.say(FAILS[block]);
      const body = this.check(lines, block);
      if (!body) return null;
      const r = await this.run(session, parseInfo(block.info).lang, body.body, null);
      if (!r || signal.aborted) return null;
      if (!r.ok) {
        this.sayError(r, block);
        return r.line === null ? null : r.line - 1;
      }
      const next = r.code.split("\n");
      if (joinPrefix(body, next).join("\n") === lines.slice(block.from, block.to).join("\n")) return this.say("formatTidy");
      const fail = await writeBlock(source, raw, changeBody(next), { snapshot, signal });
      // 开始时找得到、现在找不到了：途中被改了
      if (fail && !signal.aborted) this.say(fail === "missing" || fail === "many" ? "formatChanged" : FAILS[fail]);
      return null;
    } finally {
      this.busy.delete(key);
    }
  }

  // ---------- 共用 ----------

  /** 能不能格式化这一块；不能就提示原因，返回 null */
  private check(lines: readonly string[], block: FenceBlock): Stripped | null {
    const { lang } = parseInfo(block.info);
    if (!this.canFormat(lang)) {
      new Notice(t("formatUnsupported", { lang: langName(lang) || t("plainText") }));
      return null;
    }
    const body = canRewrite(block) ? blockBody(lines, block) : null;
    if (!body) this.say(canRewrite(block) ? "editUneven" : "editAmbiguous");
    else if (body.body.every((l) => !l.trim())) this.say("formatTidy");
    else return body;
    return null;
  }

  private async run(session: FormatSession, lang: string, rows: readonly string[], cursor: number | null): Promise<FormatResult | null> {
    const { signal } = session.controller;
    if (signal.aborted) return null;
    let wait: Notice | null = null;
    const timer = window.setTimeout(() => (wait = new Notice(t("formatPreparing"), 0)), SLOW_MS);
    const clear = () => {
      window.clearTimeout(timer);
      wait?.hide();
      wait = null;
    };
    signal.addEventListener("abort", clear, { once: true });
    try {
      return await session.provider.formatCode(lang, rows.join("\n"), { unit: detectUnit(rows, lang, editorUnit(this.app)), cursor, pause: () => new Promise((done) => window.setTimeout(done, 0)) });
    } finally {
      signal.removeEventListener("abort", clear);
      clear();
    }
  }

  private say(key: I18nKey): null {
    new Notice(t(key));
    return null;
  }

  /** 行号和代码块里显示的一致（startLineNumber / ln:27 的从那里数起） */
  private sayError(r: FormatResult & { ok: false }, block: FenceBlock): void {
    if (r.line === null) {
      new Notice(t("formatError", { message: r.message }), 8000);
      return;
    }
    const line = parseInfo(block.info).startLine + r.line - 1;
    const text = r.col === null ? t("formatErrorLine", { line, message: r.message }) : t("formatErrorAt", { line, col: r.col, message: r.message });
    new Notice(text, 8000);
  }
}

const pathOf = (view: EditorView): string => view.state.field(editorInfoField, false)?.file?.path ?? "";

/** 光标在去掉前缀的代码里的位置；不在内容里返回 null */
function cursorIn(line: number, ch: number, block: FenceBlock, s: Stripped): number | null {
  if (!inContent(block, line)) return null;
  const row = line - block.from;
  const col = s.blank[row] ? 0 : Math.max(ch - s.prefixes[row].length, 0);
  return s.body.slice(0, row).reduce((n, l) => n + l.length + 1, 0) + col;
}

/** 去掉公共头尾，只留不同的那一段（不切开一个字的两半） */
function diff(a: string, b: string): { from: number; to: number; insert: string } {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[i] === b[i]) i++;
  if (i > 0 && /[\uD800-\uDBFF]/.test(a[i - 1])) i--;
  let j = 0;
  while (j < max - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  if (j > 0 && /[\uDC00-\uDFFF]/.test(a[a.length - j])) j--;
  return { from: i, to: a.length - j, insert: b.slice(i, b.length - j) };
}
