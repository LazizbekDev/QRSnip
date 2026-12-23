#!/usr/bin/env node
/**
 * Fails if code under shared/ talks to a host directly instead of going through
 * window.QRSnipPlatform (see shared/platform/contract.js).
 *
 * Only API *calls* are flagged: user-facing strings such as "chrome://extensions"
 * are fine.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SHARED = join(ROOT, "shared");
const SKIP_DIRS = new Set(["vendor", "fonts", "brand"]); // generated / assets
const FORBIDDEN = [
  /\b(?:chrome|browser)\.(?:storage|runtime|tabs|i18n|commands|extension|scripting|action|contextMenus|windows)\b/,
  /__TAURI__/,
  /@tauri-apps\//,
];

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* sources(full);
    } else if (/\.(?:m?js|html)$/.test(entry.name)) {
      yield full;
    }
  }
}

const problems = [];
for (const file of sources(SHARED)) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) return;
      if (FORBIDDEN.some((re) => re.test(line))) {
        problems.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim().slice(0, 100)}`);
      }
    });
}

if (problems.length) {
  console.error("Host-specific API used in shared/ — route it through QRSnipPlatform:\n" + problems.join("\n"));
  process.exit(1);
}
console.log("shared/ is platform-neutral ✔");
