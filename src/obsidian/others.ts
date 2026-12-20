/**
 * 别的插件登记的代码块语言：只读 Obsidian 的 MarkdownPreviewRenderer.codeBlockPostProcessors（没写进文档的静态表），
 * 读不到就是空的，靠 core/blocks 的内置名单兜底（mermaid / math / query 不在表里，只能靠名单）。
 */
import { MarkdownPreviewRenderer } from "obsidian";

export function registeredLangs(): string[] {
  const r = MarkdownPreviewRenderer as unknown as { codeBlockPostProcessors?: Record<string, unknown> };
  const table = r.codeBlockPostProcessors;
  return table && typeof table === "object" ? Object.keys(table) : [];
}
