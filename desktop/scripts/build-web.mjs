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
  // desktop-only: scanner page + platform implementation
  ["desktop/web", "."],
  // shared: platform contract (validates desktop/web/platform.js at startup)
  ["shared/platform/contract.js", "platform-contract.js"],
  // shared: core logic
  ["shared/core/decoder.js", "decoder.js"],
  ["shared/core/payload.js", "payload.js"],
  ["shared/core/linkcheck.js", "linkcheck.js"],
  ["shared/core/i18n.js", "i18n.js"],
  // shared: scanner UI
  ["shared/ui/cropper.js", "cropper.js"],
  ["shared/ui/camera.js", "camera.js"],
  ["shared/ui/history.js", "history.js"],
  ["shared/ui/settings.js", "settings.js"],
  ["shared/ui/styles.css", "styles.css"],
  ["shared/ui/welcome-demo", "welcome-demo"], // one sample QR per language
  ["shared/brand/icon512.png", "logo.png"],
  ["shared/fonts", "fonts"],
  // shared: bundled decoder; platform.assetUrl() resolves the wasm next to it
  ["shared/vendor", "vendor"],
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const [from, to] of LAYOUT) {
  const src = join(REPO, from);
  if (!existsSync(src)) throw new Error(`Missing source: ${from}`);
  cpSync(src, join(OUT, to), { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });
}
console.log(`Desktop web assets assembled → ${OUT}`);
