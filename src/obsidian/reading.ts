/**
 * 阅读视图、嵌入、悬停预览、canvas 卡片、实时预览里的 callout 挂件、导出 PDF：后处理器拿到的 pre > code 加标题栏、
 * 行号、行高亮、折叠（规划 4.4）。只改这一个 pre，原来的节点都留着，关外观 / 停用插件时原样放回。
 *
 * - 参数（标题、行高亮、折叠…）不在渲染结果里：按 section 的行范围、语言和代码文字找回原文那一块（core/locate）。
 *   section 为 null（导出 PDF、实时预览的 callout）时整篇反查，认不准就只显示语言；
 * - 高亮是异步的：写了语言的等 code 加上 is-loaded 再拆行（有兜底时限），没写语言的不会高亮、马上拆；
 * - 只改参数时 Obsidian 不重新渲染：笔记变了以后核对正在显示的阅读视图，旧了就 rerender；藏着的等显示出来再核对；
 * - 折叠状态和实时预览共用编辑器里的那一份，编辑器里还没有这篇内容时先记在 pending 里。
 */
import { type App, debounce, type MarkdownPostProcessorContext, MarkdownView, Notice, type Plugin, TFile } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { describeInfo, diffClass, isOtherLang } from "../core/blocks";
import { barTarget, defaultFold, foldPlan, type FoldState, isLong, toggleFold } from "../core/fold";
import { canHighlight, highlightLanguage } from "../core/highlight";
import { canRewrite } from "../core/fence";
import { parseInfo } from "../core/info";
import { langName } from "../core/lang";
import { suggestLanguage } from "../core/suggest-lang";
import { blockKey, type DocBlock, docBlocks, findInSection, findUnique, infoChanged } from "../core/locate";
import { renderFoldBar, renderHeader } from "../editor/header";
import { t } from "../editor/i18n";
import { markWords, splitLines } from "../editor/split-lines";
import { viewOf } from "./editing";
import type { EditTarget } from "./header-edit";
import type { TitleInput } from "../editor/title-input";
import { markdownViews, sourceFor } from "./sources";
import { type BlockSource, type ErrorRow, FLASH_MS, type Formatting } from "./format";
import type { LiveFolds, LiveHost } from "./live-preview";

/** 等高亮的时限：过了还没有 is-loaded 就按没有高亮的拆行，高亮后来到了会再拆一次 */
const HIGHLIGHT_WAIT = 1000;

/** 原文里对应的那一块；unsure = 认不准，只显示语言；native = 不是围栏代码块（缩进代码、HTML 里的 pre），不碰 */
type Found = DocBlock | "unsure" | "native";

const langWord = (code: HTMLElement) => /(?:^|\s)language-(\S+)/.exec(code.className)?.[1] ?? "";
const rowsOf = (text: string) => (text === "" ? 0 : text.replace(/\n$/, "").split("\n").length);

export class ReadingBlocks {
  /** 处理过的代码块（外观关着的也记，打开时直接补上） */
  private readonly decos = new WeakMap<Element, BlockDeco>();
  /** 编辑器里还没有这篇内容（直接用阅读视图打开的）时的折叠状态，切到实时预览时交给编辑器 */
  private readonly pending = new WeakMap<MarkdownView, { path: string; map: Map<string, FoldState> }>();
  /** 插件启用前就渲染好、当时藏着的阅读视图：显示出来时重画一次 */
  private readonly undrawn = new WeakSet<MarkdownView>();
  off = false;

  constructor(
    readonly app: App,
    readonly host: LiveHost,
    private readonly folds: LiveFolds,
    readonly formatting: Formatting,
  ) {}

