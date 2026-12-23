// ─── QRSnip · Platform implementation: desktop app (Tauri) ──────────────────
// Implements shared/platform/contract.js on top of the Rust commands in
// src-tauri/src. The Rust side owns the screenshot for the whole scan session, so
// a page reload (language change, retry) simply reads it again.

const QRSnipPlatform = (() => {
  const { invoke } = window.__TAURI__.core;
  const STORAGE_PREFIX = "qrsnip:";
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  // camera.html is a plain window that only scans with the camera; scanner.html is the full-screen overlay.
  const IS_CAMERA_WINDOW = document.documentElement.dataset.window === "camera";

  /**
   * "Alt+Q" → "⌥Q" on macOS, "Alt+Q" on Windows. Accelerators are Tauri-style
   * ("Ctrl+Shift+K", "Super+Alt+K"), the same strings the Rust side stores.
   */
  function formatAccelerator(accelerator) {
    const parts = accelerator.split("+");
    const key = parts.pop();
    if (!IS_MAC) return [...parts.map((m) => (m === "Super" ? "Win" : m)), key].join("+");
    const glyph = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Super: "⌘" };
    const order = ["Ctrl", "Alt", "Shift", "Super"];
    return order.filter((m) => parts.includes(m)).map((m) => glyph[m]).join("") + key;
  }

  /** @param {string|string[]} keys */
  const keyList = (keys) => (Array.isArray(keys) ? keys : [keys]);

  // Same semantics as chrome.storage.local for the calls shared/ makes.
  const storage = {
    async get(keys) {
      const out = {};
      for (const key of keyList(keys)) {
        const raw = localStorage.getItem(STORAGE_PREFIX + key);
        if (raw !== null) out[key] = JSON.parse(raw);
      }
      return out;
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) {
        localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      }
    },
    async remove(keys) {
      for (const key of keyList(keys)) localStorage.removeItem(STORAGE_PREFIX + key);
    },
  };

  /** Raw capture from Rust: u32 LE width, u32 LE height, then RGBA bytes. */
  function pixelsToDataUrl(buffer) {
    const header = new DataView(buffer, 0, 8);
    const width = header.getUint32(0, true);
    const height = header.getUint32(4, true);
    const image = new ImageData(new Uint8ClampedArray(buffer, 8, width * height * 4), width, height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").putImageData(image, 0, 0);
    // PNG, not JPEG: compression artefacts would hurt decoding of small codes.
    // A data URL (like the extension's) rather than a blob URL: blob URLs of this
    // size rendered blank in WKWebView.
    return canvas.toDataURL("image/png");
  }

  /** Route links in the UI (rate / support / results) to the system browser. */
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    const href = link?.getAttribute("href") ?? "";
    if (!/^(https?|mailto|tel|sms|geo):/i.test(href)) return;
    event.preventDefault();
    platform.openExternal(href);
  });

  const platform = {
    store: "desktop",
    stringVariant: "desktop",
    // No store page to rate; an empty URL hides every rating prompt.
    reviewUrl: "",

    storage,

    session: {
      async read() {
        if (IS_CAMERA_WINDOW) return { openCamera: true, returnUrl: "" };
        const meta = await invoke("session_meta");
        const data = { openHint: meta.hint ?? undefined, returnUrl: "" };
        if (meta.hasCapture) data.capturedImage = pixelsToDataUrl(await invoke("session_pixels"));
        return data;
      },
      // Rust keeps the screenshot until the scanner closes, so nothing to free or preserve.
      release: () => {},
      preserve: async () => {},
    },

    // The camera window is shown by Rust when it is created; only the overlay shows itself on request.
    scannerReady: () => {
      if (!IS_CAMERA_WINDOW) void invoke("overlay_show");
    },
    closeScanner: () => invoke(IS_CAMERA_WINDOW ? "close_camera_window" : "overlay_close"),

    async retryCapture() {
      try {
        await invoke("retry_capture");
        location.reload();
        return { ok: true };
      } catch (err) {
        console.error("[QRSnip] retry failed:", err);
        return { ok: false };
      }
    },

    openExternal: (url) => void invoke("open_external", { url }),
    saveFile: ({ filename, text }) => invoke("save_text_file", { filename, contents: text }),

    getUILanguage: () => navigator.languages?.[0] || navigator.language || "en",
    // Bundled assets are served next to the page.
    assetUrl: (path) => path,

    shortcut: {
      async getLabel() {
        const accelerator = await invoke("hotkey_get");
        return accelerator ? formatAccelerator(accelerator) : null;
      },
      // Records a new combination (desktop/web/shortcut-dialog.js, loaded after the shared UI).
      openSettings: () => QRSnipDesktop.promptShortcut(),
      showHint: false,
      format: formatAccelerator,
    },

    // Settings live in their own window (settings.html), not on top of the screenshot.
    openSettingsWindow: () => void invoke("open_settings_window"),

    openCameraSettings: () => void invoke("open_system_settings", { target: "camera" }),
    openScreenCaptureSettings: () => void invoke("open_system_settings", { target: "screen_capture" }),
  };

  return platform;
})();
