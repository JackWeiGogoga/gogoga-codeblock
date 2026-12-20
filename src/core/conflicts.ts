/**
 * 会冲突的代码块插件（纯 TS；规划 F7）。只按 id 认，不碰对方。
 * 格式化类的（prettier、obsidian-format-code…）只在用户点的时候动内容，不算冲突。
 */

/** 改同一个代码块的显示：两边都加标题、行号、复制按钮，叠在一起 */
export const DISPLAY_PLUGINS: readonly string[] = [
  "code-styler",
  "codeblock-customizer",
  "shiki-highlighter",
  "code-suite",
  "siyuan-code-blocks",
  "code-block-toolkit",
  "code-block-pro",
  "code-block-numbers",
  "codeblock-copy-always",
  "obsidian-advanced-codeblock",
  "obsidian-embedded-code-title",
  "hk-code-block",
  "obsidian-codeblock-labels",
];
/** 还处理代码块里的按键（Tab、回车、全选） */
export const KEY_PLUGINS: readonly string[] = ["code-suite", "siyuan-code-blocks", "code-block-toolkit"];

export interface Found {
  id: string;
  name: string;
}
export interface Conflicts {
  display: Found[];
  keys: Found[];
}

/** on = 装着而且启用的插件（id → 名字）；我们自己关掉的那一项不和别人抢 */
export function findConflicts(on: ReadonlyMap<string, string>, ours: { appearance: boolean; editing: boolean }): Conflicts {
  const pick = (ids: readonly string[]) => ids.filter((id) => on.has(id)).map((id) => ({ id, name: on.get(id) ?? id }));
  return { display: ours.appearance ? pick(DISPLAY_PLUGINS) : [], keys: ours.editing ? pick(KEY_PLUGINS) : [] };
}

/** 一共是哪几个（不重复） */
export const conflictIds = (c: Conflicts): string[] => [...new Set([...c.display, ...c.keys].map((f) => f.id))];

/** 要不要弹提示：有一个没点过「不再提示」的就弹 */
export const shouldNotify = (c: Conflicts, ignored: readonly string[]): boolean => conflictIds(c).some((id) => !ignored.includes(id));