  register(plugin: Plugin): void {
    plugin.registerMarkdownPostProcessor((el, ctx) => this.process(el, ctx));
    const { workspace, vault } = this.app;
    const watched = new WeakSet<Element>();
    // 阅读视图 / 编辑器从藏着变成显示时尺寸会变，回调在画到屏幕之前：切换模式时折叠状态不会闪一下旧的
    const ro = new ResizeObserver(() => this.check());
    plugin.register(() => ro.disconnect());
    const watch = () => {
      for (const v of this.views()) {
        for (const el of Array.from(v.contentEl.children)) {
          if (watched.has(el)) continue;
          watched.add(el);
          ro.observe(el);
        }
      }
    };
    const later = debounce(() => this.check(), 200, true);
    const now = () => {
      watch();
      this.check();
      later();
    };
    plugin.registerEvent(workspace.on("layout-change", now));
    plugin.registerEvent(workspace.on("active-leaf-change", now));
    plugin.registerEvent(
      workspace.on("file-open", () => {
        // 标签页换了笔记：关掉再打开要回到默认
        for (const v of this.views()) if (this.pending.get(v)?.path !== v.file?.path) this.pending.delete(v);
        now();
      }),
    );
    const changed = new Set<string>();
    const settle = debounce(() => {
      this.check();
      const paths = [...changed];
      changed.clear();
      for (const p of paths) void this.updateLoose(p);
    }, 200, true);
    plugin.registerEvent(
      vault.on("modify", (f) => {
        changed.add(f.path);
        settle();
      }),
    );
    // 中途启用：已经渲染好的没经过我们的后处理器（开机时插件先加载、笔记后渲染，不用管）
    if (workspace.layoutReady) {
      for (const v of this.views()) {
        if (this.shown(v)) v.previewMode.rerender(true);
        else this.undrawn.add(v);
      }
    }
    workspace.onLayoutReady(watch);
  }

  /** 设置变了：能直接改的当场改；外观开关切换时正在显示的阅读视图再整篇重画 */
  refresh(redraw: boolean): void {
    for (const d of this.all()) void d.refresh();
    if (redraw) this.redrawShown();
  }

  /** 停用插件：全部还原成原生的样子，正在显示的阅读视图重画 */
  unload(): void {
    this.off = true;
    for (const d of this.all()) d.restore();
    this.redrawShown();
  }

  private redrawShown(): void {
    for (const v of this.views()) if (this.shown(v)) v.previewMode.rerender(true);
  }

  private shown(v: MarkdownView): boolean {
    return v.getMode() === "preview" && v.previewMode.containerEl.isShown();
  }

  views(): MarkdownView[] {
    return markdownViews(this.app);
  }

  private within(roots: Iterable<Element>): Set<BlockDeco> {
    const out = new Set<BlockDeco>();
    for (const r of roots) {
      for (const pre of Array.from(r.querySelectorAll("pre"))) {
        const d = this.decos.get(pre);
        if (d) out.add(d);
      }
    }
    return out;
  }

  /** 一个阅读视图里的代码块，包括滚出屏幕、暂时不在页面上的段落 */
  private inView(v: MarkdownView): Set<BlockDeco> {
    const r = (v.previewMode as unknown as { renderer?: { sections?: { el?: HTMLElement }[] } }).renderer;
    const els = (r?.sections ?? []).map((s) => s.el).filter((e): e is HTMLElement => !!e);
    return this.within([v.previewMode.containerEl, ...els]);
  }

  private all(): Set<BlockDeco> {
    const docs = new Set<Document>([activeDocument]);
    this.app.workspace.iterateAllLeaves((l) => docs.add(l.view.containerEl.ownerDocument));
    const out = this.within([...docs].map((d) => d.body));
    for (const v of this.views()) for (const d of this.inView(v)) out.add(d);
    return out;
  }

