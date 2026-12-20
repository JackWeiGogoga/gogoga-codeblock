/**
 * 一键格式化（规划 F6、4.5）：语言 → 格式化器，统一结果和错误。只管代码本身，容器前缀由调用的地方剥掉 / 加回。
 * 支持自定义缩进的格式化器沿用代码块的缩进；Go 用 gofmt 的风格。
 */
import { normalizeLang } from "../lang";
import type { FormatOptions, FormatResult } from "../../format-provider";
import { type FormatterSpec, formatterFor } from "./languages";
import { prettierFormat } from "./prettier";
import { sqlFormat } from "./sql";

export const canFormat = (lang: string): boolean => formatterFor(lang) !== null;

/** 按「光标前有几个非空白字符」对位置（sql-formatter 不管光标） */
function mapCursor(from: string, at: number, to: string): number {
  let n = from.slice(0, at).replace(/\s/g, "").length;
  let i = 0;
  while (i < to.length && n > 0) if (!/\s/.test(to[i++])) n--;
  return i;
}

/** 格式化一段代码；语法错误返回行列号，不抛错。lang 必须是 canFormat 的 */
export async function formatCode(lang: string, code: string, o: FormatOptions): Promise<FormatResult> {
  const spec = formatterFor(lang);
  if (!spec) throw new Error(`no formatter for ${lang}`);
  if (!code.trim()) return { ok: true, code, cursor: o.cursor };
  const id = normalizeLang(lang);
  // YAML 不允许用 tab 缩进
  const unit = o.unit === "\t" && id === "yaml" ? "  " : o.unit;
  const indent = { useTabs: unit === "\t", tabWidth: unit === "\t" ? 4 : unit.length, pause: o.pause };
  try {
    let out: string;
    let cursor: number | null;
    if (spec.kind === "sql") {
      out = await sqlFormat(spec.dialect, code, indent);
      cursor = o.cursor === null ? null : mapCursor(code, o.cursor, out);
    } else if (spec.kind === "rustfmt" || spec.kind === "shfmt") {
      await o.pause?.();
      out = spec.kind === "rustfmt"
        ? await (await import("./rust")).rustFormat(code, indent)
        : await (await import("./bash")).bashFormat(code, indent);
      cursor = o.cursor === null ? null : mapCursor(code, o.cursor, out);
    } else if (spec.kind === "clang") {
      await o.pause?.();
      out = await (await import("./clang")).clangFormat(code, spec.filename, indent);
      cursor = o.cursor === null ? null : mapCursor(code, o.cursor, out);
    } else if (spec.kind === "ruff" || spec.kind === "gofmt") {
      await o.pause?.();
      out = spec.kind === "ruff"
        ? await (await import("./ruff")).ruffFormat(code, indent)
        // Go fragments retain surrounding whitespace. Include the fence's
        // final newline so removing the formatter's last LF preserves it.
        : await (await import("./gofmt")).goFormat(code + "\n");
      cursor = o.cursor === null ? null : mapCursor(code, o.cursor, out);
    } else {
      const filepath = id === "typescript" ? "a.ts" : id === "tsx" ? "a.tsx" : undefined;
      const r = await prettierFormat(spec.parser, code, { ...indent, cursor: o.cursor, filepath });
      out = r.code;
      cursor = o.cursor === null ? null : (r.cursor ?? mapCursor(code, o.cursor, out));
    }
    // 格式化器会补一个末尾换行，代码块里不要
    out = out.replace(/\n$/, "");
    return { ok: true, code: out, cursor: cursor === null ? null : Math.min(cursor, out.length) };
  } catch (e) {
    return failure(e, code, spec.kind);
  }
}

/** 解析器的错误 → 一行说明 + 行列号。行号超出代码的（报在文件末尾）落到最后一行 */
export function failure(e: unknown, code: string, kind?: FormatterSpec["kind"]): FormatResult & { ok: false } {
  const text = e instanceof Error ? e.message : String(e);
  const loc = (e as { loc?: { start?: { line?: unknown; column?: unknown } } } | null)?.loc?.start;
  let line = typeof loc?.line === "number" ? loc.line : null;
  let col = typeof loc?.column === "number" ? loc.column : null;
  let message: string;
  const sql = /^Parse error(?: at token)?: ([\s\S]*?) at line (\d+) column (\d+)/.exec(text);
  const go = kind === "gofmt" && /^(?:(?:<standard input>|[^:\r\n]+\.go):)?(\d+):(\d+): ([^\n]+)/.exec(text);
  const ruff = kind === "ruff" && /^([^\n]+?) at byte (?:range (\d+)\.\.\d+|offset (\d+))$/m.exec(text);
  const java = /^Sad sad panda, (?:parsing|lexing) errors detected in line: (\d+), column: (\d+)!/.exec(text);
  const rust = kind === "rustfmt" && /^\s*--> block\.rs:(\d+):(\d+)/m.exec(text);
  const shell = kind === "shfmt" && /^block\.bash:(\d+):(\d+): ([^\n]+)/.exec(text);
  if (rust) {
    line = Number(rust[1]);
    col = Number(rust[2]);
    message = text.split("\n")[0].replace(/^error:\s*/, "");
  } else if (shell) {
    line = Number(shell[1]);
    col = Number(shell[2]);
    message = shell[3];
  } else if (java) {
    line = Number(java[1]);
    col = Number(java[2]);
    message = text.split("\n").slice(1).find((part) => part.trim()) ?? "Invalid Java syntax";
  } else if (sql) {
    line = Number(sql[2]);
    col = Number(sql[3]);
    message = sql[1].startsWith("«EOF»") ? "Unexpected end of input" : sql[1];
  } else if (go) {
    line = Number(go[1]);
    // go/format tries parsing snippets with a synthetic prefix on line one.
    col = line === 1 && !/^\s*package\s/.test(code) ? null : Number(go[2]);
    message = go[3];
  } else if (ruff) {
    const prefix = new TextDecoder("utf-8", { ignoreBOM: true }).decode(new TextEncoder().encode(code).subarray(0, Number(ruff[2] ?? ruff[3])));
    line = prefix.split("\n").length;
    col = prefix.length - prefix.lastIndexOf("\n");
    message = ruff[1];
  } else {
    // 去掉「(3:5)」和后面的代码片段、解析器自己的前缀
    message = text.split("\n")[0].replace(/\s*\(\d+:\d+\)\s*$/, "").replace(/^(?:CssSyntaxError|SyntaxError|Syntax Error): /, "");
  }
  const rows = code.split("\n");
  if (line !== null && (line < 1 || line > rows.length)) {
    line = rows.length;
    col = rows[line - 1].length + 1;
  }
  message = message.replace(/\s+/g, " ").trim();
  return { ok: false, message: message.length > 200 ? message.slice(0, 200) + "…" : message, line, col };
}
