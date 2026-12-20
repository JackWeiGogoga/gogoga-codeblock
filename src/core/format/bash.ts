import { createFormatter } from "@wasm-fmt/shfmt/factory";
import bytes from "@wasm-fmt/shfmt/wasm";
import { wasmFormatter } from "./wasm";

const ready = wasmFormatter(bytes, createFormatter);

export async function bashFormat(code: string, indent: { useTabs: boolean; tabWidth: number }): Promise<string> {
  return (await ready()).format(code, "block.bash", { indent: indent.useTabs ? 0 : indent.tabWidth });
}
