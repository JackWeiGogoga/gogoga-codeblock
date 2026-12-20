import { wordRanges } from "../core/words";

/**
 * 把高亮后的 <code> 子节点按行拆开（只碰 DOM）。跨行的 token（多行注释、模板字符串）在每行各复制一份外壳。
 * 全部是复制品，原来的节点不动（还原时直接放回去）；每行末尾的换行留着，拆完 textContent 逐字不变。
 */
export function splitLines(nodes: Iterable<Node>): Node[][] {
  const lines = pieces(nodes);
  // 代码以换行结尾：最后那段空的不算一行
  if (lines[lines.length - 1].length === 0) lines.pop();
  return lines;
}

/** Wrap matching text inside the existing syntax tokens, even across token boundaries. */
export function markWords(line: HTMLElement, words: readonly string[]): void {
  if (!words.length) return;
  const ranges = wordRanges((line.textContent ?? "").replace(/\n$/, ""), words);
  if (!ranges.length) return;
  const doc = line.ownerDocument;
  const walker = doc.createTreeWalker(line, 4); // SHOW_TEXT
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let offset = 0;
  let index = 0;
  for (const node of nodes) {
    const text = node.data;
    const end = offset + text.length;
    if (ranges[index]?.from < end) {
      const output = doc.createDocumentFragment();
      let at = 0;
      while (ranges[index]?.from < end) {
        const range = ranges[index];
        const from = Math.max(range.from - offset, 0);
        const to = Math.min(range.to, end) - offset;
        const span = doc.createElement("span");
        span.className = "ggc-word";
        span.textContent = text.slice(from, to);
        output.append(text.slice(at, from), span);
        at = to;
        if (range.to > end) break;
        index++;
      }
      output.append(text.slice(at));
      node.replaceWith(output);
    }
    offset = end;
  }
}

/** 至少一段；第 i 段 → 第 i+1 段之间隔着一个换行（换行算在前一段里） */
function pieces(nodes: Iterable<Node>): Node[][] {
  const out: Node[][] = [[]];
  for (const n of nodes) {
    const parts = splitNode(n);
    parts.forEach((p, i) => {
      if (i > 0) out.push([]);
      if (p) out[out.length - 1].push(p);
    });
  }
  return out;
}

function splitNode(n: Node): (Node | null)[] {
  if (n.nodeType === 3) {
    const text = n.nodeValue ?? "";
    const parts: string[] = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    if (text.endsWith("\n")) parts.push("");
    return parts.map((t) => {
      if (!t) return null;
      const c = n.cloneNode(false);
      c.nodeValue = t;
      return c;
    });
  }
  return pieces(Array.from(n.childNodes)).map((kids, i, all) => {
    if (!kids.length && i > 0 && i === all.length - 1) return null;
    const c = n.cloneNode(false);
    for (const k of kids) c.appendChild(k);
    return c;
  });
}
