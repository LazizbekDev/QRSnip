#!/usr/bin/env node
/**
 * Assemble the desktop web assets: desktop/web/ + the files it needs from shared/.
 * Output (desktop/dist-web) is Tauri's `frontendDist`. Never edit it by hand.
 *
 * Mirrors scripts/build-extension.mjs: shared files are copied at build time and
 * never duplicated in the source tree.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(DESKTOP, "..");
const OUT = join(DESKTOP, "dist-web");

/** [source relative to repo root, destination inside dist-web]. */
const LAYOUT = [
  ["desktop/web", "."],
  ["shared/core/decoder.js", "decoder.js"],
  // The wasm must sit next to the page: zxing-entry.js falls back to a relative path.
  ["shared/vendor", "vendor"],
  ["shared/vendor/zxing_reader.wasm", "zxing_reader.wasm"],
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const [from, to] of LAYOUT) {
  const src = join(REPO, from);
  if (!existsSync(src)) throw new Error(`Missing source: ${from}`);
  cpSync(src, join(OUT, to), { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });
}
console.log(`Desktop web assets assembled → ${OUT}`);
