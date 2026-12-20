import type { TitleInput } from "./title-input";

/**
 * 标题栏和行号的 DOM（只碰 DOM，不碰 Obsidian API；实时预览和阅读视图共用）。
 * 图标、复制由宿主传进来（Obsidian 侧用 setIcon、剪贴板）。
 */

export interface HeaderModel {
  /** 显示名；"" = 没写语言 */
  langName: string;
  title: string | null;
  /** 开头那行被一起换掉的缩进（列表里），按代码字体照原样画出来，和下面内容行的缩进一样宽 */
  indent?: string;
  /** 有折叠按钮（别的情况都有；留着以后阅读视图拿不到原文时关掉） */
  foldable?: boolean;
  /** 有格式化按钮（支持的语言才有） */
  formattable?: boolean;
  /** 现在收起着（整块或只露前几行） */
  folded?: boolean;
  /** 整块收起时标题后面的提示（「12 行」或兼容写法 fold:"说明" 的说明） */
  foldHint?: string | null;
}

export interface HeaderHooks {
  /** 往 el 里画一个图标（Obsidian 侧是 setIcon） */
  icon(el: HTMLElement, name: string): void;
  /** 复制代码，成功返回 true */
  copy(): Promise<boolean>;
  /** 点折叠按钮 */
  toggleFold?: () => void;
  /** 点格式化按钮 */
  format?: () => void;
  /** 点语言名；没有 = 不能改（PDF、认不准是原文哪一块） */
  pickLang?: () => void;
  suggestion?: { label: string; accept: () => void };
  /** 点标题、点「添加标题」 */
  editTitle?: () => void;
  /** 触屏：长按语言名（菜单里有换语言、添加标题） */
  menu?: (at: { x: number; y: number }) => void;
  /** 正在写标题：标题的位置换成输入框 */
  input?: TitleInput | null;
  text: { addTitle?: string; changeLang?: string; format?: string; plain: string; copy: string; copied: string; fold?: string; unfold?: string };
  /** 触屏：按钮一直显示 */
  touch: boolean;
  /** 鼠标在这个代码块上：按钮显示 */
  hover: boolean;
  /** 导出 PDF：不加按钮 */
  noActions?: boolean;
}

/** 标题栏：左边语言名 + 标题（整块收起时再加「12 行」），右边按钮：格式化、折叠、复制 */
export function renderHeader(doc: Document, m: HeaderModel, h: HeaderHooks): HTMLElement {
  const root = doc.createElement("span");
  root.className = "ggc-header" + (h.touch ? " is-touch" : "") + (h.hover ? " is-hover" : "") + (m.folded ? " is-folded" : "");
  // 手指按在标题栏上不出系统菜单、不选字（输入框里的不拦：粘贴要用，它自己不往外冒泡）
  if (h.touch) {
    root.addEventListener("contextmenu", swallow);
    longPress(root, null);
    noFocusWhilePressed(root);
  }
  if (m.indent) {
    const ind = root.appendChild(doc.createElement("span"));
    ind.className = "ggc-indent";
    ind.textContent = m.indent;
  }
  const lang = root.appendChild(doc.createElement("span"));
  lang.className = "ggc-lang" + (m.langName ? "" : " is-plain");
  lang.textContent = m.langName || h.text.plain;
  if (h.pickLang) {
    clickable(lang, h.pickLang);
    if (!h.touch) lang.setAttribute("aria-label", h.text.changeLang ?? "");
    if (h.touch && h.menu) longPress(lang, h.menu);
  }
  if (h.suggestion && !h.input && !h.noActions) {
    const suggestion = root.appendChild(doc.createElement("button"));
    suggestion.type = "button";
    suggestion.className = "ggc-suggestion";
    suggestion.textContent = h.suggestion.label;
    clickable(suggestion, h.suggestion.accept);
  }
  if (h.input) {
    root.classList.add("is-editing");
    root.appendChild(h.input.mount(doc));
  } else if (m.title) {
    const title = root.appendChild(doc.createElement("span"));
    title.className = "ggc-title";
    title.textContent = m.title;
    if (h.editTitle) clickable(title, h.editTitle);
  } else if (h.editTitle && !h.touch) {
    const add = root.appendChild(doc.createElement("span"));
    add.className = "ggc-title-add";
    add.textContent = h.text.addTitle ?? "";
    clickable(add, h.editTitle);
  }
  if (m.foldHint) {
    const hint = root.appendChild(doc.createElement("span"));
    hint.className = "ggc-fold-hint";
    hint.textContent = m.foldHint;
  }
  if (h.noActions) return root;
  const actions = root.appendChild(doc.createElement("span"));
  actions.className = "ggc-actions";
  // 鼠标在按钮上时藏起「添加标题」（不用 CSS 的 :has，审核会提示）
  if (!h.touch) {
    actions.addEventListener("mouseenter", () => root.classList.add("is-on-actions"));
    actions.addEventListener("mouseleave", () => root.classList.remove("is-on-actions"));
  }
  const button = (cls: string, label: string, icon: string, run: () => void) => {
    const el = actions.appendChild(doc.createElement("button"));
    el.className = `ggc-btn ${cls} clickable-icon`;
    el.type = "button";
    el.setAttribute("aria-label", label);
    h.icon(el, icon);
    // 按下时不抢编辑器焦点、不移动光标
    el.addEventListener("mousedown", (e) => e.preventDefault());
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      run();
    });
  };
  if (m.formattable && h.format) {
    actions.classList.add("has-format");
    root.classList.add("has-format");
    button("ggc-format", h.text.format ?? "", "wand-2", h.format);
  }
  if (m.foldable && h.toggleFold) button("ggc-fold", (m.folded ? h.text.unfold : h.text.fold) ?? "", m.folded ? "chevron-right" : "chevron-down", h.toggleFold);
  const copy = actions.appendChild(doc.createElement("button"));
  copy.className = "ggc-btn ggc-copy clickable-icon";
  copy.setAttribute("aria-label", h.text.copy);
  copy.type = "button";
  h.icon(copy, "copy");
  // 按下时不抢编辑器焦点、不移动光标
  copy.addEventListener("mousedown", (e) => e.preventDefault());
  let timer = 0;
  copy.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    void h.copy().then((ok) => {
      if (!ok) return;
      while (copy.firstChild) copy.removeChild(copy.firstChild);
      h.icon(copy, "check");
      copy.classList.add("is-copied");
      copy.setAttribute("aria-label", h.text.copied);
      const win = doc.defaultView;
      if (win) {
        win.clearTimeout(timer);
        timer = win.setTimeout(() => {
          while (copy.firstChild) copy.removeChild(copy.firstChild);
          h.icon(copy, "copy");
          copy.classList.remove("is-copied");
          copy.setAttribute("aria-label", h.text.copy);
        }, 1500);
      }
    });
  });
  return root;
}