  /** 后处理器：导出 PDF 和没有 section 的要读原文，返回 Promise（导出会等它） */
  private process(el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> | void {
    if (this.off) return;
    const seen = new Map<string, number>();
    const jobs: Promise<void>[] = [];
    const print = !!el.closest(".print");
    for (const code of Array.from(el.querySelectorAll<HTMLElement>("pre > code"))) {
      const pre = code.parentElement;
      if (!pre || this.decos.has(pre)) continue;
      const key = blockKey(langWord(code), code.textContent ?? "");
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      // 别人的语言：后处理器也会先拿到一次原始的 pre > code，随后才被它们换掉
      if (isOtherLang(langWord(code), this.host.registered())) continue;
      const d = new BlockDeco(this, el, ctx, pre, code, key, nth, print);
      this.decos.set(pre, d);
      const job = d.start();
      if (job) jobs.push(job);
    }
    if (jobs.length) return Promise.all(jobs).then(() => undefined);
  }

  /** 笔记现在的内容：打开着的用视图里的（可能还没存盘），否则读文件 */
  text(path: string): string | Promise<string | null> {
    if (!path) return Promise.resolve(null);
    const v = this.views().find((x) => x.file?.path === path);
    if (v) return v.getViewData();
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? this.app.vault.cachedRead(f).catch(() => null) : Promise.resolve(null);
  }

  /** 核对：正在显示的阅读视图参数旧了就重画，没旧就跟上折叠状态；切到编辑器的把折叠状态交过去 */
  check(): void {
    if (this.off) return;
    for (const v of this.views()) {
      if (v.getMode() !== "preview") {
        this.handOver(v);
        continue;
      }
      // 正在写标题的先不重画，写完再核对一次
      if (!this.shown(v) || this.host.edits.editingIn(v.containerEl)) continue;
      if (this.undrawn.delete(v)) {
        v.previewMode.rerender(true);
        continue;
      }
      const decos = [...this.inView(v)];
      const text = v.getViewData();
      if (decos.some((d) => !d.embedded() && d.outdated(text))) {
        v.previewMode.rerender(true);
        continue;
      }
      for (const d of decos) d.syncFold();
      void this.checkEmbeds(v, decos);
    }
  }

  /** 阅读视图里嵌入的别的笔记，参数变了也重画 */
  private async checkEmbeds(v: MarkdownView, all: BlockDeco[]): Promise<void> {
    const decos = all.filter((d) => d.embedded());
    const paths = new Set(decos.map((d) => d.ctx.sourcePath).filter((p) => p));
    for (const p of paths) {
      const text = await this.text(p);
      if (this.off || !this.shown(v) || this.host.edits.editingIn(v.containerEl)) return;
      if (decos.some((d) => d.ctx.sourcePath === p && d.pre.isConnected && d.outdated(text))) {
        v.previewMode.rerender(true);
        return;
      }
    }
  }

  /** 不在阅读视图里的（实时预览里的嵌入、悬停预览、canvas 文件卡片）没有整篇重画可用：直接改这几块 */
  private async updateLoose(path: string): Promise<void> {
    const text = await this.text(path);
    if (text === null || this.off) return;
    const main = new Set<BlockDeco>();
    for (const v of this.views()) if (v.getMode() === "preview") for (const d of this.inView(v)) main.add(d);
    for (const d of this.all()) if (!main.has(d) && d.ctx.sourcePath === path && d.outdated(text)) d.update(text);
  }

  // ---------- 折叠状态 ----------

  /** 这一块是哪个标签页正文里的；嵌入、悬停预览、canvas 里的返回 null（状态只留在这一块自己身上） */
  ownerOf(pre: HTMLElement): MarkdownView | null {
    if (pre.closest(".markdown-embed, .internal-embed, .hover-popover, .canvas-node")) return null;
    return this.views().find((v) => v.containerEl.contains(pre)) ?? null;
  }

  /** 渲染出来的这一块原文存在哪里：标签页的笔记、嵌入的那篇、canvas 文字卡片；不知道就返回 null */
  sourceOf(pre: HTMLElement, sourcePath: string): BlockSource | null {
    return sourceFor(this.app, pre, this.ownerOf(pre)?.file?.path ?? sourcePath);
  }

  /** 编辑器里是不是就是这篇内容（直接用阅读视图打开时编辑器可能还是空的） */
  private editorFor(v: MarkdownView, b: DocBlock): EditorView | null {
    const cm = (v.editor as unknown as { cm?: EditorView }).cm;
    const doc = cm?.state.doc;
    return cm && doc && doc.lines === b.total && doc.line(b.block.open + 1).text === b.head ? cm : null;
  }

  private static id(b: DocBlock): string {
    return b.ordinal + "\n" + b.key;
  }

  foldOf(v: MarkdownView, b: DocBlock): FoldState | undefined {
    const cm = this.editorFor(v, b);
    const p = this.pending.get(v);
    return (cm ? this.folds.get(cm.state, b.block.open) : undefined) ?? (p && p.path === v.file?.path ? p.map.get(ReadingBlocks.id(b)) : undefined);
  }

  setFold(v: MarkdownView, b: DocBlock, next: FoldState): void {
    const cm = this.editorFor(v, b);
    if (cm) {
      this.folds.set(cm, b.block.open, next);
      this.pending.get(v)?.map.delete(ReadingBlocks.id(b));
      return;
    }
    const path = v.file?.path ?? "";
    let p = this.pending.get(v);
    if (!p || p.path !== path) this.pending.set(v, (p = { path, map: new Map() }));
    p.map.set(ReadingBlocks.id(b), next);
  }

  /** 切到编辑器了：先前记下的折叠状态交给它 */
  private handOver(v: MarkdownView): void {
    const p = this.pending.get(v);
    if (!p || p.path !== v.file?.path) return;
    for (const b of docBlocks(v.getViewData())) {
      const st = p.map.get(ReadingBlocks.id(b));
      const cm = st && this.editorFor(v, b);
      if (!cm) continue;
      this.folds.set(cm, b.block.open, st);
      p.map.delete(ReadingBlocks.id(b));
    }
  }
}

/** 一个代码块 */
class BlockDeco {
  private readonly lang: string;
  private readonly text: string;
  private readonly rows: number;
  private suggested: string | null | undefined;
  private found: Found = "unsure";
  /** 找到的不止一处、只是参数都一样：参数能用，但说不准是哪一处，折叠状态不和标签页共用 */
  private shared = false;
  private state: FoldState | null = null;
  private header: HTMLElement | null = null;
  /** 正在写标题 */
  private input: TitleInput | null = null;
  private bar: HTMLElement | null = null;
  /** 拆行前 code 里的节点；null = 现在没拆 */
  private kept: Node[] | null = null;
  private ready: boolean;
  private readonly observer: MutationObserver;

