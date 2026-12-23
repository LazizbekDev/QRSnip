# HANDOFF

Living status document. Update the "Current state" and "Next step" sections at the end of every working session so the next person (or Claude session) can resume cold.

_Last updated: 2026-12-23_

## Why we are here

Users keep telling us the extension isn't enough because the codes they need to scan are **outside the browser** (messengers, PDFs in other viewers, desktop apps, video calls, games, remote desktops). One uninstall-survey response: "从其他地方生成的二维码，不是浏览器里产生的二维码" ("QR codes generated elsewhere, not ones produced in the browser").

Decision (2026-12-23): build **desktop apps for Windows and macOS**, distributed as downloads from the GitHub Pages site (binaries hosted on GitHub Releases). Full plan in [`plans.md`](plans.md).

## Current state

- Extension **v2.8.0** is released (camera scanning, first-run guide, better decoding for small/blurry codes). Chrome + Firefox pack scripts work.
- Last commit: `9031139 Release 2.8.0`.
- Untracked in working tree: two `store-assets/Gemini_Generated_Image_*.jpeg` files (promo experiments; not committed, not needed for desktop).
- **Repo restructured (2026-12-23, uncommitted):** shared code → `shared/`, extension-only → `extension/`, store listing/assets → `extension/store/`, brand sources → `shared/brand/`. New `scripts/build-extension.mjs` assembles the flat extension; `pack.sh` uses it. Verified: `npm run pack:all` succeeds and the Chrome staging output is byte-identical to the pre-move build (39 files) except one comment line in the regenerated `zxing-decoder.js` (new source path). `npm run check:permissions` passes.
- **Desktop app: nothing built yet** (`desktop/` does not exist).
- GitHub Pages currently serves `index.html` (privacy policy) and `uninstall.html` from `main` / root at `https://lazizbekdev.github.io/QRSnip/`. No download page yet.
- Open store checklist items from `STORE_LISTING.md`: privacy-policy URL in the Chrome dashboard (old misspelled URL still to be replaced), and the `FORM` block in `uninstall.html` needs Google Form IDs.

## Next step

0. Review and commit the restructure (suggest a branch, one commit; moves show as renames). Reload the unpacked extension from `dist/staging-chrome` and smoke-test a scan in Chrome. Then continue:

Start **Phase 0 (feasibility spike)** from `plans.md`:

1. Create `desktop/` with a minimal Tauri 2 app that (a) captures the primary display, (b) shows it fullscreen, (c) loads the existing `vendor/zxing-decoder.js` + `decoder.js` and decodes a code from the captured image.
2. Record findings on the open questions below in this file.

Do not start the Phase 1 adapter refactor until the spike confirms the stack.

## Open questions / decisions needed from the owner

1. **Stack:** Tauri 2 (recommended: ~10 MB installers, Rust screen capture, reuses the JS/WASM decoder as-is) vs Electron (all-JS, `desktopCapturer`, ~100 MB+). Spike will confirm Tauri before we commit.
2. **App name / bundle id:** keep "QRSnip"? Proposed id `io.github.lazizbekdev.qrsnip` (matches the Firefox id style); changing it later breaks auto-update and macOS permission grants.
3. **Code signing budget:** Apple Developer Program (USD 99/yr) is effectively required for a smooth macOS install. Windows signing options: Azure Trusted Signing (paid, cheap), SignPath Foundation (free for open source — check eligibility; repo has an ISC license), or ship unsigned at first and accept SmartScreen warnings.
4. **Is the repo public?** SignPath, free GitHub Actions minutes for macOS/Windows runners, and Homebrew/winget submissions all assume public. Remote is `github.com/LazizbekDev/QRSnip`.
5. **Auto-update:** include in v1 (needs an update-check network call, which must be disclosed in the privacy policy) or manual-download-only at first?
6. **Monetisation:** the extension has a "Buy Me a Coffee" link. Same for desktop? (No ads, no telemetry either way.)

## Facts a new contributor needs

- Layout and build flow are documented in `CLAUDE.md`. Short version: edit `shared/` or `extension/`; run `npm run build:extension` and load `dist/staging-chrome` unpacked (the repo root is no longer loadable).
- The extension is MV3 with classic-script globals (no modules). `shared/ui/cropper.js` assumes a captured screenshot (`capturedImage` from `chrome.storage.local`) and `chrome.*` APIs; the desktop app needs the adapter from plans.md Phase 1.
- Already platform-neutral: `shared/core/{decoder,payload,linkcheck}.js`, `shared/ui/styles.css`, `shared/fonts`, `shared/vendor`. `shared/core/i18n.js` has one `chrome.i18n.getUILanguage()` call (language detection) that needs the adapter.
- Extension-only: `extension/background.js` (tab capture, context menu, shortcut, uninstall URL), `welcome.*`, `cropper.html`, `_locales`.
- `index.html` (privacy policy) is served by GitHub Pages from the repo root and is also bundled in the extension zip although nothing links to it — candidate for removal from the zip.
- `package.json` version is stale (2.2.0); `extension/manifest.json` is the version source of truth.
- Desktop must preserve the privacy promise: no analytics, no uploads. Only permitted outbound call is an optional update check.
- Chrome install stats include ~24/day bot installs from Romania (since 2026-10-30) — ignore when evaluating demand for desktop.

## Session log

- **2026-12-23** — Decided to build Windows/macOS desktop apps (GitHub Pages downloads). Created `CLAUDE.md`, `HANDOFF.md`, `plans.md`. Restructured the repo into `shared/` + `extension/`, added `scripts/build-extension.mjs`, updated `pack.sh`/`package.json`; build output verified unchanged.
