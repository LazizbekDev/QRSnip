// ─── QRSnip · Background Service Worker ──────────────────────────────────────

const CROPPER_URL = () => chrome.runtime.getURL("cropper.html");
const IS_FIREFOX = chrome.runtime.getURL("").startsWith("moz-extension://");

// A scanner owns its own immutable ID; concurrent tabs never share screenshots.
const SESSION_PREFIX = "qrsnip-session:";
const TAB_PREFIX = "qrsnip-tab:";
const sessionStorageArea = chrome.storage.session || chrome.storage.local;
const sessionKey = (id) => SESSION_PREFIX + id;
const imageKey = (id) => SESSION_PREFIX + id + ":image";
const tabKey = (id) => TAB_PREFIX + id;
const LEGACY_SCAN_KEYS = ["sourceTabId", "cropperTabId", "returnUrl", "capturedImage", "scanSource", "openHint"];

async function clearStaleLocalSessions() {
  const values = await chrome.storage.local.get(null);
  const keys = Object.keys(values).filter((k) => LEGACY_SCAN_KEYS.includes(k) ||
    k.startsWith(SESSION_PREFIX) || k.startsWith(TAB_PREFIX));
  if (keys.length) await chrome.storage.local.remove(keys);
}
chrome.runtime.onStartup?.addListener(() => { void clearStaleLocalSessions(); });

function sessionIdFromUrl(url) {
  try {
    const u = new URL(url);
    const id = u.searchParams.get("session");
    return u.href.startsWith(CROPPER_URL() + "?") && /^[a-f0-9-]{36}$/.test(id || "") ? id : null;
  } catch (_) { return null; }
}

async function readScanSession(id) {
  if (!id) return null;
  return (await sessionStorageArea.get(sessionKey(id)))[sessionKey(id)] || null;
}

// Optional one-question survey shown by Chrome after uninstall. Only the
// extension version and browser UI language are passed — no IDs, no usage data.
const UNINSTALL_SURVEY_URL = "https://lazizbekdev.github.io/QRSnip/uninstall.html";

function registerUninstallSurvey() {
  const q = new URLSearchParams({
    v: chrome.runtime.getManifest().version,
    lang: chrome.i18n.getUILanguage(),
  });
  chrome.runtime.setUninstallURL(`${UNINSTALL_SURVEY_URL}?${q}`).catch((err) => {
    console.warn("[QRSnip] setUninstallURL failed:", err);
  });
}

registerUninstallSurvey();

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void chrome.storage.local.remove(LEGACY_SCAN_KEYS);
  // First run only, not on updates.
  if (reason === "install") void chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "qrsnip-scan-image",
      title: chrome.i18n.getMessage("contextMenuScan") || "Scan with QRSnip",
      contexts: ["image"],
    });
  });
});

async function activateFromTab(tab) {
  if (!tab?.id) return;
  await captureAndOpenCropper(tab);
}

chrome.action.onClicked.addListener((tab) => {
  void activateFromTab(tab);
});

// _execute_action (keyboard shortcut) triggers chrome.action.onClicked in production.

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "qrsnip-scan-image") return;
  if (!tab?.id) return openEmptyCropper();
  // Read the already-loaded pixels, never fetch the image again or upload it.
  // Cross-origin canvas restrictions, protected pages and unsupported images
  // gracefully fall back to the visible-tab snipping workflow.
  const image = await readClickedImage(info, tab);
  if (image?.dataUrl) {
    try {
      await openCropperTab(tab, { capturedImage: image.dataUrl, scanSource: "image" });
      return;
    } catch (err) {
      console.warn("[QRSnip] Image session failed; using screen capture:", err);
    }
  }
  await captureAndOpenCropper(tab, image?.bounds);
});

async function readClickedImage(info, tab) {
  if (!info.srcUrl || classifyRestrictedUrl(tab.url)) return null;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [info.frameId ?? 0] },
      args: [info.srcUrl],
      func: (source) => {
        const image = Array.from(document.images).find((i) =>
          i.complete && i.naturalWidth > 0 && (i.currentSrc === source || i.src === source));
        if (!image) return null;
        const rect = image.getBoundingClientRect();
        // Only use viewport coordinates for a top-level frame; iframe coordinates
        // cannot be mapped to the whole-tab screenshot without more permissions.
        const bounds = window === window.top && rect.width > 0 && rect.height > 0
          ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
              viewportWidth: window.innerWidth, viewportHeight: window.innerHeight }
          : null;
        const scale = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        try {
          const data = canvas.toDataURL("image/png");
          return { dataUrl: data.length <= 6_000_000 ? data : null, bounds };
        } catch (_) { return { dataUrl: null, bounds }; }
      },
    });
    const data = result?.result;
    if (!data) return null;
    return { dataUrl: typeof data.dataUrl === "string" && data.dataUrl.startsWith("data:image/png;") ? data.dataUrl : null,
      bounds: data.bounds || null };
  } catch (_) { return null; }
}

