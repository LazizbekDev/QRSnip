// ─── QRSnip · Local Scan History ────────────────────────────────────────────

const HISTORY_KEY = "scanHistory";
const HISTORY_MAX = 50;
/** True when running as a Firefox add-on (same codebase ships to both stores). */
const IS_FIREFOX =
  typeof chrome !== "undefined" &&
  typeof chrome.runtime?.getURL === "function" &&
  chrome.runtime.getURL("").startsWith("moz-extension://");
const CWS_REVIEW_URL =
  "https://chromewebstore.google.com/detail/pjecadbnlcipeofmeammkpchfgeagmmg/reviews";
/**
 * Firefox Add-ons reviews page, e.g. "https://addons.mozilla.org/firefox/addon/<slug>/reviews/".
 * Fill in once the AMO listing is live — while empty, Firefox never asks for a rating.
 */
const AMO_REVIEW_URL = "https://addons.mozilla.org/firefox/addon/qrsnip-qr-code-barcode-scanner/reviews/";
const REVIEW_URL = IS_FIREFOX ? AMO_REVIEW_URL : CWS_REVIEW_URL;
/** Content of the sample code in welcome-demo.png. */
const WELCOME_DEMO_TEXT = "It works! QRSnip read this QR code.";
const SUPPORT_URL = "https://www.buymeacoffee.com/lazizcore";

/**
 * @typedef {{ id: string, timestamp: number, format: string, type: string, raw: string, preview: string }} HistoryEntry
 */

/**
 * @returns {Promise<HistoryEntry[]>}
 */
async function getHistory() {
  const data = await chrome.storage.local.get(HISTORY_KEY);
  return Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
}

/**
 * @param {{ format: string, type: string, raw: string }} entry
 * @returns {Promise<HistoryEntry[]>}
 */
async function addHistoryEntry({ format, type, raw }) {
  const list = await getHistory();
  const preview = (raw || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    format: format || "unknown",
    type: type || "text",
    raw: raw || "",
    preview,
  };
  const next = [item, ...list.filter((e) => e.raw !== item.raw)].slice(0, HISTORY_MAX);
  await chrome.storage.local.set({ [HISTORY_KEY]: next });
  return next;
}

/**
 * @returns {Promise<void>}
 */
async function clearHistory() {
  await chrome.storage.local.set({ [HISTORY_KEY]: [] });
}

/**
 * @param {string} id
 * @returns {Promise<HistoryEntry[]>}
 */
async function removeHistoryEntry(id) {
  const list = await getHistory();
  const next = list.filter((e) => e.id !== id);
  await chrome.storage.local.set({ [HISTORY_KEY]: next });
  return next;
}
