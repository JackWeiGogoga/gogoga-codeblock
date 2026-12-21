import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

function gzipAsset(bytes) {
  const compressed = gzipSync(bytes, { level: 9 });
  // Normalize the gzip OS byte so desktop and CI builds produce the same bundle.
  compressed[9] = 255;
  return compressed;
}

export const offlineAssets = {
  name: "bundle-offline-assets",
  setup(build) {
    // The selected Shiki language modules export only TextMate grammar data.
    // Serialize and compress that data, including each grammar's embeddings.
    build.onLoad({ filter: /[/\\]@shikijs[/\\]langs[/\\]dist[/\\][^/\\]+\.mjs$/ }, async ({ path }) => {
      const { default: grammars } = await import(pathToFileURL(path).href);
      const packed = gzipAsset(JSON.stringify(grammars)).toString("base64");
      return {
        contents: `import { gunzipSync, strFromU8 } from "fflate";
          export default JSON.parse(strFromU8(gunzipSync(Uint8Array.from(atob(${JSON.stringify(packed)}), char => char.charCodeAt(0)))));`,
        resolveDir: fileURLToPath(new URL("..", import.meta.url)),
        loader: "js",
      };
    });
  },
};
