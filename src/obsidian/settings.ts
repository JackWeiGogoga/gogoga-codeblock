import { type App, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { type CodeBlockSettings, DEFAULT_SETTINGS, MAX_FOLD_LINES, normalizeFoldLines, TOGGLE_GROUPS, TOGGLE_KEYS, type ToggleKey } from "../core/settings";
import { type I18nKey, t } from "../editor/i18n";
import type CodeBlockPlugin from "../main";

/** 每个开关的名字和说明 */
const TEXT: Record<ToggleKey, [I18nKey, I18nKey]> = {
  appearance: ["settingsAppearanceOn", "settingsAppearanceOnDesc"],
  lineNumbers: ["settingsLineNumbers", "settingsLineNumbersDesc"],
  shiki: ["settingsShiki", "settingsShikiDesc"],
  editing: ["settingsEditingOn", "settingsEditingOnDesc"],
  whatsNew: ["settingsWhatsNew", "settingsWhatsNewDesc"],
};
const HEADINGS: Record<keyof typeof TOGGLE_GROUPS, I18nKey> = {
  appearance: "settingsAppearance",
  editing: "settingsEditing",
  general: "settingsGeneral",
};
const GROUPS = Object.keys(TOGGLE_GROUPS) as (keyof typeof TOGGLE_GROUPS)[];

/** 设置页：按分组列出开关，各功能的设置随功能一起加 */
export class CodeBlockSettingTab extends PluginSettingTab {
  /** 现在显示着的冲突说明 */
  private conflict = "";

  constructor(
    app: App,
    private readonly plugin: CodeBlockPlugin,
  ) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    // 这份清单 Obsidian 会留着反复用：有没有冲突、是哪几个，都等画的时候再看
    const top: SettingDefinitionItem = {
      name: t("conflictTitle"),
      searchable: false,
      visible: () => this.plugin.conflicts.settingText() !== null,
      render: (s) => this.conflictRow(s),
    };
    const groups = GROUPS.map((g): SettingDefinitionItem => ({
      type: "group",
      heading: t(HEADINGS[g]),
      items: [
        ...TOGGLE_GROUPS[g].map((key) => ({ name: t(TEXT[key][0]), desc: t(TEXT[key][1]), control: { type: "toggle" as const, key } })),
        ...(g === "appearance"
          ? [
              {
                name: t("settingsFoldLines"),
                desc: t("settingsFoldLinesDesc"),
                control: { type: "number" as const, key: "foldLines", min: 0, max: MAX_FOLD_LINES, step: 1, defaultValue: DEFAULT_SETTINGS.foldLines },
              },
            ]
          : []),
      ],
    }));
    return [top, ...groups];
  }

  /** 顶部的冲突说明 */
  private conflictRow(s: Setting): void {
    const desc = this.plugin.conflicts.settingText();
    this.conflict = desc?.textContent ?? "";
    if (!desc) return;
    s.setName(t("conflictTitle"))
      .setDesc(desc)
      .addButton((b) => b.setButtonText(t("conflictOpen")).onClick(() => this.plugin.conflicts.open()));
    s.settingEl.addClass("ggc-conflict-setting");
  }

  getControlValue(key: string): unknown {
    return this.plugin.settings[key as keyof CodeBlockSettings];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if ((TOGGLE_KEYS as readonly string[]).includes(key) && typeof value === "boolean") {
      this.plugin.settings[key as ToggleKey] = value;
    } else if (key === "foldLines") {
      this.plugin.settings.foldLines = normalizeFoldLines(typeof value === "string" ? Number(value) : value);
    } else {
      return;
    }
    await this.plugin.saveSettings();
    this.plugin.refresh();
    // 关掉外观 / 编辑增强以后就不和别的插件抢了：说明跟着变
    this.plugin.conflicts.refresh();
    if ((this.plugin.conflicts.settingText()?.textContent ?? "") === this.conflict) return;
    const tab = this as unknown as { update?: () => void };
    if (tab.update) tab.update();
    else this.display();
  }

  /** Obsidian 1.13 以前没有声明式设置：照同一份清单画 */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    this.conflict = "";
    if (this.plugin.conflicts.settingText()) this.conflictRow(new Setting(containerEl));
    for (const g of GROUPS) {
      new Setting(containerEl).setName(t(HEADINGS[g])).setHeading();
      for (const key of TOGGLE_GROUPS[g]) {
        new Setting(containerEl)
          .setName(t(TEXT[key][0]))
          .setDesc(t(TEXT[key][1]))
          .addToggle((c) => c.setValue(this.plugin.settings[key]).onChange((v) => this.setControlValue(key, v)));
      }
      if (g === "appearance") {
        new Setting(containerEl)
          .setName(t("settingsFoldLines"))
          .setDesc(t("settingsFoldLinesDesc"))
          .addText((c) => {
            c.inputEl.type = "number";
            c.inputEl.min = "0";
            c.setValue(String(this.plugin.settings.foldLines)).onChange((v) => {
              if (v.trim() !== "") void this.setControlValue("foldLines", Number(v));
            });
          });
      }
    }
  }
}
