/**
 * 把 core/edit.ts 的改动方案变成一笔 CM 改动，并核对改完以后代码块没有走样（只依赖 @codemirror/state，单测直接用）。
 */
import { isolateHistory } from "@codemirror/commands";
import { type ChangeSpec, EditorSelection, type EditorState, type SelectionRange, type Text, type Transaction } from "@codemirror/state";
import type { Plan, Pos, Sel } from "../core/edit";
import { type FenceBlock, findLiveFences } from "../core/fence";

const cache = new WeakMap<Text, { lines: string[]; blocks: FenceBlock[] }>();

/** 这一版文档的行和代码块（同一版只扫一次） */
export function scan(doc: Text): { lines: string[]; blocks: FenceBlock[] } {
  let hit = cache.get(doc);
  if (!hit) {
    const lines = Array.from(doc.iterLines());
    hit = { lines, blocks: findLiveFences(lines) };
    cache.set(doc, hit);
  }
  return hit;
}

export const offset = (doc: Text, p: Pos): number => doc.line(p.line + 1).from + p.ch;

export function selsOf(state: EditorState): Sel[] {
  const pos = (n: number): Pos => {
    const l = state.doc.lineAt(n);
    return { line: l.number - 1, ch: n - l.from };
  };
  return state.selection.ranges.map((r) => ({ anchor: pos(r.anchor), head: pos(r.head) }));
}

/** 方案 → 一笔改动：自己占一格撤销（Cmd+Z 一次恢复，不和前后打的字合并） */
export function planTransaction(state: EditorState, plan: Plan, userEvent: string): Transaction {
  const spec: ChangeSpec[] = plan.edits.map((e) => ({ from: offset(state.doc, e.from), to: offset(state.doc, e.to), insert: e.insert }));
  const changes = state.changes(spec);
  const starts = plan.edits.map((e) => offset(state.doc, e.from));
  const stay = new Set(starts.filter((_, i) => plan.edits[i].stay));
  const map = (n: number) => changes.mapPos(n, stay.has(n) ? -1 : 1);
  const ranges: SelectionRange[] = state.selection.ranges.map((r, i) => {
    const c = plan.carets[i];
    if (!c) return EditorSelection.range(map(r.anchor), map(r.head));
    return EditorSelection.cursor(changes.mapPos(starts[c.edit], -1) + c.at);
  });
  return state.update({
    changes,
    selection: EditorSelection.create(ranges, state.selection.mainIndex),
    userEvent,
    annotations: isolateHistory.of("full"),
    scrollIntoView: true,
  });
}

/**
 * 改完重新扫一遍：代码块一个不多一个不少，每块的围栏、开头那行、有没有结尾都没变，行的位置正好跟着改动挪。
 * infoLine = 这次就是要改参数的那个代码块的开头行（0 起），只有它的参数可以变。
 * 有一条不对（比如取消注释以后露出一行 ```，代码块提前结束）就不能改。
 */
export function keepsBlocks(tr: Transaction, infoLine = -1): boolean {
  const old = tr.startState.doc;
  const now = tr.newDoc;
  const a = scan(old).blocks;
  const b = scan(now).blocks;
  // 围栏行和代码块外的行都不在改动里，行首跟着挪就是它的新位置
  const moved = (line: number) => (line >= old.lines ? now.lines : now.lineAt(tr.changes.mapPos(old.line(line + 1).from, -1)).number - 1);
  return (
    a.length === b.length &&
    a.every((x, i) => {
      const y = b[i];
      return (
        x.char === y.char && x.len === y.len && x.prefix === y.prefix && (x.info === y.info || x.open === infoLine) && x.mismatch === y.mismatch &&
        y.open === moved(x.open) && y.to === moved(x.to) && (x.close < 0 ? y.close < 0 : y.close === moved(x.close))
      );
    })
  );
}
