import { createFromWasmModuleAsync } from "@dprint/formatter";
import bytes from "@dprint/rustfmt/plugin.wasm";
import { wasmFormatter } from "./wasm";

const ready = wasmFormatter(bytes, createFromWasmModuleAsync);

export async function rustFormat(code: string, indent: { useTabs: boolean; tabWidth: number }): Promise<string> {
  const formatter = await ready();
  return formatter.formatText({
    filePath: "block.rs",
    fileText: code,
    overrideConfig: {
      edition: "2024",
      tab_spaces: indent.tabWidth,
      hard_tabs: indent.useTabs,
      reorder_imports: false,
      reorder_modules: false,
    },
  });
}
