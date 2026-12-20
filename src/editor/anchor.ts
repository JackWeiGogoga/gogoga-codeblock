/**
 * 编辑器里「正在改标题 / 选语言」的代码块：记着开头那行的行首，跟着改动挪（只依赖 CodeMirror）。
 * input 不是空的 = 实时预览的标题栏里开着输入框。
 */
import { type EditorState, StateEffect, StateField } from "@codemirror/state";
import type { TitleInput } from "./title-input";

export interface Anchor {
  readonly key: object;
  readonly pos: number;
  readonly input: TitleInput | null;
}

const add = StateEffect.define<Anchor>({ map: (v, ch) => ({ ...v, pos: ch.mapPos(v.pos, 1) }) });
const drop = StateEffect.define<object>();
const NONE: readonly Anchor[] = [];

export const anchorField = StateField.define<readonly Anchor[]>({
  create: () => NONE,
  update(v, tr) {
    let next = tr.docChanged && v.length ? v.map((a) => ({ ...a, pos: tr.changes.mapPos(a.pos, 1) })) : v;
    for (const e of tr.effects) {
      if (e.is(add)) next = [...next, e.value];
      else if (e.is(drop)) next = next.filter((a) => a.key !== e.value);
    }
    return next;
  },
});

export const addAnchor = (a: Anchor) => add.of(a);
export const dropAnchor = (key: object) => drop.of(key);
export const anchorsOf = (st: EditorState): readonly Anchor[] => st.field(anchorField, false) ?? NONE;
