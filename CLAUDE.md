# CLAUDE.md

Guidance for Claude Code (and any AI/human contributor) working in this repo.
Read `HANDOFF.md` for current state and `plans.md` for the roadmap before starting work.

## What QRSnip is

A privacy-first QR code / barcode scanner that reads codes **from the user's screen** (snipping-tool style), from images/PDFs, and from the webcam. Everything runs locally: no server, no accounts, no analytics, nothing uploaded.

Two products share one codebase:

| Product | Status | Distribution |
|---|---|---|
| Browser extension (MV3, Chrome + Firefox) | Shipped, v2.8.0 | Chrome Web Store, Firefox AMO |
| Desktop app (Windows + macOS) | **Planned** — see `plans.md` | GitHub Releases, linked from the GitHub Pages site |

Why desktop: users uninstall because they need to scan codes from outside the browser (e.g. an uninstall-survey answer: "QR codes generated elsewhere, not in the browser"). The extension can only capture the current browser tab.

## Repo layout

Rule: code that works on **every** platform lives in `shared/`; anything specific to one platform lives in that platform's folder. Never copy a shared file into a platform folder.

```
QRSnip/
├── shared/                  # platform-independent — used by extension AND desktop
│   ├── platform/            #   contract.js — the interface every host implements (QRSnipPlatform)
│   ├── core/                #   decoder.js  payload.js  linkcheck.js  i18n.js
│   ├── ui/                  #   cropper.js  camera.js  history.js  settings.js  styles.css  welcome.css  welcome-demo.png
│   ├── fonts/               #   IBM Plex (bundled, no web-font requests)
│   ├── vendor/              #   GENERATED + committed: zxing-decoder.js, zxing_reader.wasm
│   ├── vendor-src/          #   zxing-entry.js — esbuild entry for the vendor bundle
│   └── brand/               #   logo sources for icons and store art; app-icon-{mac,win}.svg are the desktop app icons
├── extension/               # browser extension only (Chrome + Firefox, MV3)
│   ├── manifest.json  background.js  cropper.html  welcome.{html,js}
│   ├── platform.js          #   QRSnipPlatform for browsers (the only shared-facing chrome.* user)
│   ├── _locales/            #   manifest/store strings (14 languages)
│   ├── icons/               #   16/48/128 PNG shipped in the zip
│   └── store/               #   STORE_LISTING.md + assets/ (screenshots, promo) — not shipped
├── desktop/                 # Windows + macOS app (Tauri 2), see plans.md
│   ├── web/                 #   scanner.html + platform.js (QRSnipPlatform), welcome.{html,js} (first-run guide), preferences.{html,js,css} (Settings window), window.css (shared window look), ui-kit.js, shortcut-dialog.js, desktop.css
│   ├── scripts/build-web.mjs#   assembles web/ + shared/ → dist-web/ (git-ignored)
│   └── src-tauri/           #   Rust: capture.rs (xcap), overlay.rs (window), tray.rs (menu bar/tray), camera_window.rs, hotkey.rs (validate/rebind), windows.rs (regular windows, sizing, macOS policy), welcome.rs (first-run), settings_window.rs, settings.rs (hotkey + first-run flag), session.rs, system.rs, platform_native.rs
├── scripts/                 # build tooling (build-extension, build-decoder, permission + shared-purity checks)
├── docs/                    # product brief and discovery copy
├── index.html, uninstall.html   # GitHub Pages site (privacy policy + uninstall survey)
├── pack.sh                  # zips the assembled extension for the stores
├── CLAUDE.md  HANDOFF.md  plans.md
└── dist/  node_modules/     # git-ignored
```

How the pieces fit:

