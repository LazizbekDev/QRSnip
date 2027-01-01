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

// Treat credential QR payloads as ephemeral. Never write raw Wi-Fi/OTP secrets
// or a preview of them to disk, including entries written by old releases.
function isSensitiveHistoryEntry(entry) {
  return entry?.type === "wifi" || /^\s*(?:WIFI:|otpauth(?:-migration)?:)/i.test(entry?.raw || "");
}

let localHistoryQueue = Promise.resolve();
function withLocalHistoryLock(task) {
  // Chrome/Firefox extension pages share this lock across scanner tabs.
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("qrsnip-history", task);
  }
  const next = localHistoryQueue.then(task, task);
  localHistoryQueue = next.catch(() => {});
  return next;
}

async function readCleanHistory() {
  const data = await QRSnipPlatform.storage.get(HISTORY_KEY);
  const list = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
  const cleaned = list.filter((entry) => !isSensitiveHistoryEntry(entry));
  if (cleaned.length !== list.length) {
    await QRSnipPlatform.storage.set({ [HISTORY_KEY]: cleaned });
  }
  return cleaned;
}

async function getHistory() {
  return withLocalHistoryLock(readCleanHistory);
}

async function addHistoryEntry({ format, type, raw }) {
  return withLocalHistoryLock(async () => {
    const list = await readCleanHistory();
    if (isSensitiveHistoryEntry({ type, raw }) || isWelcomeDemoText(raw)) return list;
    const preview = (raw || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(), format: format || "unknown", type: type || "text",
      raw: raw || "", preview,
    };
    const next = [item, ...list.filter((entry) => entry.raw !== item.raw)].slice(0, HISTORY_MAX);
    await QRSnipPlatform.storage.set({ [HISTORY_KEY]: next });
    return next;
  });
}

async function clearHistory() {
  return withLocalHistoryLock(() => QRSnipPlatform.storage.set({ [HISTORY_KEY]: [] }));
}

async function removeHistoryEntry(id) {
  return withLocalHistoryLock(async () => {
    const list = await readCleanHistory();
    const next = list.filter((entry) => entry.id !== id);
    await QRSnipPlatform.storage.set({ [HISTORY_KEY]: next });
    return next;
  });
}

const REVIEW_STATE_KEY = "qrsnipReviewState";
const REVIEW_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

// Count eligible scan sessions locally; don't prompt on each result, sample code,
// risky link, or history reopening. No tracking leaves the device.
async function reserveReviewPrompt(now = Date.now()) {
  return withLocalHistoryLock(async () => {
    const data = await QRSnipPlatform.storage.get(REVIEW_STATE_KEY);
    const state = data[REVIEW_STATE_KEY] || {};
    if (state.clicked) return false;
    const scans = (Number(state.scans) || 0) + 1;
    const ready = scans >= 3 && (!state.lastShown || now - state.lastShown >= REVIEW_COOLDOWN_MS);
    await QRSnipPlatform.storage.set({
      [REVIEW_STATE_KEY]: { ...state, scans: ready ? 0 : scans, lastShown: ready ? now : state.lastShown || 0 },
    });
    return ready;
  });
}

async function markReviewClicked() {
  return withLocalHistoryLock(async () => {
    const data = await QRSnipPlatform.storage.get(REVIEW_STATE_KEY);
    await QRSnipPlatform.storage.set({ [REVIEW_STATE_KEY]: { ...(data[REVIEW_STATE_KEY] || {}), clicked: true } });
  });
}
