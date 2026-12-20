import { createFormatter } from "@wasm-fmt/ruff_fmt/factory";
import bytes from "@wasm-fmt/ruff_fmt/wasm";
import { wasmFormatter } from "./wasm";

const ready = wasmFormatter(bytes, createFormatter);

export async function ruffFormat(code: string, indent: { useTabs: boolean; tabWidth: number }): Promise<string> {
  const { format } = await ready();
  return format(code, "block.py", {
    indent_style: indent.useTabs ? "tab" : "space",
    indent_width: Math.min(255, Math.max(1, indent.tabWidth)),
    line_ending: "lf",
  });
}