- **The extension zip is flat** (stores need `manifest.json` at the root and the HTML pages load scripts by bare filename). `scripts/build-extension.mjs` assembles `extension/` + `shared/` into `dist/staging-<target>/` using the `LAYOUT` table at the top of the script. Source HTML such as `extension/cropper.html` therefore refers to `decoder.js`, `styles.css`, … which only resolve in the assembled output. **Edit sources in `shared/` or `extension/`, never in `dist/`.**
- **To add a runtime file:** put it in the right folder, add a row to `LAYOUT` in `scripts/build-extension.mjs`, and add its flat name to `RUNTIME_FILES` in `pack.sh` (that list is an independent allowlist; the pack fails if the two disagree).
- **`shared/` never talks to a host directly.** Storage, the screenshot session, closing the scanner, retry, opening links, saving files, language, asset URLs and the shortcut all go through `window.QRSnipPlatform` (contract in `shared/platform/contract.js`, which also validates the implementation at startup). Each platform ships its own `platform.js` loaded **before** any shared script: `extension/platform.js` (chrome.*) and `desktop/web/platform.js` (Tauri commands). To need something new from the host, add it to the contract and to **every** implementation. `npm run check:shared` (run automatically by `npm run pack`) fails if `chrome.*`, `browser.*` or Tauri APIs appear under `shared/`.
- **Desktop flow:** the app is a menu-bar/tray app (macOS: no Dock icon; quit from the tray menu; menu labels are set by the page via `set_tray_labels`, so they follow the in-app language). Hotkey (default Alt+Q / ⌥Q, rebindable in Settings → stored in the app config dir `settings.json`; `hotkey.rs` refuses combos that would hijack everyday keys) or tray "Scan screen". Tray "Scan with camera" opens a small camera window (`camera_window.rs` → `desktop/web/camera.{html,css}` + `camera-window.js`: the shared scanner in camera-only mode, no screenshot/overlay/dock; it closes itself when the camera closes without a result or the result is dismissed). Tray "Settings…" (and the scanner's Settings button) opens a separate Settings window (`settings_window.rs` → `desktop/web/preferences.*`: auto-scan, manual crop, language, launch at login, shortcut, support) — the shared in-overlay Settings panel is only used by the extension. Scan: Rust captures the monitor under the cursor → one borderless always-on-top overlay window (`overlay.rs`) covers exactly that monitor and loads `scanner.html` → the shared scanner UI runs on the frozen screenshot, identical to the extension. Rust keeps the screenshot in `session.rs` until the overlay closes. **First run:** `welcome.rs` opens a normal window (guide + sample QR + macOS Screen Recording step with live permission status); the user presses the hotkey while it is open and scans the sample. The sample QR is rendered per language (`shared/ui/welcome-demo/<locale>.png`, text = `welcome_demo_text` in i18n.js) so the scan result appears in the page's language; after editing those texts run `npm run generate:welcome-codes` (needs the `qrcode` dev dependency) and commit the PNGs. History/review code recognises the sample via `isWelcomeDemoText()`. The flag lives in `settings.json` (`welcome_done`); to see the guide again delete `~/Library/Application Support/io.github.lazizbekdev.qrsnip/settings.json`. While the guide is open the macOS app is a regular app (Dock icon) so the window can come to the front; it returns to menu-bar-only when closed. macOS lacking Screen Recording permission produces the `screen_permission` notice (translated in all 14 languages in `i18n.js`).
- **GitHub Pages** serves the repo root, so `index.html` (privacy policy, linked from the Chrome Web Store) and `uninstall.html` must stay at the root until the site moves to a deployed `site/` folder (Phase 4). `index.html` is also bundled into the extension zip (historical; nothing links to it).
- Generated, committed on purpose: `shared/vendor/*` so store packs work without a rebuild. Regenerate with `npm run build:decoder`.

## Commands

```bash
npm install
npm run build:decoder      # rebuild shared/vendor/ (zxing bundle + wasm)
npm run build:extension    # assemble dist/staging-chrome  ← "Load unpacked" this folder
npm run check:shared       # fail if shared/ uses chrome.*/Tauri APIs directly
npm run pack               # dist/qrsnip-chrome-store.zip
npm run pack:firefox       # dist/qrsnip-firefox.zip (+ AMO source zip)
npm run pack:all
npm run check:permissions  # builds, then audits manifest permissions against the code
npm run generate:welcome-codes  # re-render the per-language sample QR PNGs (shared/ui/welcome-demo/)

# Desktop (needs Rust: https://rustup.rs; run inside desktop/)
cd desktop && npm install
npm run dev                # assemble web assets, build and launch the Tauri app (lives in the menu bar / tray; scan with Alt+Q or the tray menu)
npm run build              # release bundle for THIS OS: macOS .app + .dmg (src-tauri/target/release/bundle/), Windows .exe installer
npm run icons              # regenerate src-tauri/icons from shared/brand/app-icon-{mac,win}.svg
cargo test --lib           # (in desktop/src-tauri) hotkey validation tests

# Windows installers can only be built on Windows: push a tag `desktop-vX.Y.Z` (or run the
# "Desktop release" workflow) and .github/workflows/desktop-release.yml builds macOS (universal)
# + Windows into a draft GitHub Release. To compile-check the Windows code from a Mac:
#   rustup target add x86_64-pc-windows-msvc && cargo check --target x86_64-pc-windows-msvc
#   (needs an `llvm-rc` on PATH; a no-op stub is enough for `check`)
```

**Developing the extension:** run `npm run build:extension`, then in `chrome://extensions` (Developer mode) → Load unpacked → select `dist/staging-chrome`. Re-run the build after each change and click reload. (The repo root is no longer loadable directly.)

**Desktop typography:** `desktop/web/desktop.css` overrides the shared `--qrs-font`/`--qrs-mono` with the platform UI fonts (SF Pro / Segoe UI Variable, system mono) — native look and consistent coverage of all 14 scripts; the extension keeps bundled IBM Plex. Window styling is in `desktop/web/window.css` (+ `preferences.css`).

**Desktop caveats:** the desktop dev binary is unbundled, so macOS attributes Screen Recording/Camera permission to the parent app (terminal/VS Code). Hotkey is global — never use ⌘⇧Q (macOS Log Out). Large `blob:` image URLs rendered blank in WKWebView; the platform hands the scanner a data URL instead (see `desktop/web/platform.js`).

There is no test suite yet. Verify by scanning real codes in the loaded extension. For pure logic (payload parsing, link checks) prefer adding a Node test next to it.

## Hard rules

1. **Privacy promise is the product.** Nothing user-derived (screenshots, decoded text, camera frames, history) may leave the device. No telemetry, no crash reporters, no remote config, no remote code. This applies equally to the desktop app. The only network use allowed in desktop is the update check (version metadata only) — and it must be disclosed in the privacy policy and be user-disableable.
2. **Do not put user/project details in outbound requests** (names, emails, repo-private info).
3. **Chrome Web Store "Yellow Argon" (keyword spam):** never paste long comma-separated lists of barcode formats, payment systems (UPI, PIX, SEPA, PromptPay, …) or standards into any store description in any locale. Use natural language ("QR codes and common barcodes", "payment QR codes from banks and wallets"). This got 2.7.0 rejected. Same discipline applies to the desktop download page and any app-store listing.
4. **Keep permissions minimal.** Don't add `<all_urls>` or new host permissions to the extension. Run `npm run check:permissions` after touching `extension/manifest.json`.
5. **Firefox parity:** extension changes must keep working for Firefox (`IS_FIREFOX` branches in `extension/background.js`; `pack.sh` rewrites the manifest). The Firefox add-on id `qrsnip@lazizbekdev.github.io` must never change.
6. **i18n:** every user-visible string goes through `shared/core/i18n.js` (and `extension/_locales` for manifest strings) in all 14 languages — the desktop app uses the same table and follows the OS language. Untranslated keys must fall back to English, not show raw keys.
7. **Version bumps:** bump the version in `extension/manifest.json`, add "What's new" to `extension/store/STORE_LISTING.md`, then pack. (`package.json` version is stale at 2.2.0 and is not the source of truth.)
8. Don't commit secrets, signing certificates, Apple/Windows credentials, or `.env` files. Signing material lives in GitHub Actions secrets only.

## Metrics caveat

Chrome Web Store installs include ~24/day automated installs from Romania since 2026-10-30. Exclude Romania when judging growth or uninstall rate.

## Conventions

- Plain JS, no framework, no bundler for the extension UI (esbuild is used only for the decoder vendor bundle). Scripts are classic `<script>` globals loaded in order in `extension/cropper.html`, not ES modules.
- Match the existing file style; keep changes small and focused. Comment the *why*, not the what.
- Dark UI, IBM Plex Sans/Mono (bundled in `shared/fonts/`, no web font requests).
- Commits: short imperative subject; existing history uses a mix of `feat:` and sentence style. Releases are single commits titled `Release X.Y.Z: …`.
