// esbuild packs these exports as gzipped binary data.
declare module "@wasm-fmt/ruff_fmt/wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module "@wasm-fmt/gofmt/wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module "@wasm-fmt/clang-format/wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module "@dprint/rustfmt/plugin.wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module "@wasm-fmt/shfmt/wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
