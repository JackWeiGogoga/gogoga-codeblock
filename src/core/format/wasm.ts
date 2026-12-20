import { gunzipSync } from "fflate";

/** Compile the bundled asset once. Permit a retry if initialization fails. */
export function wasmFormatter<T>(bytes: Uint8Array, create: (module: WebAssembly.Module) => T | Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= Promise.resolve()
      .then(() => WebAssembly.compile(gunzipSync(bytes)))
      .then(create)
      .catch((error: unknown) => {
        pending = undefined;
        throw error;
      });
    return pending;
  };
}
