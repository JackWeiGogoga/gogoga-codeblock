import { createFormatter } from "@wasm-fmt/clang-format/factory";
import bytes from "@wasm-fmt/clang-format/wasm";
import type { ClangFilename } from "./languages";
import { wasmFormatter } from "./wasm";

const ready = wasmFormatter(bytes, createFormatter);

export async function clangFormat(code: string, filename: ClangFilename, indent: { useTabs: boolean; tabWidth: number }): Promise<string> {
  const style = JSON.stringify({
    BasedOnStyle: "LLVM",
    IndentWidth: indent.tabWidth,
    TabWidth: indent.tabWidth,
    UseTab: indent.useTabs ? "ForIndentation" : "Never",
    // Snippets can rely on directive order and Markdown inside comments.
    SortIncludes: { Enabled: false },
    SortUsingDeclarations: "Never",
    ReflowComments: "Never",
  });
  return (await ready()).format(code, filename, style);
}
