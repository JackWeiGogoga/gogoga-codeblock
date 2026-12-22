import { builtins, type CustomTheme, savedThemes } from "./themes";
/** 设置的数据模型（纯 TS，单测直接用；设置页在 obsidian/settings.ts） */

export interface CodeBlockSettings {
  /** 代码块外观（标题栏、折叠、行号、行高亮）总开关；关掉就是原生样子 */
  appearance: boolean;
  /** 显示行号（单块可用 showLineNumbers / showLineNumbers=false 覆盖） */
  lineNumbers: boolean;
  /** 两种视图使用同一套语法配色 */
  shiki: boolean;
  shikiLightTheme: string;
  shikiDarkTheme: string;
  customThemes: CustomTheme[];
  /** 长代码自动收起：超过多少行（内容行）只显示前这么多行；0 = 不收起 */
  foldLines: number;
  /** 代码块里的编辑增强（回车、Tab、注释、粘贴…）总开关；关掉按键全是原生行为 */
  editing: boolean;
  /** 插件更新后提示新内容 */
  whatsNew: boolean;
  /** 上次提示过的版本（更新提示用） */
  lastSeenVersion?: string;
  /** 点过「不再提示」的冲突插件 id；来了新的会再提示一次 */
  ignoredConflicts?: string[];
}

export const DEFAULT_SETTINGS: CodeBlockSettings = {
  appearance: true,
  lineNumbers: true,
  shiki: false,
  shikiLightTheme: "light-plus",
  shikiDarkTheme: "dark-plus",
  customThemes: [],
  foldLines: 30,
  editing: true,
  whatsNew: true,
};

/** 长代码自动收起行数的上限（防止填错一个超大数） */
export const MAX_FOLD_LINES = 9999;

/** 收起行数：非负整数，小数取整，超出上限按上限；别的（负数、不是数）回到默认值 */
export function normalizeFoldLines(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return DEFAULT_SETTINGS.foldLines;
  return Math.min(Math.floor(v), MAX_FOLD_LINES);
}

/** 设置页上用户能改的开关，按分组（声明式设置和 1.13 以前的 display() 共用这一份） */
export const TOGGLE_GROUPS = {
  appearance: ["appearance", "lineNumbers", "shiki"],
  editing: ["editing"],
  general: ["whatsNew"],
} as const satisfies Record<string, readonly (keyof CodeBlockSettings)[]>;
export const TOGGLE_KEYS = [...TOGGLE_GROUPS.appearance, ...TOGGLE_GROUPS.editing, ...TOGGLE_GROUPS.general] as const;
export type ToggleKey = (typeof TOGGLE_KEYS)[number];

/** 读出来的设置补上默认值；类型不对的回到默认值，不认识的字段丢掉 */
export function normalizeSettings(saved: unknown): CodeBlockSettings {
  const s = saved && typeof saved === "object" ? (saved as Partial<CodeBlockSettings>) : {};
  const bool = (k: ToggleKey) => (typeof s[k] === "boolean" ? s[k] : DEFAULT_SETTINGS[k]);
  const customThemes = savedThemes(s.customThemes);
  const ids = new Set([...builtins, ...customThemes].map(theme => theme.id));
  const selected = (key: "shikiLightTheme" | "shikiDarkTheme") => s[key] && ids.has(s[key]) ? s[key] : DEFAULT_SETTINGS[key];
  const out: CodeBlockSettings = {
    appearance: bool("appearance"),
    lineNumbers: bool("lineNumbers"),
    shiki: bool("shiki"),
    customThemes,
    shikiLightTheme: selected("shikiLightTheme"),
    shikiDarkTheme: selected("shikiDarkTheme"),
    foldLines: normalizeFoldLines(s.foldLines),
    editing: bool("editing"),
    whatsNew: bool("whatsNew"),
  };
  if (typeof s.lastSeenVersion === "string") out.lastSeenVersion = s.lastSeenVersion;
  if (Array.isArray(s.ignoredConflicts)) out.ignoredConflicts = s.ignoredConflicts.filter((x): x is string => typeof x === "string");
  return out;
}

export function deleteTheme(settings: CodeBlockSettings, id: string): void {
  settings.customThemes = settings.customThemes.filter(theme => theme.id !== id);
  for (const key of ["shikiLightTheme", "shikiDarkTheme"] as const) {
    if (settings[key] === id) settings[key] = DEFAULT_SETTINGS[key];
  }
}
