#!/usr/bin/env node
/**
 * Renders the product screenshots used on the download pages from the app's real UI code.
 *
 *   npm run build:web --prefix desktop && node scripts/capture-screens.mjs
 *
 * How: the desktop pages (desktop/dist-web) run in a headless Chromium browser with a tiny fake
 * of the Tauri API (site-src/screens/harness-stub.js). The scanner shows a staged "desktop"
 * (site-src/screens/scene.html: an invoice with a QR code) as its frozen screenshot, so the
 * pictures contain no personal data and are reproducible. Output: download/assets/screens/*.jpg.
 *
 * Needs the `agent-browser` CLI (npm i -g agent-browser && agent-browser install) and `sips` (macOS, for JPEGs).
 */
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import QRCode from "qrcode";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCREENS = join(ROOT, "site-src/screens");
const OUT = join(ROOT, "download/assets/screens");
const PAY_URL = "https://pay.northwind.example/invoice/2041";
const SESSION = "qrsnip-screens";
if (!existsSync(join(ROOT, "desktop/dist-web/scanner.html"))) throw new Error("Run `npm run build:web` in desktop/ first");

const work = mkdtempSync(join(tmpdir(), "qrsnip-shots-"));
// Async on purpose: the page is served by this very process, so a blocking call would starve the server.
const run = promisify(execFile);
const ab = (...args) => run("agent-browser", ["--session", SESSION, ...args], { timeout: 60000 });
/** Open `url` at the given viewport (2x), wait until `ready` is truthy in the page, save a PNG. */
const shoot = async (url, file, { width, height, scale = 2, ready }) => {
  await ab("set", "viewport", String(width), String(height), String(scale));
  await ab("open", url);
  if (ready) {
    try {
      await ab("wait", "--fn", ready);
    } catch (err) {
      if (process.env.DEBUG_SHOT) await ab("screenshot", process.env.DEBUG_SHOT).catch(() => {});
      const [errors, logs] = await Promise.all([ab("errors"), ab("console")].map((p) => p.then((r) => r.stdout).catch(() => "")));
      throw new Error(`Page never became ready (${url})\nerrors: ${errors}\nconsole: ${logs}\n${err.message}`);
    }
  }
  await ab("wait", "900"); // let transitions finish
  await ab("screenshot", file);
};
const toJpeg = (png, jpg, maxWidth) => {
  mkdirSync(dirname(jpg), { recursive: true });
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "86", "-Z", String(maxWidth), png, "--out", jpg], { stdio: "ignore" });
};

try {
  // 1. The staged desktop that the scanner will "freeze".
  const qr = await QRCode.toDataURL(PAY_URL, { margin: 1, width: 300, errorCorrectionLevel: "M" });
  writeFileSync(join(work, "scene.html"), readFileSync(join(SCREENS, "scene.html"), "utf8").replace("{{QR}}", qr));
  await shoot(`file://${join(work, "scene.html")}`, join(work, "desk.png"), { width: 1440, height: 900 });

  // 2. The real pages + the fake Tauri layer, served over http (wasm cannot be fetched from file://).
  const site = join(work, "site");
  cpSync(join(ROOT, "desktop/dist-web"), site, { recursive: true });
  for (const f of ["harness-stub.js", "harness-click.js", "harness-frame.js"]) cpSync(join(SCREENS, f), join(site, f));
  cpSync(join(work, "desk.png"), join(site, "desk.png"));
  const withScripts = (page, before, after = []) => {
    let html = readFileSync(join(site, page), "utf8").replace(before, `<script src="harness-stub.js"></script>\n  ${before}`);
    html = html.replace("</body>", `${after.map((s) => `<script src="${s}"></script>`).join("\n")}\n</body>`);
    return html;
  };
  writeFileSync(join(site, "h-scan.html"), withScripts("scanner.html", '<script src="platform.js"></script>'));
  writeFileSync(join(site, "h-result.html"), withScripts("scanner.html", '<script src="platform.js"></script>', ["harness-click.js"]));
  writeFileSync(join(site, "h-settings.html"), withScripts("preferences.html", '<script src="platform.js"></script>', ["harness-frame.js"]));

  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".wasm": "application/wasm", ".woff2": "font/woff2" };
  const server = createServer((req, res) => {
    const file = join(site, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(site) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;

  mkdirSync(OUT, { recursive: true });
  await shoot(`${base}/h-scan.html`, join(work, "scan.png"), { width: 1440, height: 900, ready: "!!document.querySelector('.qrs-autoscan-chip')" });
  await shoot(`${base}/h-result.html`, join(work, "result.png"), { width: 1440, height: 900, ready: "!!document.querySelector('#qrs-modal.qrs-modal--visible')" });
  await shoot(`${base}/h-settings.html`, join(work, "settings.png"), { width: 520, height: 580, ready: "document.getElementById('keys') && document.getElementById('keys').children.length > 0" });
  server.close();
  await ab("close");

  // Full-desktop hero shot, a close-up of the QR + dock, and the result card cropped out of its blurred backdrop.
  // (sips -c <height> <width> --cropOffset <top> <left>, all in the 2x pixels of the 2880x1800 captures)
  const crop = (src, name, h, w, top, left) => {
    execFileSync("sips", ["-c", String(h), String(w), "--cropOffset", String(top), String(left), join(work, src), "--out", join(work, name)], { stdio: "ignore" });
  };
  crop("scan.png", "detail.png", 700, 1760, 1100, 480);
  crop("result.png", "card.png", 960, 1440, 420, 720);
  toJpeg(join(work, "scan.png"), join(OUT, "scan.jpg"), 2400);
  toJpeg(join(work, "detail.png"), join(OUT, "detail.jpg"), 1760);
  toJpeg(join(work, "card.png"), join(OUT, "result.jpg"), 1440);
  toJpeg(join(work, "settings.png"), join(OUT, "settings.jpg"), 1040);
  console.log(`Screenshots written to ${OUT}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
