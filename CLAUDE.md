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
│   ├── core/                #   decoder.js  payload.js  linkcheck.js  i18n.js
│   ├── ui/                  #   cropper.js  camera.js  history.js  settings.js  styles.css
│   ├── fonts/               #   IBM Plex (bundled, no web-font requests)
│   ├── vendor/              #   GENERATED + committed: zxing-decoder.js, zxing_reader.wasm
│   ├── vendor-src/          #   zxing-entry.js — esbuild entry for the vendor bundle
│   └── brand/               #   logo sources (svg/png) for icons and store art
├── extension/               # browser extension only (Chrome + Firefox, MV3)
│   ├── manifest.json  background.js  cropper.html  welcome.{html,js}  welcome-demo.png
│   ├── _locales/            #   manifest/store strings (14 languages)
│   ├── icons/               #   16/48/128 PNG shipped in the zip
│   └── store/               #   STORE_LISTING.md + assets/ (screenshots, promo) — not shipped
├── desktop/                 # Windows + macOS app (Tauri 2) — Phase 0 spike, see plans.md
│   ├── web/                 #   desktop-only frontend (spike.html/js); shared files are added at build time
│   ├── scripts/build-web.mjs#   assembles web/ + shared/ → dist-web/ (git-ignored)
│   └── src-tauri/           #   Rust: screen capture (xcap), global hotkey
├── scripts/                 # build tooling (build-extension, build-decoder, permission check)
├── docs/                    # product brief and discovery copy
├── index.html, uninstall.html   # GitHub Pages site (privacy policy + uninstall survey)
├── pack.sh                  # zips the assembled extension for the stores
├── CLAUDE.md  HANDOFF.md  plans.md
└── dist/  node_modules/     # git-ignored
```

How the pieces fit:

- **The extension zip is flat** (stores need `manifest.json` at the root and the HTML pages load scripts by bare filename). `scripts/build-extension.mjs` assembles `extension/` + `shared/` into `dist/staging-<target>/` using the `LAYOUT` table at the top of the script. Source HTML such as `extension/cropper.html` therefore refers to `decoder.js`, `styles.css`, … which only resolve in the assembled output. **Edit sources in `shared/` or `extension/`, never in `dist/`.**
- **To add a runtime file:** put it in the right folder, add a row to `LAYOUT` in `scripts/build-extension.mjs`, and add its flat name to `RUNTIME_FILES` in `pack.sh` (that list is an independent allowlist; the pack fails if the two disagree).
- **Shared code still calls `chrome.*` directly** (`settings.js`, `history.js`, `cropper.js`, `camera.js`, `zxing-entry.js`, and one language-detection call in `i18n.js`). Phase 1 in `plans.md` replaces these with a platform adapter so the desktop app can reuse them. Until then, do not add new `chrome.*` calls anywhere in `shared/` — route them through the adapter once it exists.
- **GitHub Pages** serves the repo root, so `index.html` (privacy policy, linked from the Chrome Web Store) and `uninstall.html` must stay at the root until the site moves to a deployed `site/` folder (Phase 4). `index.html` is also bundled into the extension zip (historical; nothing links to it).
- Generated, committed on purpose: `shared/vendor/*` so store packs work without a rebuild. Regenerate with `npm run build:decoder`.

## Commands

```bash
npm install
npm run build:decoder      # rebuild shared/vendor/ (zxing bundle + wasm)
npm run build:extension    # assemble dist/staging-chrome  ← "Load unpacked" this folder
npm run pack               # dist/qrsnip-chrome-store.zip
npm run pack:firefox       # dist/qrsnip-firefox.zip (+ AMO source zip)
npm run pack:all
npm run check:permissions  # builds, then audits manifest permissions against the code

# Desktop (needs Rust: https://rustup.rs; run inside desktop/)
cd desktop && npm install
npm run dev                # assemble web assets, build and launch the Tauri app
npm run build              # release bundle (unsigned until Phase 3)
```

**Developing the extension:** run `npm run build:extension`, then in `chrome://extensions` (Developer mode) → Load unpacked → select `dist/staging-chrome`. Re-run the build after each change and click reload. (The repo root is no longer loadable directly.)

There is no test suite yet. Verify by scanning real codes in the loaded extension. For pure logic (payload parsing, link checks) prefer adding a Node test next to it.

## Hard rules

1. **Privacy promise is the product.** Nothing user-derived (screenshots, decoded text, camera frames, history) may leave the device. No telemetry, no crash reporters, no remote config, no remote code. This applies equally to the desktop app. The only network use allowed in desktop is the update check (version metadata only) — and it must be disclosed in the privacy policy and be user-disableable.
2. **Do not put user/project details in outbound requests** (names, emails, repo-private info).
3. **Chrome Web Store "Yellow Argon" (keyword spam):** never paste long comma-separated lists of barcode formats, payment systems (UPI, PIX, SEPA, PromptPay, …) or standards into any store description in any locale. Use natural language ("QR codes and common barcodes", "payment QR codes from banks and wallets"). This got 2.7.0 rejected. Same discipline applies to the desktop download page and any app-store listing.
4. **Keep permissions minimal.** Don't add `<all_urls>` or new host permissions to the extension. Run `npm run check:permissions` after touching `extension/manifest.json`.
5. **Firefox parity:** extension changes must keep working for Firefox (`IS_FIREFOX` branches in `extension/background.js`; `pack.sh` rewrites the manifest). The Firefox add-on id `qrsnip@lazizbekdev.github.io` must never change.
6. **i18n:** every user-visible string goes through `i18n.js` (and `extension/_locales` for manifest strings) in all 14 languages. Untranslated keys must fall back to English, not show raw keys.
7. **Version bumps:** bump the version in `extension/manifest.json`, add "What's new" to `extension/store/STORE_LISTING.md`, then pack. (`package.json` version is stale at 2.2.0 and is not the source of truth.)
8. Don't commit secrets, signing certificates, Apple/Windows credentials, or `.env` files. Signing material lives in GitHub Actions secrets only.

## Metrics caveat

Chrome Web Store installs include ~24/day automated installs from Romania since 2026-10-30. Exclude Romania when judging growth or uninstall rate.

## Conventions

- Plain JS, no framework, no bundler for the extension UI (esbuild is used only for the decoder vendor bundle). Scripts are classic `<script>` globals loaded in order in `extension/cropper.html`, not ES modules.
- Match the existing file style; keep changes small and focused. Comment the *why*, not the what.
- Dark UI, IBM Plex Sans/Mono (bundled in `shared/fonts/`, no web font requests).
- Commits: short imperative subject; existing history uses a mix of `feat:` and sentence style. Releases are single commits titled `Release X.Y.Z: …`.
