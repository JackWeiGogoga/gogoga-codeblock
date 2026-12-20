/**
 * 同类插件的冲突提示（规划 F7）：启用时、每次启动时右下角提示，设置页顶部列出来。
 * 只提示：不替用户停用，不调用对方的任何方法，我们照常工作。
 */
import { type App, Notice, type Plugin } from "obsidian";
import { type Conflicts, conflictIds, findConflicts, type Found, shouldNotify } from "../core/conflicts";
import type { CodeBlockSettings } from "../core/settings";
import { t } from "../editor/i18n";

/** 提示开着时多久看一次对方停用了没有（Obsidian 没有这个事件） */
const WATCH_MS = 1000;

/** 装着而且启用的插件 */
function enabled(app: App): Map<string, string> {
  const p = (app as unknown as { plugins?: { enabledPlugins?: Set<string>; manifests?: Record<string, { name?: string } | undefined> } }).plugins;
  const out = new Map<string, string>();
  for (const id of p?.enabledPlugins ?? []) {
    const m = p?.manifests?.[id];
    if (m) out.set(id, m.name ?? id);
  }
  return out;
}

function openCommunityPlugins(app: App): void {
  const s = (app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
  s?.open();
  s?.openTabById("community-plugins");
}

const names = (list: Found[]) => list.map((f) => f.name).join(t("listSep"));

/** 说明写进 el（提示、设置页共用） */
function describe(el: HTMLElement | DocumentFragment, c: Conflicts): void {
  if (c.display.length) el.createEl("p", { text: t("conflictDisplay", { names: names(c.display) }) });
  if (c.keys.length) el.createEl("p", { text: t("conflictKeys", { names: names(c.keys) }) });
  el.createEl("p", { text: t(conflictIds(c).length > 1 ? "conflictAdviceMany" : "conflictAdvice") });
}

export class ConflictWatch {
  private notice: Notice | null = null;
  private shown = "";
  private timer = 0;

  constructor(
    private readonly app: App,
    private readonly host: { settings: () => CodeBlockSettings; save: () => Promise<void> },
  ) {}

  register(plugin: Plugin): void {
    this.app.workspace.onLayoutReady(() => this.check());
    plugin.register(() => this.hide());
  }

  find(): Conflicts {
    return findConflicts(enabled(this.app), this.host.settings());
  }

  /** 现在有没有要提示的：没有就收起，有就弹出来；已经弹着同样的不重弹 */
  check(): void {
    const c = this.find();
    if (!shouldNotify(c, this.host.settings().ignoredConflicts ?? [])) {
      this.hide();
      return;
    }
    const key = JSON.stringify(c);
    if (this.notice && this.shown === key) return;
    this.hide();
    this.shown = key;
    this.notice = new Notice(this.content(c), 0);
    this.timer = window.setInterval(() => {
      // 用户点掉了提示：这次不再弹，下次启动再说
      if (this.notice?.messageEl.isConnected) this.check();
      else this.hide();
    }, WATCH_MS);
  }

  /** 我们自己的开关变了：正弹着的提示跟着变（用户点掉了的不再弹） */
  refresh(): void {
    if (this.notice) this.check();
  }

  /** 设置页顶部那一块；没有冲突返回 null */
  settingText(): DocumentFragment | null {
    const c = this.find();
    return conflictIds(c).length ? createFragment((f) => describe(f, c)) : null;
  }

  open(): void {
    openCommunityPlugins(this.app);
  }

  private hide(): void {
    window.clearInterval(this.timer);
    this.notice?.hide();
    this.notice = null;
  }

  private content(c: Conflicts): DocumentFragment {
    return createFragment((f) => {
      const box = f.createDiv({ cls: "ggc-conflict" });
      box.createEl("strong", { text: "gogoga Code Block" });
      describe(box, c);
      const row = box.createDiv({ cls: "ggc-conflict-btns" });
      const button = (text: string, cls: string, run: () => void) =>
        row.createEl("button", { text, cls }).addEventListener("click", (e) => {
          e.stopPropagation();
          this.hide();
          run();
        });
      button(t("conflictOpen"), "mod-cta", () => this.open());
      button(t("conflictIgnore"), "", () => {
        const s = this.host.settings();
        s.ignoredConflicts = [...new Set([...(s.ignoredConflicts ?? []), ...conflictIds(c)])];
        void this.host.save();
      });
    });
  }
}
