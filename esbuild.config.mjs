import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { offlineAssets } from "./scripts/offline-assets.mjs";

const production = process.argv.includes("production");

const mainDir = "dist/gogoga-codeblock";
const readNotice = (file) => readFile(new URL(`./docs/${file}`, import.meta.url), "utf8");
const notices = await Promise.all([
  readNotice("third-party-gzip-notice.txt"),
  readNotice("third-party-highlighting-notices.txt"),
]);

const options = {
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.js",
  bundle: true,
  // CodeMirror 用 Obsidian 自带的那份（插件运行时由 Obsidian 提供，版本和它的编辑器一致）
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
  format: "cjs",
  target: "es2020",
  platform: "browser",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  plugins: [offlineAssets],
  minify: production,
  banner: { js: notices.map((s) => s.trimEnd()).join("\n\n").split("\n").map((line) => "// " + line).join("\n") },
};

if (production) {
  const { metafile } = await esbuild.build({ ...options, metafile: true });
  await mkdir(mainDir, { recursive: true });
  await Promise.all([
    copyFile("dist/main.js", `${mainDir}/main.js`),
    copyFile("manifest.json", `${mainDir}/manifest.json`),
    copyFile("styles.css", `${mainDir}/styles.css`),
    writeFile("dist/codeblock-meta.json", JSON.stringify(metafile, null, 2)),
  ]);
} else {
  const context = await esbuild.context(options);
  await context.watch();
}
