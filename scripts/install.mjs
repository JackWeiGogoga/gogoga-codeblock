// Install the build into an explicitly selected test vault.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const targets = process.argv.slice(2);
if (targets.length === 0 && process.env.GOGOGA_CODEBLOCK_TEST_VAULT) {
  targets.push(process.env.GOGOGA_CODEBLOCK_TEST_VAULT);
}
if (targets.length === 0) {
  console.error("Usage: pnpm install-e2e <vault> [<vault> ...]");
  console.error("You can also set GOGOGA_CODEBLOCK_TEST_VAULT to a test vault path.");
  process.exit(1);
}

for (const vault of targets) {
  const configDir = path.join(vault, ".obsidian");
  const pluginDir = path.join(configDir, "plugins", "gogoga-codeblock");
  const enabledPath = path.join(configDir, "community-plugins.json");
  const enabled = existsSync(enabledPath) ? JSON.parse(readFileSync(enabledPath, "utf8")) : [];
  mkdirSync(pluginDir, { recursive: true });
  for (const filename of ["main.js", "manifest.json", "styles.css"]) {
    copyFileSync(path.join("dist", "gogoga-codeblock", filename), path.join(pluginDir, filename));
  }
  if (!enabled.includes("gogoga-codeblock")) {
    writeFileSync(enabledPath, JSON.stringify([...enabled, "gogoga-codeblock"], null, 2));
  }
  console.log("installed →", pluginDir);
}
