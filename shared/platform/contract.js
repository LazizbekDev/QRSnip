// ─── QRSnip · Platform contract ─────────────────────────────────────────────
// Everything in shared/ talks to the host (browser extension, desktop app, …)
// ONLY through `window.QRSnipPlatform`. Each platform defines that object in its
// own platform.js, loaded before any shared script. This file documents the
// contract and fails fast, with a readable message, if an implementation is
// incomplete.
//
// Never call chrome.*, browser.* or window.__TAURI__ from shared/ — add a method
// here instead (enforced by `npm run check:shared`).

/**
 * @typedef {Object} QRSnipPlatform
 * @property {"chrome"|"firefox"|"desktop"} store  Where this build is distributed.
 * @property {string} reviewUrl   Store page to rate the app; "" hides every rating prompt.
 *
 * @property {Object} storage  Persistent key/value store (settings, history, camera choice).
 * @property {(keys: string|string[]) => Promise<Object>} storage.get
 * @property {(items: Object) => Promise<void>} storage.set
 * @property {(keys: string|string[]) => Promise<void>} storage.remove
 *
 * @property {Object} session  The screenshot (or reason for none) handed to the scanner page.
 * @property {() => Promise<{capturedImage?: string, openHint?: string, openCamera?: boolean, returnUrl?: string, scanSource?: string, imageBounds?: object}>} session.read
 *   capturedImage is anything usable as <img src>. openHint is a notice reason key
 *   (see NOTICE_REASONS in cropper.js). openCamera starts the scanner with the camera open.
 * @property {() => void} session.release     The page has taken over the screenshot; free it.
 * @property {(extra: {capturedImage?: string, openHint?: string}) => Promise<void>} session.preserve
 *   Called right before the page reloads itself (language change) so the same session can be read again.
 *
 * @property {() => void} scannerReady  The scanner UI is built and may be shown to the user.
 * @property {() => Promise<void>} closeScanner  End the scan session and leave the scanner.
 * @property {() => Promise<{ok: boolean, reason?: string}>} retryCapture
 *   Capture again. On ok the platform reloads the scanner page itself.
 *
 * @property {(url: string) => void} openExternal  Open http(s)/mailto/tel/sms/geo links outside the app.
 * @property {(file: {filename: string, mime: string, text: string}) => Promise<boolean>} saveFile
 *   Save text as a file (.vcf, .ics). Resolves false if the user cancelled.
 *
 * @property {() => string} getUILanguage  BCP-47 tag of the host UI language.
 * @property {(path: string) => string} assetUrl  URL of a bundled asset, e.g. "vendor/zxing_reader.wasm".
 *
 * @property {Object} shortcut
 * @property {() => Promise<string|null>} shortcut.getLabel  Human label, or null when unset.
 * @property {(() => void|Promise<void>)|null} shortcut.openSettings  Lets the user change it (the UI re-reads
 *   the label once the promise settles). Null when the user cannot change it from here.
 * @property {boolean} shortcut.showHint  Show the "set it once at chrome://extensions/shortcuts" hint.
 *
 * @property {string} [stringVariant]  Selects host-specific wording: t("key") prefers "key.<variant>"
 *   in i18n.js (e.g. "desktop" drops "browser"/"extension" vocabulary). Omit for the default wording.
 *
 * Optional (undefined when the platform has no such screen):
 * @property {() => void} [openSettingsWindow]  Platforms with a dedicated settings window: the scanner's
 *   Settings button opens it instead of the built-in panel.
 * @property {() => void} [openFileAccessSettings]    Extension: "Allow access to file URLs".
 * @property {() => void} [openCameraSettings]        Site/OS camera permission page.
 * @property {() => void} [openScreenCaptureSettings] OS screen-recording permission page.
 */

(function validatePlatform(p) {
  const need = {
    store: "string",
    reviewUrl: "string",
    scannerReady: "function",
    closeScanner: "function",
    retryCapture: "function",
    openExternal: "function",
    saveFile: "function",
    getUILanguage: "function",
    assetUrl: "function",
  };
  const nested = {
    storage: ["get", "set", "remove"],
    session: ["read", "release", "preserve"],
    shortcut: ["getLabel"],
  };

  const missing = [];
  if (!p) throw new Error("QRSnipPlatform is not defined — load the platform script before shared/ scripts.");
  for (const [key, type] of Object.entries(need)) {
    if (typeof p[key] !== type) missing.push(key);
  }
  for (const [obj, methods] of Object.entries(nested)) {
    for (const m of methods) if (typeof p[obj]?.[m] !== "function") missing.push(`${obj}.${m}`);
  }
  if (missing.length) throw new Error(`QRSnipPlatform is incomplete, missing: ${missing.join(", ")}`);
})(typeof QRSnipPlatform === "undefined" ? undefined : QRSnipPlatform);