async function clearScanSession(id, cropperTabId) {
  const keys = [sessionKey(id), imageKey(id)];
  if (cropperTabId != null) keys.push(tabKey(cropperTabId));
  await sessionStorageArea.remove(keys);
}

async function closeCropperSession(cropperTabId, id) {
  if (!id || cropperTabId == null) return false;
  const session = await readScanSession(id);
  if (!session) return false;
  // Focus the original tab only for an explicit scanner close, not arbitrary tab removal.
  if (session.sourceTabId != null && session.sourceTabId !== cropperTabId) {
    try { await chrome.tabs.update(session.sourceTabId, { active: true }); }
    catch (_) { /* source closed */ }
  }
  await clearScanSession(id, cropperTabId);
  try { await chrome.tabs.remove(cropperTabId); }
  catch (_) { /* already closed */ }
  return true;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const key = tabKey(tabId);
    const id = (await sessionStorageArea.get(key))[key];
    if (id) await clearScanSession(id, tabId);
  })();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const id = sessionIdFromUrl(sender.tab?.url || sender.url);
  if (!id || sender.tab?.id == null) return false;
  if (msg.type === "qrsnip-close") {
    void closeCropperSession(sender.tab.id, id)
      .then((ok) => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === "qrsnip-retry") {
    void retryCapture(sender.tab.id, id)
      .then(sendResponse)
      .catch((err) => {
        console.error("[QRSnip] Retry failed:", err);
        sendResponse({ ok: false });
      });
    return true;
  }
});

/**
 * Why a URL can never be captured by an extension, or null if it can.
 * Shown to the user as a specific explanation instead of a black screen.
 * @param {string|undefined} url
 * @returns {null|"webstore"|"browser_page"|"extension_page"}
 */
function classifyRestrictedUrl(url) {
  if (!url || typeof url !== "string") return null;
  // Our own first-run guide holds a sample code that is meant to be scanned.
  if (url === chrome.runtime.getURL("welcome.html")) return null;
  try {
    const u = new URL(url);
    const proto = u.protocol;
    if (
      [
        "chrome:",
        "brave:",
        "edge:",
        "opera:",
        "vivaldi:",
        "arc:",
        "about:",
        "chrome-search:",
        "chrome-untrusted:",
        "chrome-native:",
        "devtools:",
        "view-source:",
        "resource:",
        "jar:",
      ].includes(proto)
    ) {
      return "browser_page";
    }
    if (proto === "chrome-extension:" || proto === "extension:" || proto === "moz-extension:") {
      return "extension_page";
    }
    const host = u.hostname;
    if (host === "chromewebstore.google.com") return "webstore";
    if (host === "chrome.google.com" && u.pathname.startsWith("/webstore")) return "webstore";
    if (host === "microsoftedge.microsoft.com" && u.pathname.startsWith("/addons")) return "webstore";
  } catch (_) {
    return null;
  }
  return null;
}

/**
 * Map a captureVisibleTab error to a user-facing reason.
 * @param {unknown} err
 * @returns {"webstore"|"browser_page"|"policy"|"rate"|"no_access"|"capture_failed"}
 */
function classifyCaptureError(err) {
  const msg = String(err?.message || err || "");
  if (/gallery cannot be scripted|webstore/i.test(msg)) return "webstore";
  if (/cannot access a [a-z-]+:\/\/ url|chrome:\/\/|edge:\/\/|brave:\/\//i.test(msg)) return "browser_page";
  if (/policy|runtime_blocked_hosts/i.test(msg)) return "policy";
  if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(msg)) return "rate";
  if (/cannot access|activeTab|permission|not allowed/i.test(msg)) return "no_access";
  return "capture_failed";
}

/**
 * Prefer JPEG to reduce chrome.storage.local quota pressure on large / HiDPI screens.
 * @param {number} windowId
 * @param {number} [quality]
 * @returns {Promise<string>}
 */
