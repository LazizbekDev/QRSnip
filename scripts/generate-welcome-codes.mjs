#!/usr/bin/env node
/**
 * Renders the first-run sample QR code once per language, so scanning it shows the
 * result in the language of the page it sits on.
 *
 * Input:  `welcome_demo_text` in every language table of shared/core/i18n.js
 * Output: shared/ui/welcome-demo/<locale>.png  (committed; rerun after editing the texts)
 *
 *   npm run generate:welcome-codes
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import QRCode from "qrcode";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "shared/ui/welcome-demo");

const context = vm.createContext({ navigator: { language: "en" }, document: { documentElement: {} } });
vm.runInContext(`${readFileSync(join(ROOT, "shared/core/i18n.js"), "utf8")};globalThis.STRINGS = QRSNIP_STRINGS;`, context);

mkdirSync(OUT, { recursive: true });
for (const [locale, table] of Object.entries(context.STRINGS)) {
  const text = table.welcome_demo_text;
  if (!text) throw new Error(`Missing welcome_demo_text for "${locale}"`);
  await QRCode.toFile(join(OUT, `${locale}.png`), text, {
    errorCorrectionLevel: "M",
    margin: 2,
    scale: 8,
    color: { dark: "#000000", light: "#ffffff" },
  });
  console.log(`${locale}.png  ${text}`);
}
