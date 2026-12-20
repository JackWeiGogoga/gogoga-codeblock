import { createFormatter } from "@wasm-fmt/gofmt/factory";
import bytes from "@wasm-fmt/gofmt/wasm";
import { wasmFormatter } from "./wasm";

const ready = wasmFormatter(bytes, createFormatter);

export async function goFormat(code: string): Promise<string> {
  return (await ready()).format(code, "block.go");
}
