// ─── QRSnip · Local Scan History ────────────────────────────────────────────

const HISTORY_KEY = "scanHistory";
const HISTORY_MAX = 50;
/** True when running as a Firefox add-on (same codebase ships to both stores). */
const IS_FIREFOX = QRSnipPlatform.store === "firefox";
/** Store page to rate the app. Empty (desktop) hides every rating prompt. */
const REVIEW_URL = QRSnipPlatform.reviewUrl;
/** The first-run sample code says the same thing in every language (i18n: welcome_demo_text). */
function isWelcomeDemoText(raw) {
  return Object.values(QRSNIP_STRINGS).some((table) => table.welcome_demo_text === raw);
}
const SUPPORT_URL = "https://www.buymeacoffee.com/lazizcore";

/**
 * @typedef {{ id: string, timestamp: number, format: string, type: string, raw: string, preview: string }} HistoryEntry
 */

/**
 * @returns {Promise<HistoryEntry[]>}
 */
async function getHistory() {
  const data = await QRSnipPlatform.storage.get(HISTORY_KEY);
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
  await QRSnipPlatform.storage.set({ [HISTORY_KEY]: next });
  return next;
}

/**
 * @returns {Promise<void>}
 */
async function clearHistory() {
  await QRSnipPlatform.storage.set({ [HISTORY_KEY]: [] });
}

/**
 * @param {string} id
 * @returns {Promise<HistoryEntry[]>}
 */
async function removeHistoryEntry(id) {
  const list = await getHistory();
  const next = list.filter((e) => e.id !== id);
  await QRSnipPlatform.storage.set({ [HISTORY_KEY]: next });
  return next;
}
