# plans.md — QRSnip Desktop (Windows + macOS)

Roadmap for taking QRSnip beyond the browser. Status: **Phase 0 + 1 largely done on macOS** — platform adapter in, overlay prototype running with the shared scanner UI. Windows untested. See `HANDOFF.md` for what is verified. Owner decisions pending are listed in `HANDOFF.md`.

## 1. Goal

Let people scan any QR code or barcode **anywhere on their screen** — any app, any window, any monitor — with the same privacy guarantees as the extension: offline, no accounts, no telemetry, nothing uploaded.

Success criteria for v1:

- Global hotkey → screen dims → user drags around a code (or auto-scan highlights codes) → result appears in under ~1 second.
- Installs and runs on Windows 10/11 and macOS 12+ (Apple Silicon + Intel) without the user touching a terminal.
- Reaches feature parity with the extension's core: snip, auto-scan, drop/paste/open image, camera scan, payload actions (link safety check, Wi-Fi, vCard, iCal, payments, products), history, 14 languages.
- Downloadable from the GitHub Pages site with clear Windows/macOS buttons.

Non-goals for v1: Linux builds, mobile, cloud sync, accounts, browser integration beyond what the extension already does.

## 2. Proposed approach

### Stack: Tauri 2 (chosen; Phase 0 confirms)

| | Tauri 2 | Electron |
|---|---|---|
| Installer size | ~5–15 MB | ~80–150 MB |
| Reuse of existing JS/WASM decoder + UI | Yes, runs in the system webview | Yes, runs in bundled Chromium |
| Screen capture | Rust crate (e.g. `xcap`) via a command | `desktopCapturer` (JS) |
| Global hotkey, tray, autostart | Official plugins | Built-in |
| Risk | Webview differences (WebKit on macOS, WebView2 on Windows); more Rust to write | Heavy; Chromium bundled per app |

Why Tauri: the product is small and privacy-focused, a ~10 MB download fits that story, and the UI/decoder code is already framework-free HTML/JS. The webview differences matter mainly for `getUserMedia` (camera) and WASM, both of which need to be verified in the spike. **Fallback: Electron** if the spike shows blocking webview issues.

### Code sharing and repo structure