  constructor(
    private readonly owner: ReadingBlocks,
    private readonly el: HTMLElement,
    readonly ctx: MarkdownPostProcessorContext,
    readonly pre: HTMLElement,
    private readonly code: HTMLElement,
    private readonly key: string,
    private readonly nth: number,
    private readonly print: boolean,
  ) {
    this.lang = langWord(code);
    this.text = code.textContent ?? "";
    this.rows = rowsOf(this.text);
    // 没写语言的不会高亮；导出时不等（后面高亮到了再拆一次）
    this.ready = print || !this.lang || code.hasClass("is-loaded");
    this.observer = new MutationObserver(() => this.highlighted());
  }

  start(): Promise<void> | void {
    this.observer.observe(this.code, { attributes: true, attributeFilter: ["class"], childList: true });
    if (!this.ready) {
      window.setTimeout(() => {
        if (this.ready) return;
        this.ready = true;
        this.draw();
      }, HIGHLIGHT_WAIT);
    }
    // 后处理器运行时还没挂到页面上，不知道在哪个标签页里：挂上以后再对一次折叠状态
    window.requestAnimationFrame(() => this.settle());
    window.setTimeout(() => this.settle(), 300);
    const s = this.section();
    if (s) {
      this.found = s;
      return this.refresh();
    }
    const text = this.owner.text(this.ctx.sourcePath);
    if (typeof text === "string") {
      this.found = this.search(text);
      return this.refresh();
    }
    return text.then((x) => {
      this.found = x === null ? "unsure" : this.search(x);
      return this.refresh();
    });
  }

  private colorLang(): string | null {
    const { host, off } = this.owner;
    if (off || !host.settings().appearance || !host.settings().shiki || this.found === "native") return null;
    const b = this.block();
    const word = b ? parseInfo(b.info).lang : this.lang;
    return isOtherLang(word, host.registered()) ? null : highlightLanguage(word);
  }

  refresh(): Promise<void> | void {
    this.draw();
    const lang = this.colorLang();
    const service = this.owner.host.highlighting;
    if (!lang || service.loaded(lang) || !canHighlight(this.text)) return;
    const done = service.load(lang).then((loaded) => {
      if (loaded && !this.input && this.colorLang() === lang) this.draw();
    });
    if (this.print) return done;
  }

  /** 按 section 的行范围找；没有 section 返回 null */
  private section(): Found | null {
    const info = this.ctx.getSectionInfo(this.el);
    if (!info) return null;
    return findInSection(docBlocks(info.text), info.lineStart, info.lineEnd, this.key, this.nth) ?? (this.lang ? "unsure" : "native");
  }

  /** 整篇反查 */
  private search(text: string): Found {
    const hit = findUnique(docBlocks(text), this.key);
    if (hit === "none") return this.lang ? "unsure" : "native";
    if (hit !== "many") return hit;
    // 多处一样：这几处连标题和参数都一样时用哪处都对（导出 PDF 也是，2026-12-17 主人定）；参数不一样就只显示语言
    const same = docBlocks(text).filter((b) => b.key === this.key);
    if (same.some((b) => b.info !== same[0].info)) return "unsure";
    this.shared = true;
    return same[0];
  }

