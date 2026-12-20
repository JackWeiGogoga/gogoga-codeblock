/** 渲染出来的代码块原文存在哪里：笔记文件，或 canvas 的文字卡片（它没有文件） */
import { type App, MarkdownView, TFile } from "obsidian";
import { type BlockSource, fileSource } from "./format";

export function markdownViews(app: App): MarkdownView[] {
  const out: MarkdownView[] = [];
  app.workspace.iterateAllLeaves((l) => {
    if (l.view instanceof MarkdownView) out.push(l.view);
  });
  return out;
}

/** path 的那篇笔记；没有这个文件就看 el 是不是在 canvas 的文字卡片里；都不是返回 null */
export function sourceFor(app: App, el: HTMLElement, path: string): BlockSource | null {
  const f = path ? app.vault.getAbstractFileByPath(path) : null;
  return f instanceof TFile && f.extension !== "canvas" ? fileSource(app, f, () => markdownViews(app)) : cardSource(app, el);
}

/** 改 canvas 文字卡片自己的文字（canvas 的内部接口，读不到就当不能写） */
function cardSource(app: App, el: HTMLElement): BlockSource | null {
  interface Card {
    text?: unknown;
    contentEl?: HTMLElement;
    setText?: (text: string) => void;
  }
  let found: BlockSource | null = null;
  app.workspace.iterateAllLeaves((l) => {
    const canvas = (l.view as unknown as { canvas?: { nodes?: Map<string, Card>; requestSave?: () => void } }).canvas;
    for (const n of canvas?.nodes?.values() ?? []) {
      if (!n.contentEl?.contains(el) || typeof n.text !== "string" || !n.setText) continue;
      const read = () => (typeof n.text === "string" ? n.text : "");
      found = {
        read: () => Promise.resolve(read()),
        write: (change, snapshot) => {
          const text = read();
          const next = snapshot === undefined || text === snapshot ? change(text) : null;
          if (next !== null) {
            n.setText?.(next);
            canvas?.requestSave?.();
          }
          return Promise.resolve();
        },
      };
    }
  });
  return found;
}
