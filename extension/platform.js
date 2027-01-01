// ─── QRSnip · Platform implementation: browser extension ────────────────────
// Chrome and Firefox. The only place (besides background.js and welcome.js) that
// touches chrome.* — see shared/platform/contract.js.

const QRSnipPlatform = (() => {
  const IS_FIREFOX = chrome.runtime.getURL("").startsWith("moz-extension://");
  const CWS_REVIEW_URL =
    "https://chromewebstore.google.com/detail/pjecadbnlcipeofmeammkpchfgeagmmg/reviews";
  /** Firefox Add-ons reviews page. While empty, Firefox never asks for a rating. */
  const AMO_REVIEW_URL = "https://addons.mozilla.org/firefox/addon/qrsnip-qr-code-barcode-scanner/reviews/";

  const sessionId = new URLSearchParams(location.search).get("session");
  const key = /^[a-f0-9-]{36}$/.test(sessionId || "") ? "qrsnip-session:" + sessionId : null;
  const imageKey = key ? key + ":image" : null;
  const sessionArea = chrome.storage.session || chrome.storage.local;

  async function readSession() {
    if (!key) return {};
    const data = await sessionArea.get([key, imageKey]);
    return { ...(data[key] || {}), ...(data[imageKey] ? { capturedImage: data[imageKey] } : {}) };
  }

  async function releaseSession() {
    if (imageKey) await sessionArea.remove(imageKey);
  }

  async function preserveSession(extra) {
    if (!key) return;
    const data = (await sessionArea.get(key))[key];
    if (!data?.scanSource) return;
    const { capturedImage, ...rest } = extra;
    const next = { ...data, ...rest };
    if (capturedImage) {
      delete next.openHint;
      if (next.scanSource === "image-crop") { next.scanSource = "image"; delete next.imageBounds; }
    }
    if (extra.openHint) { await sessionArea.remove(imageKey); next.scanSource = "empty"; }
    await sessionArea.set({ [key]: next, ...(capturedImage ? { [imageKey]: capturedImage } : {}) });
  }

  /** @param {string} message */
  function sendToBackground(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (res) => {
        resolve(chrome.runtime.lastError ? null : (res ?? null));
      });
    });
  }

  return {
    store: IS_FIREFOX ? "firefox" : "chrome",
    reviewUrl: IS_FIREFOX ? AMO_REVIEW_URL : CWS_REVIEW_URL,

    storage: {
      get: (keys) => chrome.storage.local.get(keys),
      set: (items) => chrome.storage.local.set(items),
      remove: (keys) => chrome.storage.local.remove(keys),
    },

    session: {
      read: readSession,
      release: () => void releaseSession().catch(console.warn),
      preserve: preserveSession,
    },

    // The extension page is shown as soon as the tab opens.
    scannerReady: () => {},

    async closeScanner() {
      const res = await sendToBackground({ type: "qrsnip-close" });
      if (!res?.ok) window.close();
    },

    async retryCapture() {
      // On success the background reloads this tab with the fresh capture.
      return (await sendToBackground({ type: "qrsnip-retry" })) ?? { ok: false };
    },

    openExternal(url) {
      if (/^(mailto|tel|sms):/i.test(url)) window.location.href = url;
      else window.open(url, "_blank", "noopener");
    },

    async saveFile({ filename, mime, text }) {
      const blob = new Blob([text], { type: `${mime || "text/plain"};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename || "qrsnip.txt";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    },

    getUILanguage: () => chrome.i18n.getUILanguage(),
    assetUrl: (path) => chrome.runtime.getURL(path),

    shortcut: {
      async getLabel() {
        try {
          const commands = await chrome.commands.getAll();
          return commands.find((c) => c.name === "_execute_action")?.shortcut || null;
        } catch (_) {
          return "Alt+Q";
        }
      },
      // Firefox 137+ can open its shortcut manager; older versions cannot.
      openSettings:
        !IS_FIREFOX || typeof chrome.commands?.openShortcutSettings === "function"
          ? () => {
              if (IS_FIREFOX) void chrome.commands.openShortcutSettings();
              else chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
            }
          : null,
      showHint: !IS_FIREFOX,
    },

    // Chromium only: Firefox gives extensions no way to open these pages.
    openFileAccessSettings: IS_FIREFOX
      ? undefined
      : () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }),
    openCameraSettings: IS_FIREFOX
      ? undefined
      : () =>
          chrome.tabs.create({
            url: `chrome://settings/content/siteDetails?site=${encodeURIComponent(location.origin)}`,
          }),
  };
})();
