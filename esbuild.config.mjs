import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { offlineAssets } from "./scripts/offline-assets.mjs";

const production = process.argv.includes("production");

const mainDir = "dist/gogoga-codeblock";
const formatterDir = "dist/gogoga-code-formatter";
const readNotice = (file) => readFile(new URL(`./docs/${file}`, import.meta.url), "utf8");
const [gzipNotice, highlightingNotices, formatterNotices] = await Promise.all([
  readNotice("third-party-gzip-notice.txt"),
  readNotice("third-party-highlighting-notices.txt"),
  readNotice("third-party-notices.txt"),
]);

const common = {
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
};

function pluginBuild(entryPoint, outfile, notices) {
  return {
    ...common,
    entryPoints: [entryPoint],
    outfile,
    banner: { js: [gzipNotice, notices].map((s) => s.trimEnd()).join("\n\n").split("\n").map((line) => "// " + line).join("\n") },
  };
}

const builds = [
  pluginBuild("src/main.ts", "dist/main.js", highlightingNotices),
  // Embed the gzip-compressed Wasm so the formatter ships as one main.js.
  pluginBuild("src/formatter-main.ts", `${formatterDir}/main.js`, formatterNotices),
];

if (production) {
  const [main, formatter] = await Promise.all(builds.map((options) => esbuild.build({ ...options, metafile: true })));
  await mkdir(mainDir, { recursive: true });
  await Promise.all([
    copyFile("dist/main.js", `${mainDir}/main.js`),
    copyFile("manifest.json", `${mainDir}/manifest.json`),
    copyFile("styles.css", `${mainDir}/styles.css`),
    copyFile("formatter/manifest.json", `${formatterDir}/manifest.json`),
    writeFile("dist/codeblock-meta.json", JSON.stringify(main.metafile, null, 2)),
    writeFile("dist/formatter-meta.json", JSON.stringify(formatter.metafile, null, 2)),
  ]);
} else {
  const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
  await Promise.all(contexts.map((context) => context.watch()));
}
