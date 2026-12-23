#!/usr/bin/env node
/**
 * Regenerate src-tauri/icons from the two app-icon sources in shared/brand/:
 *
 *   app-icon-mac.svg  squircle with Apple's margin and a soft shadow  → icon.icns
 *   app-icon-win.svg  full-bleed rounded square, bolder mark           → icon.ico, PNGs, Store logos
 *
 * The macOS menu-bar glyph (tray-template.png) is hand-made and left alone.
 *
 *   npm run icons
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BRAND = resolve(DESKTOP, "../shared/brand");
const ICONS = join(DESKTOP, "src-tauri/icons");
const WORK = mkdtempSync(join(tmpdir(), "qrsnip-icons-"));

function render(source, name) {
  const out = join(WORK, name);
  execFileSync("npx", ["tauri", "icon", join(BRAND, source), "--output", out], { cwd: DESKTOP, stdio: "inherit" });
  // Mobile sets are not used by this app.
  for (const mobile of ["android", "ios"]) rmSync(join(out, mobile), { recursive: true, force: true });
  return out;
}

try {
  const win = render("app-icon-win.svg", "win");
  const mac = render("app-icon-mac.svg", "mac");

  mkdirSync(ICONS, { recursive: true });
  for (const file of readdirSync(win)) {
    if (file !== "icon.icns") cpSync(join(win, file), join(ICONS, file), { recursive: true });
  }
  if (!existsSync(join(mac, "icon.icns"))) throw new Error("icon.icns was not generated");
  copyFileSync(join(mac, "icon.icns"), join(ICONS, "icon.icns"));
  console.log(`Icons written to ${ICONS}`);
} finally {
  rmSync(WORK, { recursive: true, force: true });
}