Done (2026-12-23, see `CLAUDE.md` → Repo layout): the repo is split by platform. Everything that works everywhere is in `shared/` (`core/`, `ui/`, `fonts/`, `vendor/`); the browser extension is in `extension/`; the desktop app will live in `desktop/`. Each platform assembles `shared/` + its own folder into its build output (`scripts/build-extension.mjs` does this for the extension; the desktop build gets an equivalent that feeds Tauri's `frontendDist`). Shared files are never copied into a platform folder.

Remaining work is making `shared/` actually platform-neutral. `shared/ui/*`, `shared/vendor-src/zxing-entry.js` and one call in `shared/core/i18n.js` still use `chrome.*` directly. Introduce a small **platform adapter** (`shared/platform/`) exposing `storage.get/set`, `openExternal(url)`, `getCapturedImage()`, `copyToClipboard()`, `saveFile()`, `getVersion()`, `getAssetUrl(path)`. The extension implements it with `chrome.*` (`extension/platform.js`); desktop implements it with Tauri APIs (`desktop/.../platform.js`). `cropper.js` is refactored to call only the adapter.

## 3. Phases

### Phase 0 — Feasibility spike (≈2–4 days)

Deliverable: throwaway `desktop/` Tauri app (loads files straight from `shared/`) proving the risky parts. Answer, and write results into `HANDOFF.md`:

- [ ] Capture primary display and all monitors, including mixed DPI / scaling (Windows 125–200%, macOS Retina). Coordinates must map exactly between capture pixels and overlay.
- [ ] Fullscreen borderless always-on-top overlay on each monitor that shows the frozen capture and lets the user drag a rectangle.
- [ ] Global shortcut registers (Windows: `Ctrl+Shift+Q`-style; macOS: `⌥Q` conflicts? choose a default and make it configurable).
- [ ] `vendor/zxing-decoder.js` + WASM decode works in WebView2 and WKWebView (CSP: `wasm-unsafe-eval` equivalent).
- [ ] Native `BarcodeDetector` availability in each webview (decoder falls back to ZXing if absent).
- [ ] `getUserMedia` camera works on both; macOS needs `NSCameraUsageDescription` + entitlement.
- [ ] macOS **Screen Recording** permission flow: what the user sees, how to detect denial, how to guide them. Note that macOS shows a prompt once and requires an app restart after granting.
- [ ] Measure: hotkey-to-overlay latency, installer size, idle RAM.

Exit: choose Tauri vs Electron. Write the decision and numbers in `HANDOFF.md`.

### Phase 1 — Platform adapter ✅ (2026-12-23)

- [x] `shared/platform/contract.js` + `extension/platform.js` + `desktop/web/platform.js`.
- [x] `shared/ui/*`, `payload.js`, `i18n.js`, `zxing-entry.js` moved onto the adapter; `npm run check:shared` guards the boundary and runs in `npm run pack`.
- [x] Desktop build script assembles `shared/` + `desktop/web` (`desktop/scripts/build-web.mjs`).
- [ ] Manual regression of the extension in real Chrome and Firefox (only smoke-tested in Node so far).

### Phase 2 — Desktop MVP (≈2–3 weeks)

- [x] Tray/menu-bar app that runs in the background (macOS: menu-bar only, no Dock icon; menu: Scan screen / Quit, translated; Windows: left click scans, right click opens the menu). *Icon appears on macOS; menu clicks and Windows untested.*
- [x] Launch at login (opt-in, off by default; Settings → "Launch at login" via tauri-plugin-autostart). *Untested; in `npm run dev` it would register the unbundled debug binary — test with a bundled build.*
- [x] Hotkey rebinding: Settings → "Set shortcut" records a combination; Rust validates (needs Alt or two modifiers; OS-reserved combos refused), re-registers and persists it. Tray menu has "Settings…" which opens a dedicated Settings window (also reachable from the scanner's dock). *Dialog untested by a human; validation rules are unit-tested (`cargo test --lib`).*
- [x] Global hotkey (Alt+Q / ⌥Q) → capture → overlay → snip → decode → result. Esc cancels. *Prototype: confirmed to show the overlay and auto-detect codes on macOS; the rest of the interaction is untested.*
- [ ] Multi-monitor and multi-DPI correctness.
- [x] Auto-scan highlighting all codes on the captured screen (shared UI, confirmed on macOS); [ ] click-through to the result untested.
- [x] Result view with full payload actions reuses `payload.js`/`linkcheck.js` (links go through `open_external`, files through a native save dialog) — untested end to end.
- [ ] Open/drop/paste image and PDF-derived images; clipboard-image scan (paste a screenshot).
- [ ] Camera scan.
- [ ] Local history + settings (app data dir; same clear/export behavior as extension).
- [x] i18n in all 14 languages incl. RTL — same table as the extension, language follows the OS; new `screen_permission` notice translated.
- [x] First-run guide: a normal window with the hotkey, a macOS Screen Recording step (explanation, live status, button that registers the app and opens System Settings, restart hint) and a sample QR to scan with the hotkey. *Verified by screenshot on macOS in Uzbek (permission already granted there); the not-granted state, the button and Windows are untested.*
- [ ] Friendly failure states (permission denied, protected content/DRM window renders black, no code found).

### Phase 3 — Packaging, signing, CI (≈1 week, overlaps Phase 2)

- [x] (written, never run) GitHub Actions matrix (`windows-latest`, `macos-latest`) building on tag `desktop-vX.Y.Z`, uploading to a GitHub Release (draft until verified).
- [x] macOS arm64 `.app`/`.dmg` built locally; universal + Windows NSIS `.exe` come from CI. [ ] ARM64 Windows later.
- [ ] macOS: Developer ID signing + notarization (hardened runtime, entitlements for camera). Secrets in Actions only.
- [ ] Windows: code signing (Azure Trusted Signing or SignPath; decision in `HANDOFF.md`). Until signed, document the SmartScreen "More info → Run anyway" step on the download page.
- [ ] Publish SHA-256 checksums with each release.
- [ ] Auto-update (Tauri updater, signed update manifest `latest.json` on Releases) — only if owner approves the disclosed update-check call.
- [ ] Versioning: desktop uses its own version line (`desktop-v0.1.0` …) independent of the extension's 2.x.

### Phase 4 — GitHub Pages download site (≈2–3 days)

Pages currently serves the repo root (`index.html` privacy policy, `uninstall.html`). The Chrome Web Store links to this URL, so keep it valid.

- [ ] Move the site into `site/` and deploy it with a GitHub Actions Pages workflow (owner must switch Settings → Pages → Source to "GitHub Actions"; keep `/` and `/uninstall.html` URLs identical so the store links don't break).
- [x] (built as `/download/` + 13 translations, SEO-ready, see HANDOFF) Add `download.html` (or a new landing at `/` that still links prominently to the privacy policy at a stable path — if `index.html` moves, add a redirect and update the store listing in the same release).
- [x] Detect OS from the user agent: primary button for the visitor's OS, plus all-platforms list. Buttons point at the latest GitHub Release assets (resolve `releases/latest` — no server needed).
- [ ] Show version, file size, SHA-256, "Apple Silicon / Intel" chooser, install notes (Gatekeeper, SmartScreen, Screen Recording permission).
- [ ] Short feature list + screenshots/GIF of the desktop snip; link to Chrome/Firefox extension stores.
- [ ] Update the privacy policy to cover the desktop app (no collection; camera/screen-capture use is local; update check if enabled).
- [x] Plain, natural-language copy — no keyword lists (see CLAUDE.md rule 3).
- [ ] Update `uninstall.html` survey and extension welcome/result UI with a "Need to scan outside the browser? Get the desktop app" link (in-extension link only; no tracking params).
- [ ] Update `extension/store/STORE_LISTING.md` / `docs/PRODUCT.md` to mention the desktop app once it ships (natural wording).

### Phase 5 — Beta and launch (≈2 weeks)

- [ ] Private beta with users who asked for it; smoke-test matrix: Windows 10, Windows 11 (scaled DPI, 2 monitors), macOS Intel, macOS Apple Silicon (Retina + external display).
- [ ] Fix capture-offset, permission and hotkey-conflict bugs found.
- [ ] Tag `desktop-v1.0.0`, publish release, flip the download page live.
- [ ] Announce: extension What's-new note, GitHub README, relevant communities. Update the survey to ask whether desktop solved their problem.

### Later (not scheduled)

- Native macOS Liquid Glass for the scanner dock (macOS 26+: `NSGlassEffectView` in a separate transparent window, CSS fallback on older systems). A CSS imitation was built and reverted on 2026-12-23 (commit 6880af2 / its revert) — the default dock stays until this is worth the cost.
- winget and Homebrew cask submissions (needs public repo + stable signed releases).
- Windows ARM64, Linux AppImage.
- Scan from a window or from the clipboard automatically; "scan the whole screen" shortcut; CLI mode.
- Share the decoder engine improvements both ways (extension ↔ desktop) via the shared core.

## 4. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| macOS Screen Recording permission confuses users (prompt, restart, "app wants to record") | High drop-off at first run | Dedicated first-run step, plain-language explanation that capture stays local, detect denial and deep-link to System Settings |
| Unsigned binaries trigger SmartScreen / Gatekeeper | Users abandon install | Budget for Apple Developer ID; pick a Windows signing route early; clear install notes meanwhile |
| Mixed-DPI / multi-monitor coordinate bugs | Wrong crop → no decode | Test on scaled displays in Phase 0; work in physical pixels end-to-end |
| System webview differences (camera, WASM, BarcodeDetector) | Features break on one OS | Spike first; keep Electron as fallback |
| Antivirus false positives on a global-hotkey + screen-capture app | Bad reputation | Signing, SHA-256 checksums, open source repo, no network calls except update check |
| Privacy promise erodes (update checks, crash reports) | Core brand damage | CLAUDE.md rule 1; disclose and gate any network call; no third-party SDKs |
| Maintaining two products | Slower extension releases | Shared core + adapter; one repo; independent version lines |
| Store policy: extension promoting an external download | Chrome Web Store review | Keep the in-extension link as a plain, non-intrusive text link to the project site; check current policy before release |

## 5. Rough timeline

Solo, part-time estimate: Phase 0 → 1 week, Phases 1–3 → ~4–5 weeks, Phase 4 → 3 days, Phase 5 → 2 weeks. Public v1.0 roughly **8 weeks** after spike start, assuming signing decisions are made during Phase 0.

## 6. Definition of done for v1.0

- Signed (or clearly documented unsigned) Windows and macOS installers on a GitHub Release, built by CI from a tag.
- Download page live on GitHub Pages with OS detection, checksums and install notes.
- Privacy policy updated; no network calls other than the (optional, disclosed) update check.
- Manual smoke tests passed on the matrix in Phase 5.
- `HANDOFF.md` updated with release process, signing setup and known issues.
