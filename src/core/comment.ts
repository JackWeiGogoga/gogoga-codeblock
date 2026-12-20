/** 切换行注释的纯逻辑（不带容器前缀）：全部已注释就取消，否则统一在最小缩进处加；空行不动 */
import { commonIndent, isBlank, leadingWs } from "./indent";
import type { CommentStyle } from "./lang";

/** 第 row 行：在 at 删 del 个字符、插入 ins；tail = 加在行尾的结束符号（光标在行尾时留在它前面） */
export interface LineEdit {
  row: number;
  at: number;
  del: number;
  ins: string;
  tail?: boolean;
}

/** 这一行已经是注释：返回内容前后各要去掉的范围 [从, 长度][]；不是返回 null */
function commented(text: string, style: CommentStyle): [number, number][] | null {
  const at = leadingWs(text).length;
  const body = text.slice(at);
  if ("line" in style) {
    const tok = style.line;
    const word = /\w$/.test(tok);
    if (body.slice(0, tok.length).toLowerCase() !== tok.toLowerCase() || (word && /\w/.test(body[tok.length] ?? ""))) return null;
    return [[at, tok.length + (body[tok.length] === " " ? 1 : 0)]];
  }
  const [open, close] = style.block;
  const trimmed = body.trimEnd();
  if (!trimmed.startsWith(open) || trimmed.length < open.length + close.length) return null;
  // 结束符号必须是第一个、而且在行尾：<!-- a --> x <!-- b --> 不算整行注释
  const end = trimmed.indexOf(close, open.length);
  if (end !== trimmed.length - close.length) return null;
  const head = open.length + (body[open.length] === " " && open.length < end ? 1 : 0);
  const tail = end > head && body[end - 1] === " " ? 1 : 0;
  return [[at, head], [at + end - tail, close.length + tail]];
}

/**
 * 给 rows（行号 → 文字）切换注释。返回每行的改动；
 * "nested" = 行里已经有一段注释，再包一层会提前结束（只有块注释的语言会这样），不改。
 */
export function toggleComment(rows: readonly { row: number; text: string }[], style: CommentStyle): LineEdit[] | "nested" {
  const real = rows.filter((r) => !isBlank(r.text));
  if (!real.length) return [];
  const marks = real.map((r) => commented(r.text, style));
  if (marks.every((m) => m !== null)) {
    return real.flatMap((r, i) => marks[i].map(([at, del]) => ({ row: r.row, at, del, ins: "" })));
  }
  const at = commonIndent(real.map((r) => r.text)).length;
  if ("line" in style) return real.map((r) => ({ row: r.row, at, del: 0, ins: style.line + " " }));
  const [open, close] = style.block;
  // 已经整行注释的留着，只包还没注释的
  const todo = real.filter((_, i) => marks[i] === null);
  if (todo.some((r) => r.text.includes(close) || r.text.includes(open))) return "nested";
  return todo.flatMap((r) => [
    { row: r.row, at, del: 0, ins: open + " " },
    { row: r.row, at: r.text.length, del: 0, ins: " " + close, tail: true },
  ]);
}
