import { getLanguage, Platform, Plugin, setIcon } from "obsidian";
import { Highlighting } from "./core/highlight";
import { type CodeBlockSettings, normalizeSettings } from "./core/settings";
import { setLanguage } from "./editor/i18n";
import { watchFormatter } from "./format-provider";
import { ConflictWatch } from "./obsidian/conflicts";
import { Formatting } from "./obsidian/format";
import { HeaderEdits } from "./obsidian/header-edit";
import { liveExtension, type LiveHost } from "./obsidian/live-preview";
import { Editing } from "./obsidian/editing";
import { registeredLangs } from "./obsidian/others";
import { ReadingBlocks } from "./obsidian/reading";
import { CodeBlockSettingTab } from "./obsidian/settings";
import { initWhatsNew } from "./shared/whatsnew";
import { WHATS_NEW } from "./whatsnew-data";

export default class CodeBlockPlugin extends Plugin {
  private refreshLive?: () => void;
  settings!: CodeBlockSettings;
  conflicts!: ConflictWatch;
  private reading: ReadingBlocks | null = null;
  private editing: Editing | null = null;
  private edits: HeaderEdits | null = null;
  private stopFormatting: (() => void) | null = null;
  /** 上次 refresh 时外观开关的样子：切换了才整篇重画阅读视图 */
  private appearance = true;

  async onload(): Promise<void> {
    setLanguage(getLanguage());
    const saved: unknown = await this.loadData();
    this.settings = normalizeSettings(saved);
    this.conflicts = new ConflictWatch(this.app, { settings: () => this.settings, save: () => this.saveSettings() });
    this.conflicts.register(this);
    this.addSettingTab(new CodeBlockSettingTab(this.app, this));
    this.appearance = this.settings.appearance;
    const formatting = new Formatting(this.app, { keys: () => this.settings.editing, reveal: (view, line) => live.folds.reveal(view, line) });
    const edits = new HeaderEdits(this.app);
    let highlighting = new Highlighting(this.settings);
    this.register(() => highlighting.dispose());
    this.edits = edits;
    this.registerEditorExtension(edits.extension());
    const host: LiveHost = {
      edits,
      get highlighting() { return highlighting; },
      settings: () => this.settings,
      registered: registeredLangs,
      touch: Platform.isMobile,
      icon: (el, name) => setIcon(el, name),
      writeClipboard: async (text) => {
        try {
          await navigator.clipboard.writeText(text);
          return true;
        } catch {
          return false;
        }
      },
      canFormat: (lang) => formatting.canFormat(lang),
      formatEditor: (view, line) => formatting.inEditor(view, line),
    };
    const live = liveExtension(host);
    this.refreshLive = () => {
      if (!highlighting.matches(this.settings)) {
        highlighting.dispose();
        highlighting = new Highlighting(this.settings);
      }
      live.refreshSettings();
    };
    this.registerEditorExtension(live.extension);
    formatting.register(this);
    this.reading = new ReadingBlocks(this.app, host, live.folds, formatting);
    this.reading.register(this);
    const stopWatching = watchFormatter(this.app, (provider) => {
      if (!formatting.setProvider(this, provider)) return;
      live.refreshFormatting();
      this.reading?.refresh(false);
    });
    this.stopFormatting = () => {
      stopWatching();
      formatting.setProvider(this, null);
    };
    this.editing = new Editing(this.app, () => this.settings.editing);
    this.editing.register(this);
    // 别的插件可能比我们后加载：布局好了以后按登记表重算一次
    this.app.workspace.onLayoutReady(() => this.refresh());
    initWhatsNew(this, {
      name: "gogoga Code Block",
      icon: "code",
      notes: WHATS_NEW,
      changelogUrl: {
        zh: "https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/CHANGELOG.zh-CN.md",
        en: "https://github.com/JackWeiGogoga/gogoga-codeblock/blob/main/CHANGELOG.md",
      },
      enabled: () => this.settings.whatsNew,
      lastSeen: () => this.settings.lastSeenVersion,
      setLastSeen: async (v) => {
        this.settings.lastSeenVersion = v;
        await this.saveSettings();
      },
      // 之前没存过设置 = 新装：只记版本不弹
      fresh: saved == null,
    });
  }

  onunload(): void {
    this.stopFormatting?.();
    void this.edits?.flush();
    this.reading?.unload();
    this.editing?.unload();
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** 设置变了：所有打开的编辑器重算装饰，阅读视图跟着改 */
  refresh(): void {
    this.refreshLive?.();
    const flipped = this.appearance !== this.settings.appearance;
    this.appearance = this.settings.appearance;
    this.reading?.refresh(flipped);
  }
}
