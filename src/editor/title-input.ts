/**
 * 标题输入框（只碰 DOM）：标题栏重画时在新的 DOM 里接着写，字、光标都还在。
 * 回车 / 失焦保存，Esc 取消；输入框不见了（滚出屏幕、切换视图、这一段被重新渲染）也算写完，交给宿主保存，不丢字。
 */
export type TitleEnd = "enter" | "esc" | "blur";

/** 多久看一次输入框还在不在 */
const WATCH_MS = 150;

export class TitleInput {
  draft: string;
  private el: HTMLInputElement | null = null;
  private timer = 0;
  private closed = false;

  constructor(
    readonly initial: string,
    private readonly label: string,
    private readonly end: (how: TitleEnd) => void,
  ) {
    this.draft = initial;
  }

  get element(): HTMLInputElement | null {
    return this.el;
  }

  /** 画一个输入框出来；再画一次就换成新的，接着写 */
  mount(doc: Document): HTMLInputElement {
    const old = this.el;
    const sel: [number, number] = old ? [old.selectionStart ?? this.draft.length, old.selectionEnd ?? this.draft.length] : [0, this.draft.length];
    const el = doc.createElement("input");
    this.el = el;
    el.type = "text";
    el.className = "ggc-title-input";
    el.value = this.draft;
    // 不加 aria-label：Obsidian 会拿它弹提示，挡住下面的代码；placeholder 也能读屏
    el.placeholder = this.label;
    el.spellcheck = false;
    el.setSelectionRange(...sel);
    el.addEventListener("input", () => (this.draft = el.value));
    el.addEventListener("keydown", (e) => {
      // 输入法组字中的回车、Esc 归输入法，这时 keyCode 是 229（WebKit 上确认组字的那次回车 isComposing 已经是 false，只能看 229）。
      // 安卓键盘打英文也算组字，但它的回车键发的是 13：是真的回车，直接存
      const code = e.keyCode;
      if (code === 229 || (e.isComposing && code !== 13)) return;
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      this.finish(e.key === "Enter" ? "enter" : "esc");
    });
    // 编辑器、canvas 不管输入框里的事
    for (const type of ["keydown", "keyup", "keypress", "mousedown", "mouseup", "click", "dblclick", "pointerdown", "touchstart", "contextmenu", "paste", "copy", "cut", "beforeinput", "input", "compositionstart", "compositionupdate", "compositionend"]) {
      el.addEventListener(type, (e) => e.stopPropagation());
    }
    el.addEventListener("blur", () => {
      doc.defaultView?.setTimeout(() => {
        // 标题栏重画换了新的输入框、切到别的应用：都还在写
        if (this.el !== el || !el.isConnected || doc.activeElement === el || !doc.hasFocus()) return;
        this.finish("blur");
      }, 0);
    });
    if (old) queueMicrotask(() => this.focus());
    else this.watch(doc);
    return el;
  }

  /** 挂到页面上以后调 */
  focus(): void {
    if (!this.closed && this.el?.isConnected) this.el.focus({ preventScroll: true });
  }

  close(): void {
    this.closed = true;
    window.clearInterval(this.timer);
  }

  private finish(how: TitleEnd): void {
    if (!this.closed) this.end(how);
  }

  private watch(doc: Document): void {
    let seen = false;
    let room = 0;
    this.timer = window.setInterval(() => {
      const on = !!this.el?.isConnected && this.el.getClientRects().length > 0;
      // 手机：软键盘弹出来，能看的地方变矮了，输入框可能被挡住，滚到看得见的地方
      const box = on ? (this.el?.closest(".cm-scroller, .markdown-preview-view")?.clientHeight ?? 0) : room;
      if (box < room) this.el?.scrollIntoView({ block: "nearest" });
      room = box;
      if (on) seen = true;
      else if (seen || !doc.defaultView) this.finish("blur");
      else seen = true;
    }, WATCH_MS);
  }
}