  /** 在嵌入里（参数按被嵌入的那篇看） */
  embedded(): boolean {
    return this.pre.closest(".markdown-embed, .internal-embed") !== null;
  }

  private block(): DocBlock | null {
    return typeof this.found === "string" ? null : this.found;
  }

  /** 参数变了没有（text = 笔记现在的内容） */
  outdated(text: string | null): boolean {
    const b = this.block();
    return text !== null && !this.print && b !== null && infoChanged(docBlocks(text), this.key, b.ordinal, b.info);
  }

  update(text: string): void {
    const b = this.block();
    const now = b && docBlocks(text).find((x) => x.key === this.key && x.ordinal === b.ordinal);
    if (!now) return;
    this.found = now;
    this.draw();
  }

  /** 高亮好了（或者高亮把我们拆好的行换掉了）：重新拆 */
  private highlighted(): void {
    if (!this.ready && !this.code.hasClass("is-loaded")) return;
    const intact = this.kept !== null && (this.rows === 0 || this.code.firstElementChild?.hasClass("ggc-line") === true);
    if (this.ready && (intact || this.kept === null)) return;
    this.ready = true;
    if (!intact) this.kept = null;
    this.draw();
  }

  private foldInput(fold: "fold" | "open" | null, limit: number) {
    return { fold, rows: this.rows, limit, from: 0, close: this.rows, end: this.rows };
  }

  /** 原文：在标签页正文里的用那个标签页的内容（实时预览的 callout 挂件连 sourcePath 都没有），否则按 sourcePath */
  private source(): string | Promise<string | null> {
    return this.owner.ownerOf(this.pre)?.getViewData() ?? this.owner.text(this.ctx.sourcePath);
  }

  /** 挂到页面上以后：先前找不到原文的再找一次，再对上标签页里的折叠状态 */
  private settle(): void {
    if (this.print) return;
    if (this.found === "unsure" && !this.ctx.getSectionInfo(this.el)) {
      const text = this.source();
      const hit = typeof text === "string" ? this.search(text) : "unsure";
      if (hit !== "unsure") {
        this.found = hit;
        this.draw();
      }
    }
    this.syncFold();
  }

  /** 标签页里的折叠状态变了（比如在实时预览里点过）：跟上 */
  syncFold(): void {
    if (this.print || !this.header) return;
    const v = this.shared ? null : this.owner.ownerOf(this.pre);
    const b = v && this.current();
    if (!v || !b) return;
    const st = this.owner.foldOf(v, b) ?? null;
    if (st === this.state) return;
    this.state = st;
    this.draw();
  }

  /** 这一块现在在原文里的位置：上面插了行也是新的行号 */
  private current(): DocBlock | null {
    const b = this.block();
    if (!b) return null;
    const s = this.section();
    if (s && typeof s !== "string") return s;
    const text = this.source();
    if (typeof text !== "string") return b;
    return docBlocks(text).find((x) => x.key === this.key && x.ordinal === b.ordinal) ?? b;
  }

  private setFold(next: FoldState): void {
    this.state = next;
    const v = this.shared ? null : this.owner.ownerOf(this.pre);
    const b = v && this.current();
    if (v && b) this.owner.setFold(v, b, next);
    this.draw();
  }

  /** 格式化按钮：实时预览里的 callout 改编辑器（能 Cmd+Z），别的按原文写回文件 */
  private async format(): Promise<void> {
    const signal = this.owner.formatting.signal;
    if (!signal) return;
    await this.owner.host.edits.flush();
    if (signal.aborted || !this.pre.isConnected) return;
    const b = this.current();
    if (!b) return;
    const v = this.owner.ownerOf(this.pre);
    const cm = v && v.getMode() !== "preview" ? viewOf(v.editor) : null;
    let row: ErrorRow;
    if (cm) {
      // 几处一模一样的认不准是哪一处，和写文件的规矩一样
      if (this.shared) {
        new Notice(t("formatMany"));
        return;
      }
      row = await this.owner.formatting.inEditor(cm, b.block.open);
    } else {
      const source = this.owner.sourceOf(this.pre, this.ctx.sourcePath);
      if (!source) {
        new Notice(t("formatMissing"));
        return;
      }
      row = await this.owner.formatting.inSource(source, b.raw, this);
    }
    if (row !== null && !signal.aborted) this.flash(row);
  }

