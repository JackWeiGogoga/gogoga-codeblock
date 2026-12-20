import { StateEffect, StateField } from "@codemirror/state";

interface FormatTarget {
  from: number;
  to: number;
}

export const setFormatTarget = StateEffect.define<FormatTarget | null>();

/** Track the original fence through edits. A cut or replacement loses its identity. */
export const formatTarget = StateField.define<FormatTarget | null>({
  create: () => null,
  update(target, tr) {
    if (target && tr.docChanged) {
      const { from, to } = target;
      let touched = false;
      tr.changes.iterChangedRanges((start, end) => {
        if (start < to && end > from) touched = true;
      });
      target = touched ? null : { from: tr.changes.mapPos(from, 1), to: tr.changes.mapPos(to, -1) };
    }
    for (const effect of tr.effects) if (effect.is(setFormatTarget)) target = effect.value;
    return target;
  },
});
