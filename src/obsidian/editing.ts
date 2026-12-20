/**
 * 编辑增强（规划 F5、4.6）：回车、右括号、退格、Tab / Shift+Tab、Cmd+A、粘贴、切换行注释。
 * 每次都先认准：开关开着、不在输入法组字、vim 不在普通模式、光标都在代码块内容行里、代码块的范围没有歧义、前缀整齐。
 * 认不准时，按键和粘贴交还原生（不弹提示）；注释、缩进这种明确的命令才提示，并且不改内容。
 */
import { type App, type Command, type Editor, type MarkdownFileInfo, type MarkdownView, Notice, type Plugin } from "obsidian";
import { EditorSelection, type Extension, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { locateAll, type Located, type Plan, planBackspace, planClose, planComment, planEnter, planOutdent, planPaste, planSelectAll, planTab, type Refusal, type UnitOf } from "../core/edit";
import { detectUnit } from "../core/indent";
import { langName } from "../core/lang";
import { keepsBlocks, offset, planTransaction, scan, selsOf } from "../editor/apply";
import { type I18nKey, t } from "../editor/i18n";

const COMMENT_COMMAND = "editor:toggle-comments";
type Ctx = MarkdownView | MarkdownFileInfo;

/** vim 在普通 / 可视 / 替换模式（按键归 vim）。读的是 CM5 适配层的内部字段，读不到就当没开 vim */
export function vimOwnsKeys(view: EditorView): boolean {
  const vim = (view as unknown as { cm?: { state?: { vim?: { insertMode?: boolean; mode?: string } | null } } }).cm?.state?.vim;
  if (!vim) return false;
  return vim.insertMode === false || vim.mode === "replace";
}

export class Editing {
  /** 粘贴是不是「粘贴为纯文本」（Cmd+Shift+V）：粘贴事件里看不出来，按键时记一下 */
  private plainAt = -Infinity;
  private restoreCommand: (() => void) | null = null;

  constructor(
    private readonly app: App,
    private readonly enabled: () => boolean,
  ) {}

  register(plugin: Plugin): void {
    plugin.registerEditorExtension(this.extension());
    plugin.registerEvent(this.app.workspace.on("editor-paste", (e, editor) => this.onPaste(e, editor)));
    this.wrapCommentCommand();
    plugin.addCommand({ id: "indent-code", name: t("cmdIndent"), editorCheckCallback: (checking, editor) => this.command(checking, editor, planTab, "input.indent") });
    plugin.addCommand({ id: "outdent-code", name: t("cmdOutdent"), editorCheckCallback: (checking, editor) => this.command(checking, editor, planOutdent, "delete.dedent") });
  }

  unload(): void {
    this.restoreCommand?.();
    this.restoreCommand = null;
  }

  private extension(): Extension {
    return [
      Prec.high(
        keymap.of([
          { key: "Enter", run: (v) => this.key(v, (s) => planEnter(s, this.unitOf), "input") },
          { key: "Backspace", run: (v) => this.key(v, (s) => planBackspace(s, this.unitOf), "delete.backward") },
          { key: "Tab", run: (v) => this.key(v, (s) => planTab(s, this.unitOf), "input.indent") },
          { key: "Shift-Tab", run: (v) => this.key(v, (s) => planOutdent(s, this.unitOf), "delete.dedent") },
          { key: "Mod-a", run: (v) => this.selectAll(v) },
        ]),
      ),
      Prec.high(
        EditorView.inputHandler.of((v, from, to, text) => {
          if (text !== "}" && text !== "]" && text !== ")") return false;
          const main = v.state.selection.main;
          if (from !== main.from || to !== main.to) return false;
          return this.key(v, (s) => planClose(s, text), "input.type");
        }),
      ),
      Prec.highest(
        EditorView.domEventHandlers({
          keydown: (e) => {
            if (e.code === "KeyV" || e.key.toLowerCase() === "v") this.plainAt = e.shiftKey && (e.metaKey || e.ctrlKey) ? performance.now() : -Infinity;
            return false;
          },
        }),
      ),
    ];
  }

  /** 缩进单位：代码块自己的写法 → 语言惯例 → Obsidian 的缩进设置 */
  private readonly unitOf: UnitOf = (rows, lang) => detectUnit(rows, lang, editorUnit(this.app));

  /** 这时候该不该管按键 */
  private active(view: EditorView): boolean {
    return this.enabled() && !view.state.readOnly && !view.composing && !view.compositionStarted && !vimOwnsKeys(view);
  }

  private locate(view: EditorView): Located | Refusal {
    const { lines, blocks } = scan(view.state.doc);
    return blocks.length ? locateAll(lines, blocks, selsOf(view.state)) : "outside";
  }

  /** 改之前在新文档上核对一遍，代码块走样就不改 */
  private apply(view: EditorView, plan: Plan, userEvent: string): boolean {
    if (!plan.edits.length) return true;
    const tr = planTransaction(view.state, plan, userEvent);
    if (!keepsBlocks(tr)) return false;
    view.dispatch(tr);
    return true;
  }

  /** 普通按键：不归我们管或认不准，返回 false 交还原生 */
  private key(view: EditorView, plan: (s: Located) => Plan | null, userEvent: string): boolean {
    if (!this.active(view)) return false;
    const spots = this.locate(view);
    if (typeof spots === "string") return false;
    const p = plan(spots);
    return p !== null && this.apply(view, p, userEvent);
  }

  private selectAll(view: EditorView): boolean {
    if (!this.enabled() || vimOwnsKeys(view) || view.composing) return false;
    const { state } = view;
    const { lines, blocks } = scan(state.doc);
    const sel = planSelectAll(lines, blocks, selsOf(state));
    if (!sel) return false;
    view.dispatch({ selection: EditorSelection.single(offset(state.doc, sel.anchor), offset(state.doc, sel.head)), userEvent: "select" });
    return true;
  }

  private onPaste(e: ClipboardEvent, editor: Editor): void {
    const plain = performance.now() - this.plainAt < 1000;
    this.plainAt = -Infinity;
    const data = e.clipboardData;
    const view = viewOf(editor);
    if (e.defaultPrevented || !data || data.files.length || !view) return;
    const text = data.getData("text/plain");
    if (!/[\r\n]/.test(text)) return;
    if (this.key(view, (s) => planPaste(s, text, !plain), "input.paste")) e.preventDefault();
  }

  // ---------- 明确的命令：认不准时提示 ----------

  private refuse(why: "mismatch" | "uneven"): void {
    new Notice(t(why === "mismatch" ? "editAmbiguous" : "editUneven"));
  }

  /** 缩进 / 取消缩进命令（手机工具栏用）：光标在代码块内容里才有 */
  private command(checking: boolean, editor: Editor, plan: (s: Located, unitOf: UnitOf) => Plan | null, userEvent: string): boolean {
    const view = viewOf(editor);
    if (!view || !this.enabled() || view.state.readOnly) return false;
    const spots = this.locate(view);
    if (spots === "outside") return false;
    if (checking) return true;
    if (typeof spots === "string") {
      this.refuse(spots);
      return true;
    }
    const p = plan(spots, this.unitOf);
    if (p && !this.apply(view, p, userEvent)) new Notice(t("editWouldBreak"));
    return true;
  }

  /** 切换行注释；返回 false = 不归我们管（调回 Obsidian 原来的） */
  private toggleComment(editor: Editor): boolean {
    const view = viewOf(editor);
    if (!view || !this.enabled() || view.state.readOnly) return false;
    const spots = this.locate(view);
    if (spots === "outside") return false;
    if (typeof spots === "string") {
      this.refuse(spots);
      return true;
    }
    const p = planComment(spots);
    if (p && "error" in p) {
      const key: I18nKey = p.error === "unknown" ? "commentUnknown" : "commentNested";
      new Notice(t(key, { lang: langName(p.lang) || t("plainText") }));
    } else if (p && !this.apply(view, p, "input.comment")) {
      new Notice(t("editWouldBreak"));
    }
    return true;
  }

  /**
   * Cmd+/ 只能从命令这里接（第 0 步 V4，主人定）：换掉「切换注释」的 editorCallback，不归我们管就调回原函数。
   * 卸载时放回；之后又有别人包了一层的，不动它，我们这层直接透传。
   */
  private wrapCommentCommand(): void {
    const commands = (this.app as unknown as { commands?: { commands?: Record<string, Command | undefined> } }).commands?.commands;
    const cmd = commands?.[COMMENT_COMMAND];
    const original = cmd?.editorCallback;
    if (!cmd || !original) return;
    let live = true;
    const wrapped = (editor: Editor, ctx: Ctx): void => {
      if (live && this.toggleComment(editor)) return;
      original.call(cmd, editor, ctx);
    };
    cmd.editorCallback = wrapped;
    this.restoreCommand = () => {
      live = false;
      if (cmd.editorCallback === wrapped) cmd.editorCallback = original;
    };
  }
}

/** Obsidian 的缩进设置：tab 或几个空格 */
export function editorUnit(app: App): string {
  const vault = app.vault as unknown as { getConfig?: (key: string) => unknown };
  if (vault.getConfig?.("useTab") !== false) return "\t";
  const n = vault.getConfig?.("tabSize");
  return " ".repeat(typeof n === "number" && n >= 1 && n <= 16 ? Math.floor(n) : 4);
}

export function viewOf(editor: Editor): EditorView | null {
  return (editor as unknown as { cm?: EditorView }).cm ?? null;
}