  /** 改语言、改标题改的是哪里（和格式化一样分编辑器、文件两条路） */
  private target(): EditTarget | null {
    const b = this.current();
    if (!b) return null;
    const { edits } = this.owner.host;
    const v = this.owner.ownerOf(this.pre);
    const cm = v && v.getMode() !== "preview" ? viewOf(v.editor) : null;
    const source = cm ? null : this.owner.sourceOf(this.pre, this.ctx.sourcePath);
    if (this.shared || !(cm ?? source)) {
      new Notice(t(this.shared ? "formatMany" : "formatMissing"));
      return null;
    }
    return cm ? edits.inEditor(cm, b.block.open) : source && edits.inSource(source, b.raw);
  }

  private async pickLang(): Promise<void> {
    const { edits } = this.owner.host;
    await edits.flush();
    await edits.lang(this.target());
  }

  private editTitle(): void {
    this.owner.host.edits.title(
      () => this.target(),
      (input, target) => {
        target.hold?.(null);
        this.input = input;
        this.draw();
      },
      (saved) => {
        this.input = null;
        this.draw();
        void this.saved(saved);
      },
      null,
    );
  }

  /** 写完标题：代码没变 Obsidian 不重新渲染，当场换上新的；期间攒着没重画的也核对一遍 */
  private async saved(saved: boolean): Promise<void> {
    if (saved) {
      const text = await (this.owner.sourceOf(this.pre, this.ctx.sourcePath)?.read() ?? null);
      if (text !== null && this.pre.isConnected) this.update(text);
    }
    this.owner.check();
  }

  /** 语法错误的那一行闪一下红底；收起着的先展开 */
  private flash(row: number): void {
    if (this.code.querySelector(".ggc-cut") || this.pre.hasClass("is-full")) this.setFold("open");
    const line = this.code.querySelectorAll<HTMLElement>(":scope > .ggc-line")[row];
    if (!line) return;
    line.addClass("ggc-error-line");
    line.scrollIntoView({ block: "nearest" });
    window.setTimeout(() => line.removeClass("ggc-error-line"), FLASH_MS);
  }

