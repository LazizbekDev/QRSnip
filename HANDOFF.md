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
- **Platform adapter done (2026-12-23).** `shared/` no longer touches `chrome.*`; hosts implement `QRSnipPlatform` (`extension/platform.js`, `desktop/web/platform.js`). `npm run check:shared` enforces it. Extension verified by: `npm run pack:all`, `check:permissions`, a Node smoke test of `extension/platform.js` against a stub `chrome`. **Not re-tested in a real browser — do a manual scan in Chrome and Firefox before releasing the extension.** The adapter refactor changed shared UI code (cropper, camera, history, settings, payload, i18n), so the next store release carries that risk.
- **Desktop overlay prototype works on macOS arm64** (verified by screenshot on this Mac): launching the app captures the monitor under the cursor, covers it (menu bar and Dock included) with the shared scanner UI, and auto-scan found a QR code in another app (Preview). Hotkey is **Alt+Q / ⌥Q** (same as the extension). Capture ≈ 400 ms in a debug build. English UI shown; language follows the OS.
- **Tray / menu bar added:** macOS menu-bar icon (template image `icons/tray-template.png`), no Dock icon, no scan on launch. Menu: "Scan screen" (⌥Q) and "Quit QRSnip", labels in the in-app language (`tray_scan`/`tray_quit`). Verified: icon shows in the menu bar and launch no longer covers the screen. **Not verified:** clicking the menu items, that the menu is gone from the screenshot (350 ms delay), the overlay getting keyboard focus under the Accessory activation policy, and everything on Windows (left click scan / right click menu, colour icon).
- **Settings + hotkey + login item added:** tray → "Settings…" opens the shared Settings panel (verified by screenshot: language, new "Launch at login" checkbox, shortcut row with ⌥Q and "Set shortcut"; no rate button). "Set shortcut" opens `desktop/web/shortcut-dialog.js` (records a key press → `hotkey_set`). Validation unit tests pass. **Not verified:** actually rebinding (dialog UX, registration, persistence across restart, tray accelerator update), toggling Launch at login (do it with a bundled build, not `npm run dev`), Windows.
- **First-run guide added:** opens once on first launch (flag `welcome_done` in `settings.json`; delete `~/Library/Application Support/io.github.lazizbekdev.qrsnip/settings.json` to see it again). Normal window with intro, where-the-app-lives text (menu bar / tray), macOS Screen Recording step, hotkey + sample QR, "Got it". Verified by screenshot: renders and fits at 520×740, translated; pressing ⌥Q with it open scanned its sample code (the user did this). **Not verified:** the not-yet-allowed state (button → system prompt + Settings pane, restart hint), what happens on a real first install of a bundled app, Windows. Shared `welcome.css` and `welcome-demo.png` now live in `shared/ui/` and the extension's welcome page uses them too — worth a look when you reload the extension.
- **Desktop visual pass (first-run guide + typography):** guide redesigned (left-aligned header with logo, numbered steps, status pill, key caps for the hotkey, footer with primary button, macOS transparent title bar, window height fits content via `welcome_fit`). Whole desktop app now uses the system UI font (see CLAUDE.md). Verified by screenshot for the guide with permission granted. **Not visually checked after the font change:** the scanner overlay, Settings panel, shortcut dialog, and the guide's not-allowed state (taller step 1) and Windows rendering.
- **Settings is now its own window** (`preferences.html`, opened from the tray or the scanner's Settings button; verified by screenshot: switches, language select, launch at login, shortcut key caps + "Set shortcut", support button). The in-overlay Settings panel and the `openPanel` plumbing were removed from the desktop path. New `windows.rs` holds the shared logic for regular windows (create/focus, auto-fit height, macOS regular↔menu-bar policy). **Not verified:** actually toggling each setting, language change re-rendering + tray labels following, "Set shortcut" inside this window, Windows.
- **Sample QR per language:** 14 PNGs in `shared/ui/welcome-demo/` generated by `scripts/generate-welcome-codes.mjs`; every one decodes (with the same zxing engine) to its own language's `welcome_demo_text`. The desktop welcome page picks the image by its language, so the scan result text matches. Not done for the extension's welcome page (still the single English image).
- **Tray → "Scan with camera"** opens its own window (`camera.html` + `camera.css` + `camera-window.js`: video fills the whole 720×540 window, title and hint sit on top/bottom edge gradients, corner-mark viewfinder; the result card fills the window and the window resizes to 480 wide × content height; label reuses `camera_title`, no new strings). Verified by screenshot: live camera feed with the scan frame, no dark overlay behind. **Not verified:** a real scan result inside this window (result modal fit), the close/dismiss behaviour (window should close when the camera is closed without a result or the result is dismissed), Windows, and camera permission in a bundled build. The dock's Camera button still opens the in-overlay camera (over the screenshot), unchanged.
- **Fixed on the way:** `isBlankCapture` could sample an undecoded image (now awaits `decode()` in `cropper.js`; harmless for the extension). Blob-URL screenshots rendered blank in WKWebView → desktop passes a data URL.
- **Not verified by anyone yet** (I could not click or type: macOS Accessibility is not granted to automation): tap-a-code → result modal; copy; open link in the system browser; saving .vcf/.ics through the native dialog; Esc/× closing and focus returning to the previous app; pressing Alt+Q while the app runs; History/Settings panels; camera (needs a bundled build with Info.plist); language switch reload; Retry after the permission notice; any Windows behaviour; multi-monitor and mixed DPI.
- GitHub Pages currently serves `index.html` (privacy policy) and `uninstall.html` from `main` / root at `https://lazizbekdev.github.io/QRSnip/`. No download page yet.
- Open store checklist items from `STORE_LISTING.md`: privacy-policy URL in the Chrome dashboard (old misspelled URL still to be replaced), and the `FORM` block in `uninstall.html` needs Google Form IDs.

## Next step

1. Manual test on this Mac (`cd desktop && npm run dev`; Esc or × closes the overlay): work through the "Not verified" list above and note what breaks. Open a QR on screen first (e.g. `open extension/welcome-demo.png`).
2. Manual test of the extension in Chrome (`npm run build:extension`, load `dist/staging-chrome`) and Firefox, because shared UI code changed.
3. Windows: build and test the same flow (needs a Windows machine or a `windows-latest` CI job). Expect surprises in overlay placement (DPI), always-on-top and fullscreen.
4. Then Phase 2 items from `plans.md`: tray / menu-bar presence with Quit and "Scan now", launch at login, a settings window with hotkey rebinding, first-run guide incl. the Screen Recording explanation, "Scan from clipboard", bundled `.dmg`/installer build.

## Open questions / decisions needed from the owner

1. ~~Stack~~ **Decided: Tauri 2** (owner, 2026-12-23). Electron stays the fallback if the spike finds blocking webview issues.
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
- The old global hotkey in the first spike (⌘⇧Q) is macOS Log Out — never use it.
- Chrome install stats include ~24/day bot installs from Romania (since 2026-10-30) — ignore when evaluating demand for desktop.

## Session log

- **2026-12-23** — Branches: `restructure-shared-extension` (repo split) → `desktop-phase0-spike` (Tauri scaffold, then platform adapter + overlay). Decided to build Windows/macOS desktop apps (GitHub Pages downloads). Created `CLAUDE.md`, `HANDOFF.md`, `plans.md`. Restructured the repo into `shared/` + `extension/`, added `scripts/build-extension.mjs`, updated `pack.sh`/`package.json`; build output verified unchanged.