function clickable(el: HTMLElement, run: () => void): void {
  el.classList.add("is-clickable");
  el.setAttribute("role", "button");
  // 按下时不抢编辑器焦点、不移动光标
  el.addEventListener("mousedown", (e) => e.preventDefault());
  el.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    run();
  });
}

/**
 * 按住多久算长按；手指挪开这么多就不算。要比安卓自己的长按（最短 400 毫秒）早，
 * 不然两个抢在一起，手机上菜单弹出来以后键盘跟着弹
 */
const PRESS_MS = 350;
const PRESS_MOVE = 10;

/** 长按：iOS 不发 contextmenu，自己计时；安卓两样都有，只认计时的。长按以后松手的那次点击不算（run 是 null 的只管这一条） */
function longPress(el: HTMLElement, run: ((at: { x: number; y: number }) => void) | null): void {
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  let timer = 0;
  let fired = false;
  let at = { x: 0, y: 0 };
  const stop = () => win.clearTimeout(timer);
  el.addEventListener("touchstart", (e) => {
    const p = e.touches[0];
    stop();
    fired = false;
    if (e.touches.length !== 1 || !p) return;
    at = { x: p.clientX, y: p.clientY };
    timer = win.setTimeout(() => {
      fired = true;
      run?.(at);
    }, PRESS_MS);
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    const p = e.touches[0];
    if (!p || Math.hypot(p.clientX - at.x, p.clientY - at.y) > PRESS_MOVE) stop();
  }, { passive: true });
  el.addEventListener("touchcancel", stop);
  el.addEventListener("touchend", (e) => {
    stop();
    if (fired) e.preventDefault();
    fired = false;
  });
}

/** 安卓长按会让标题栏外面的编辑器得到焦点，跟着弹出键盘：手指还按着的时候得到的焦点都退掉（本来就有焦点的不动） */
function noFocusWhilePressed(root: HTMLElement): void {
  const doc = root.ownerDocument;
  const drop = (e: FocusEvent) => {
    const el = e.target as HTMLElement | null;
    if (el?.contains(root)) el.blur();
  };
  const on = () => doc.addEventListener("focusin", drop);
  const off = () => doc.removeEventListener("focusin", drop);
  root.addEventListener("touchstart", on, { passive: true });
  root.addEventListener("touchend", off);
  root.addEventListener("touchcancel", off);
}

function swallow(e: Event): void {
  e.preventDefault();
  e.stopPropagation();
}

/** 行号：数字位数决定宽度类 ggc-w1…ggc-w6，同一个代码块里所有行宽度一样 */
export function renderLineNo(doc: Document, n: number, digits: number): HTMLElement {
  const el = doc.createElement("span");
  el.className = `ggc-ln ggc-w${Math.min(Math.max(digits, 1), 6)}`;
  el.textContent = String(n);
  el.setAttribute("aria-hidden", "true");
  return el;
}

/** 长代码底部那条：「展开全部（共 N 行）」或「收起」；indent 同标题栏（列表里的缩进照原样画） */
export function renderFoldBar(doc: Document, m: { text: string; expand: boolean; indent?: string }, h: { icon(el: HTMLElement, name: string): void; click(): void }): HTMLElement {
  const root = doc.createElement("span");
  root.className = "ggc-foldbar-wrap";
  if (m.indent) {
    const ind = root.appendChild(doc.createElement("span"));
    ind.className = "ggc-indent";
    ind.textContent = m.indent;
  }
  const bar = root.appendChild(doc.createElement("span"));
  bar.className = "ggc-foldbar " + (m.expand ? "is-expand" : "is-collapse");
  bar.setAttribute("role", "button");
  bar.tabIndex = -1;
  const icon = bar.appendChild(doc.createElement("span"));
  icon.className = "ggc-foldbar-icon";
  h.icon(icon, m.expand ? "chevrons-down" : "chevrons-up");
  bar.appendChild(doc.createElement("span")).textContent = m.text;
  bar.addEventListener("mousedown", (e) => e.preventDefault());
  bar.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    h.click();
  });
  return root;
}