async function captureVisibleTabDataUrl(windowId, quality = 92, sourceTabId) {
  const isSourceActive = async () => (await chrome.tabs.query({ active: true, windowId }))[0]?.id === sourceTabId;
  if (!(await isSourceActive())) throw new Error("Source tab no longer active");
  let image;
  try {
    image = await chrome.tabs.captureVisibleTab(windowId, {
      format: "jpeg",
      quality,
    });
  } catch (err) {
    if (classifyCaptureError(err) !== "capture_failed") throw err;
    image = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  }
  if (!(await isSourceActive())) throw new Error("Source tab no longer active");
  return image;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function isFileAccessAllowed() {
  // Firefox has no per-extension "file URL" toggle (the API always reports false);
  // activeTab covers the tab the user invoked us on, so just try the capture.
  if (IS_FIREFOX) return true;
  try {
    return await chrome.extension.isAllowedFileSchemeAccess();
  } catch (_) {
    return true;
  }
}

/**
 * Capture the tab and write the cropper session (image, or a reason hint).
 * Never opens a tab.
 * @param {chrome.tabs.Tab} tab
 */
async function captureToSession(tab, id, imageBounds = null) {
  const isFileTab = typeof tab?.url === "string" && tab.url.startsWith("file://");

  const restricted = classifyRestrictedUrl(tab?.url);
  if (restricted) {
    await persistCropperSession(id, tab, { scanSource: "empty", openHint: restricted }, { omitCapture: true });
    return;
  }

  if (isFileTab && !(await isFileAccessAllowed())) {
    await persistCropperSession(id, tab, { scanSource: "empty", openHint: "file_access" }, { omitCapture: true });
    return;
  }

  let dataUrl;
  try {
    try {
      dataUrl = await captureVisibleTabDataUrl(tab.windowId, 92, tab.id);
    } catch (err) {
      // Chrome rate-limits captures to ~2/s; one patient retry is enough.
      if (classifyCaptureError(err) !== "rate") throw err;
      await sleep(650);
      dataUrl = await captureVisibleTabDataUrl(tab.windowId, 92, tab.id);
    }
  } catch (err) {
    console.error("[QRSnip] Capture failed:", err);
    let reason = classifyCaptureError(err);
    if (reason === "rate") reason = "capture_failed";
    if (isFileTab && !IS_FIREFOX) reason = "file_access";
    await persistCropperSession(id, tab, { scanSource: "empty", openHint: reason }, { omitCapture: true });
    return;
  }

  try {
    await persistCropperSession(id, tab, { capturedImage: dataUrl, scanSource: imageBounds ? "image-crop" : "capture", imageBounds });
  } catch (storeErr) {
    console.warn("[QRSnip] Storage set failed, retrying smaller capture:", storeErr);
    try {
      dataUrl = await captureVisibleTabDataUrl(tab.windowId, 72, tab.id);
      await persistCropperSession(id, tab, { capturedImage: dataUrl, scanSource: imageBounds ? "image-crop" : "capture", imageBounds });
    } catch (storeErr2) {
      console.error("[QRSnip] Storage quota exhausted:", storeErr2);
      await persistCropperSession(id, tab, { scanSource: "empty", openHint: "quota" }, { omitCapture: true });
    }
  }
}

async function captureAndOpenCropper(tab, imageBounds = null) {
  const id = crypto.randomUUID();
  await captureToSession(tab, id, imageBounds);
  await createCropperTab(tab, id);
}

async function retryCapture(cropperId, id) {
  const session = await readScanSession(id);
  if (!session?.sourceTabId) return { ok: false, reason: "source_gone" };
  let tab;
  try {
    tab = await chrome.tabs.get(session.sourceTabId);
    await chrome.tabs.update(tab.id, { active: true });
    await sleep(120);
    await captureToSession(tab, id);
    await chrome.tabs.get(cropperId);
    await chrome.tabs.update(cropperId, { active: true });
    await chrome.tabs.reload(cropperId);
    return { ok: true };
  } catch (_) {
    // The scanner might have been closed while recapturing. Do not open a new one.
    try { await chrome.tabs.get(cropperId); }
    catch (_) { await clearScanSession(id, cropperId); }
    return { ok: false, reason: "source_gone" };
  }
}

async function openEmptyCropper(tab) {
  await openCropperTab(tab, { scanSource: "empty" });
}

async function persistCropperSession(id, tab, sessionExtra = {}, { omitCapture = false } = {}) {
  const payload = {
    scanSource: sessionExtra.scanSource || "empty",
    sourceTabId: tab?.id ?? null,
    returnUrl: typeof tab?.url === "string" ? tab.url : "",
  };
  if (sessionExtra.openHint) payload.openHint = sessionExtra.openHint;
  if (sessionExtra.imageBounds) payload.imageBounds = sessionExtra.imageBounds;
  const image = !omitCapture && sessionExtra.capturedImage;
  if (!image) await sessionStorageArea.remove(imageKey(id));
  await sessionStorageArea.set({ [sessionKey(id)]: payload, ...(image ? { [imageKey(id)]: image } : {}) });
  return payload;
}

async function createCropperTab(tab, id) {
  const url = CROPPER_URL() + "?session=" + id;
  const options = { url, active: true };
  if (tab?.id != null) {
    options.index = tab.index + 1;
    options.windowId = tab.windowId;
  }
  try {
    const cropper = await chrome.tabs.create(options);
    await sessionStorageArea.set({ [tabKey(cropper.id)]: id });
    // Closing the tab before the mapping write must not leave orphaned pixels.
    try { await chrome.tabs.get(cropper.id); }
    catch (_) { await clearScanSession(id, cropper.id); }
    return cropper;
  } catch (err) {
    await clearScanSession(id);
    throw err;
  }
}

async function openCropperTab(tab, sessionExtra = {}) {
  const id = crypto.randomUUID();
  await persistCropperSession(id, tab, sessionExtra);
  await createCropperTab(tab, id);
}
