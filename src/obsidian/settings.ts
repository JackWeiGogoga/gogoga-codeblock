import { verifyTheme } from "../core/highlight";
import { builtins, MAX_THEME_SIZE, parseTheme } from "../core/themes";
import { type App, Notice, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { type CodeBlockSettings, DEFAULT_SETTINGS, deleteTheme, MAX_FOLD_LINES, normalizeFoldLines, TOGGLE_GROUPS, TOGGLE_KEYS, type ToggleKey } from "../core/settings";
import { type I18nKey, t } from "../editor/i18n";
import type CodeBlockPlugin from "../main";

/** 每个开关的名字和说明 */
type ThemeRow = { name: string; visible: () => boolean; searchable?: boolean; render: (s: Setting) => void };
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
              ...this.themeRows(),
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
    if (key !== "shiki" && (this.plugin.conflicts.settingText()?.textContent ?? "") === this.conflict) return;
    this.redraw();
  }

  private themeRows(): ThemeRow[] {
    const settings = this.plugin.settings;
    const visible = () => settings.shiki;
    const label = (name: string, type: "light" | "dark") => name + " · " + t(type);
    const choices = [
      ...builtins.map(({ id, type }) => ({ id, type, label: id })),
      ...settings.customThemes,
    ];
    const rows: ThemeRow[] = [];
    for (const key of ["shikiLightTheme", "shikiDarkTheme"] as const) {
      const mode = key === "shikiLightTheme" ? "light" : "dark";
      rows.push({
        name: t(key), visible,
        render: s => {
          s.setName(t(key)).addDropdown(d => {
            d.selectEl.addClass("ggc-theme-picker");
            for (const item of [...choices].sort((a,b) => Number(b.type === mode) - Number(a.type === mode))) {
              d.addOption(item.id, label(item.label, item.type));
            }
            d.setValue(settings[key]).onChange(async id => {
              settings[key] = id;
              await this.saveThemes(false);
            });
          });
        },
      });
    }
    rows.push({
      name: t("themeImport"), visible,
      render: s => {
        s.setName(t("themeImport")).addButton(b => b.setButtonText(t("themeFile")).setClass("ggc-theme-import").onClick(() => {
          const input = b.buttonEl.ownerDocument.createElement("input");
          input.type = "file";
          input.accept = ".json,.jsonc,application/json";
          input.onchange = () => {
            const file = input.files?.[0];
            if (file) void this.importFile(file);
          };
          input.click();
        }));
      },
    });
    for (const item of settings.customThemes) {
      const name = label(item.label, item.type);
      rows.push({
        name, visible, searchable: false,
        render: s => {
          s.setName(name).addButton(b => b.setButtonText(t("themeDelete")).setClass("ggc-theme-delete").onClick(async () => {
            deleteTheme(settings, item.id);
            await this.saveThemes(true);
          }));
        },
      });
    }
    return rows;
  }

  private async importFile(file: File): Promise<void> {
    try {
      if (file.size > MAX_THEME_SIZE) throw new Error("themeSize");
      const theme = parseTheme(await file.text(), file.name);
      await verifyTheme(theme);
      this.plugin.settings.customThemes.push(theme);
      await this.saveThemes(true);
    } catch (error) {
      const key = error instanceof Error ? error.message : "";
      new Notice(t(key === "themeSize" || key === "themeInclude" || key === "themeColor" ? key : "themeInvalid"));
    }
  }

  private async saveThemes(redraw: boolean): Promise<void> {
    await this.plugin.saveSettings();
    this.plugin.refresh();
    if (redraw) this.redraw();
  }

  private redraw(): void {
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
        if (this.plugin.settings.shiki) for (const row of this.themeRows()) row.render(new Setting(containerEl));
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
