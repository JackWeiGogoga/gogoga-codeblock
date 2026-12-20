interface WordRange {
  from: number;
  to: number;
}

/** Find case-sensitive literal matches and merge overlaps across selectors. */
export function wordRanges(line: string, words: readonly string[]): WordRange[] {
  const hits: WordRange[] = [];
  for (const word of words) {
    if (!word) continue;
    for (let at = line.indexOf(word); at !== -1; at = line.indexOf(word, at + word.length)) {
      hits.push({ from: at, to: at + word.length });
    }
  }
  const merged: WordRange[] = [];
  for (const hit of hits.sort((a, b) => a.from - b.from)) {
    const last = merged[merged.length - 1];
    if (last && hit.from <= last.to) last.to = Math.max(last.to, hit.to);
    else merged.push(hit);
  }
  return merged;
}