  /** 按现在的设置、参数、折叠状态重画（先还原再画，可以反复调） */
  draw(): void {
    this.restore();
    const { host } = this.owner;
    const s = host.settings();
    if (this.owner.off || !s.appearance || this.found === "native") return;
    const b = this.block();
    const v = describeInfo(b ? b.info : this.lang, this.rows, { lineNumbers: s.lineNumbers, others: (l) => isOtherLang(l, host.registered()) });
    if (v.other) return;
    const maySuggest = !v.lang && b && !this.print && !this.shared && canRewrite(b.block);
    if (maySuggest && this.suggested === undefined) this.suggested = suggestLanguage(this.text);
    const suggestion = maySuggest ? this.suggested : null;
    const numbers = b !== null && v.lineNumbers;
    const { pre, code } = this;
    const doc = pre.ownerDocument;
    const input = this.foldInput(b ? v.fold : null, s.foldLines);
    const state = this.print ? "open" : (this.state ?? defaultFold(input));
    const plan = foldPlan(input, state);

    pre.addClass("ggc-pre");
    pre.toggleClass("is-full", state === "full" && plan.hide !== null);
    code.addClass("ggc-code");
    this.header = renderHeader(
      doc,
      {
        langName: v.langName,
        title: b ? v.title : null,
        formattable: b !== null && this.owner.formatting.canFormat(parseInfo(b.info).lang),
        foldable: true,
        folded: plan.hide !== null,
        foldHint: state === "full" && plan.hide ? (v.foldLabel ?? t("foldedLines", { n: this.rows })) : null,
      },
      {
        icon: (el, name) => host.icon(el, name),
        touch: host.touch,
        hover: false,
        noActions: this.print,
        text: { addTitle: t("addTitle"), changeLang: t("changeLang"), format: t("formatCode"), plain: t("plainText"), copy: t("copyCode"), copied: t("copied"), fold: t("foldCode"), unfold: t("unfoldCode") },
        copy: () => host.writeClipboard(this.text.replace(/\n$/, "")),
        format: () => void this.format(),
        input: this.input,
        suggestion: suggestion && !isOtherLang(suggestion, host.registered()) ? {
          label: t("applySuggestedLanguage", { lang: langName(suggestion) }),
          accept: () => {
            if (this.pre.isConnected && !this.owner.off && !isOtherLang(suggestion, host.registered())) void host.edits.acceptLanguage(this.target(), suggestion);
          },
        } : undefined,
        ...(b && !this.print
          ? {
              pickLang: () => void this.pickLang(),
              editTitle: () => this.editTitle(),
              menu: (at: { x: number; y: number }) => host.edits.menu(at, v.title !== null, { lang: () => void this.pickLang(), title: () => this.editTitle() }),
            }
          : {}),
        toggleFold: () => this.setFold(toggleFold(state)),
      },
    );
    // 实时预览里 callout 的挂件：点标题栏不要进入编辑
    this.header.addEventListener("mousedown", (e) => e.stopPropagation());
    this.header.addEventListener("click", (e) => e.stopPropagation());
    pre.prepend(this.header);

    if (!this.print && plan.bar && isLong(input)) {
      const expand = plan.bar === "expand";
      this.bar = renderFoldBar(
        doc,
        { text: expand ? t("expandAll", { n: this.rows }) : t("collapseLong"), expand },
        { icon: (el, name) => host.icon(el, name), click: () => this.setFold(barTarget(state)) },
      );
      this.bar.addEventListener("mousedown", (e) => e.stopPropagation());
      code.after(this.bar);
    }

    const lang = this.colorLang();
    const tokenLines = lang && host.highlighting.tokens(lang, this.text.replace(/\n$/, ""));
    if (tokenLines) {
      pre.addClass("ggc-themed");
      pre.setCssProps(host.highlighting.props);
    }
    if (!this.ready && !tokenLines) {
      // 还没高亮、没拆行：先按行数限住高度，免得长代码闪一下全高
      if (state === "partial") {
        code.addClass("is-clipped");
        code.setCssProps({ "--ggc-rows": String(s.foldLines) });
      }
      return;
    }
    const digits = Math.min(String(v.start + Math.max(this.rows - 1, 0)).length, 6);
    const hl = new Set(b ? v.highlight : []);
    this.kept = Array.from(code.childNodes);
    const nativeLines = tokenLines ? [] : splitLines(this.kept);
    const lines = Array.from({ length: tokenLines ? this.rows : nativeLines.length }, (_, i) => {
      const line = doc.createElement("span");
      line.className = "ggc-line";
      if (hl.has(i)) line.addClass("ggc-hl");
      if (numbers) {
        line.addClass("ggc-has-ln", `ggc-d${digits}`);
        line.dataset.ln = String(v.start + i);
      }
      if (plan.fade.includes(i)) line.addClass(i === plan.fade[plan.fade.length - 1] ? "ggc-fade-2" : "ggc-fade-1");
      if (state === "partial" && plan.hide && i >= plan.hide[0]) line.addClass("ggc-cut");
      if (tokenLines) {
        for (const token of tokenLines[i] ?? []) {
          const span = doc.createElement("span");
          span.className = "ggc-shiki";
          span.setAttribute("style", token.style);
          span.textContent = token.text;
          line.append(span);
        }
        if (i < this.rows - 1 || this.text.endsWith("\n")) line.append("\n");
      } else {
        line.append(...nativeLines[i]);
      }
      line.className += diffClass(v, i, line.textContent ?? "");
      markWords(line, v.words);
      return line;
    });
    code.replaceChildren(...lines);
    code.addClass("is-split");
    // 自己改的不用再看
    this.observer.takeRecords();
  }

  /** 还原成原生的样子 */
  restore(): void {
    this.header?.remove();
    this.bar?.remove();
    this.header = this.bar = null;
    if (this.kept) this.code.replaceChildren(...this.kept);
    this.kept = null;
    if (this.pre.hasClass("ggc-themed")) {
      for (const key of Array.from(this.pre.style)) if (key.startsWith("--ggc-")) this.pre.style.removeProperty(key);
    }
    this.pre.removeClass("ggc-pre", "is-full", "ggc-themed");
    this.code.removeClass("ggc-code", "is-split", "is-clipped");
    this.code.setCssProps({ "--ggc-rows": "" });
    for (const el of [this.pre, this.code]) {
      if (!el.className) el.removeAttribute("class");
      if (!el.getAttribute("style")) el.removeAttribute("style");
    }
    this.observer.takeRecords();
  }
}
