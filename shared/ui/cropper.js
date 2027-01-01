// ─── QRSnip · Cropper Interface ─────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", async () => {
  const settings = await getSettings();
  initI18n(settings.language);

  const data = await QRSnipPlatform.session.read();
  const bgImg = document.getElementById("screenshot-bg");
  const openHint = data.openHint;
  sessionReturnUrl = typeof data.returnUrl === "string" ? data.returnUrl : "";

  if (!data.capturedImage) {
    // Empty state — explain why (if we know) and allow drop/paste/pick.
    bgImg.style.display = "none";
    document.body.classList.add("qrs-empty");
    void initSnip({ empty: true, openHint: openHint || null, startWithCamera: Boolean(data.openCamera) });
    return;
  }

  let directImage = data.scanSource === "image";
  let pendingCrop = data.imageBounds || null;
  bgImg.onload = async () => {
    // onload can fire before a large image is decoded; sampling it earlier reads blank pixels.
    await bgImg.decode().catch(() => {});
    // A tainted cross-origin image cannot be copied from its canvas. Crop the
    // already-captured visible pixels to the clicked image instead.
    if (pendingCrop) {
      const bounds = pendingCrop;
      pendingCrop = null;
      const cropped = cropToImageBounds(bgImg, bounds);
      if (cropped) {
        directImage = true;
        bgImg.src = cropped;
        return;
      }
    }
    // Protected (DRM) video and some secure surfaces capture as solid black.
    if (!directImage && isBlankCapture(bgImg)) {
      bgImg.style.display = "none";
      bgImg.removeAttribute("src");
      document.body.classList.add("qrs-empty");
      void initSnip({ empty: true, openHint: "protected" });
      return;
    }
    void initSnip({ empty: false, openHint: null, directImage });
  };
  bgImg.onerror = () => {
    bgImg.style.display = "none";
    document.body.classList.add("qrs-empty");
    void initSnip({ empty: true, openHint: "capture_failed" });
  };
  bgImg.src = data.capturedImage;

  // The page has the screenshot now; let the platform free its copy.
  QRSnipPlatform.session.release();
});

// Convert CSS viewport coordinates to pixels in the captured screenshot.
function cropToImageBounds(img, bounds) {
  try {
    const { x, y, width, height, viewportWidth, viewportHeight } = bounds;
    if (![x, y, width, height, viewportWidth, viewportHeight].every(Number.isFinite) ||
        width <= 0 || height <= 0 || viewportWidth <= 0 || viewportHeight <= 0) return null;
    const sx = img.naturalWidth / viewportWidth, sy = img.naturalHeight / viewportHeight;
    const left = Math.max(0, Math.floor(x * sx));
    const top = Math.max(0, Math.floor(y * sy));
    const w = Math.min(img.naturalWidth, Math.ceil((x + width) * sx)) - left;
    const h = Math.min(img.naturalHeight, Math.ceil((y + height) * sy)) - top;
    if (w <= 0 || h <= 0) return null;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 4096 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext("2d").drawImage(img, left, top, w, h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch (_) { return null; }
}

// Notice card presets — module scope so initSnip can use them immediately.
const NOTICE_ICONS = {
  lock: `<rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 018 0v3"/><circle cx="12" cy="15.5" r="1.3"/>`,
  shield: `<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z"/><path d="M9 12l2 2 4-4"/>`,
  eyeoff: `<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0112 5c6.5 0 10 7 10 7a17.6 17.6 0 01-3.3 4.2"/><path d="M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>`,
  folder: `<path d="M3 7a2 2 0 012-2h4l2 2.5h8a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/><path d="M12 11v4"/><path d="M10 13h4"/>`,
  alert: `<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>`,
  expand: `<path d="M4 14v6h6"/><path d="M20 10V4h-6"/><path d="M4 20l7-7"/><path d="M20 4l-7 7"/>`,
};

/** reason → presentation. tone: "lock" (by design) | "warn" (try again). */
const NOTICE_REASONS = {
  webstore: { icon: "lock", tone: "lock", eyebrow: "notice_eyebrow_protected", actions: ["choose", "camera", "back"] },
  browser_page: { icon: "shield", tone: "lock", eyebrow: "notice_eyebrow_protected", actions: ["choose", "camera", "back"] },
  extension_page: { icon: "shield", tone: "lock", eyebrow: "notice_eyebrow_protected", actions: ["choose", "camera", "back"] },
  policy: { icon: "lock", tone: "lock", eyebrow: "notice_eyebrow_protected", actions: ["choose", "camera", "back"] },
  file_access: { icon: "folder", tone: "warn", eyebrow: "notice_eyebrow_permission", actions: ["file_settings", "choose"] },
  no_access: { icon: "alert", tone: "warn", eyebrow: "notice_eyebrow_failed", actions: ["retry", "choose"] },
  protected: { icon: "eyeoff", tone: "warn", eyebrow: "notice_eyebrow_blank", actions: ["retry", "choose"] },
  capture_failed: { icon: "alert", tone: "warn", eyebrow: "notice_eyebrow_failed", actions: ["retry", "choose"] },
  screen_permission: { icon: "lock", tone: "warn", eyebrow: "notice_eyebrow_permission", actions: ["screen_settings", "retry", "choose"] },
  quota: { icon: "expand", tone: "warn", eyebrow: "notice_eyebrow_failed", actions: ["choose", "camera", "back"] },
};

const ACTION_ICONS = {
  camera: `<path d="M3 8a2 2 0 012-2h2.5L9 4h6l1.5 2H19a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/><circle cx="12" cy="13" r="3.5"/>`,
  choose: `<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>`,
  retry: `<path d="M21 12a9 9 0 11-3-6.7L21 8"/><path d="M21 3v5h-5"/>`,
  back: `<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>`,
  file_settings: `<path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>`,
};

ACTION_ICONS.screen_settings = ACTION_ICONS.file_settings;

/** URL of the page the user was on (for the notice card's host chip). */
let sessionReturnUrl = "";

/**
 * True when a screenshot is (almost) uniformly black — what Chrome returns for
 * DRM-protected video and some hardware-accelerated / secure surfaces.
 * @param {HTMLImageElement} img
 */
function isBlankCapture(img) {
  try {
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    let max = 0;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += lum;
      if (lum > max) max = lum;
    }
    const mean = sum / (data.length / 4);
    return mean < 8 && max < 32;
  } catch (_) {
    return false;
  }
}

/** Queued until dock toast exists inside initSnip */
let pendingBootstrapToast = null;

function showBootstrapToast(message, type = "error") {
  pendingBootstrapToast = { message, type };
  showEarlyToast(message, type);
}

function showEarlyToast(message, type = "error") {
  try {
    document.getElementById("qrs-toast")?.remove();
    const toast = document.createElement("div");
    toast.id = "qrs-toast";
    toast.className = `qrs-toast qrs-toast--${type} qrs-toast--visible`;
    toast.innerHTML = `<span>${String(message)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")}</span>`;
    document.documentElement.appendChild(toast);
    setTimeout(() => {
      toast.classList.remove("qrs-toast--visible");
      setTimeout(() => toast.remove(), 400);
    }, 4200);
  } catch (_) {
    console.warn("[QRSnip]", message);
  }
}

function initSnip({ empty, openHint, startWithCamera = false, directImage = false }) {
  let overlay = null;
  let isSelecting = false;
  let startX = 0;
  let startY = 0;
  let selBox = null;
  let guideLines = null;
  let modalOpen = false;
  let historyOpen = false;
  let settingsOpen = false;
  let autoScanEnabled = true;
  let manualSnipEnabled = true;
  let autoScanGeneration = 0;
  let reviewCounted = false;
  let autoscanFoundCodes = false;
  let currentResults = [];
  let camera = null;
  let resultFromCamera = false;
  let keyHandler = null;
  let activePointerId = null;
  let activeNotice = null;
  // Camera-window mode (desktop): the page exists only to scan with the camera, so leave when done.
  const exitWhenDone = startWithCamera;

  void getSettings().then((s) => {
    autoScanEnabled = s.autoScanEnabled;
    manualSnipEnabled = s.manualSnipEnabled;
    syncOverlaySnipState();
    if (!empty && directImage) void detectFromImageElement(document.getElementById("screenshot-bg"));
    else if (!empty && autoScanEnabled) void runAutoScan({ autoOpenSingle: QRSnipPlatform.store !== "desktop" });
  });

  buildOverlay();
  // Purge credentials stored by older builds as soon as a scanner opens.
  void getHistory().catch(console.warn);
  bindGlobalDropPaste();
  QRSnipPlatform.scannerReady();
  // Opened straight into the camera (the desktop camera window).
  if (startWithCamera) openCamera();
  initDecoder().catch((err) => {
    console.error("[QRSnip] Decoder init failed:", err);
    showToast(t("toast_decoder_unavailable"), "error");
  });

  if (openHint) {
    showNotice(openHint === "restricted" ? "browser_page" : openHint);
  } else if (pendingBootstrapToast) {
    showToast(pendingBootstrapToast.message, pendingBootstrapToast.type);
    pendingBootstrapToast = null;
  }

  // ─── Overlay ─────────────────────────────────────────────────────────────
  function buildOverlay() {
    overlay = document.createElement("div");
    overlay.id = "qrs-overlay";
    overlay.className = "qrs-overlay--enter";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", t("overlay_aria"));

    guideLines = document.createElement("div");
    guideLines.id = "qrs-guides";
    guideLines.innerHTML = `<div class="qrs-guide-h"></div><div class="qrs-guide-v"></div>`;
    overlay.appendChild(guideLines);

    // Bottom dock — pill glass bar
    const dock = document.createElement("div");
    dock.id = "qrs-dock";
    dock.innerHTML = `
      <span class="qrs-dock-hint" id="qrs-dock-hint" title="${escapeHtml(empty ? t("hint_drop") : t("hint_drag"))}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 7V5a2 2 0 012-2h2"/><path d="M17 3h2a2 2 0 012 2v2"/><path d="M21 17v2a2 2 0 01-2 2h-2"/><path d="M7 21H5a2 2 0 01-2-2v-2"/>
        </svg>
        <span class="qrs-dock-hint-text">${escapeHtml(empty ? t("hint_drop") : t("hint_drag"))}</span>
      </span>
      <span class="qrs-dock-sep" aria-hidden="true"></span>
      <kbd class="qrs-kbd">Esc</kbd>
      <span class="qrs-dock-muted">${escapeHtml(t("cancel"))}</span>
      <span class="qrs-dock-spacer"></span>
      <button type="button" class="qrs-tool-btn qrs-tool-btn--camera" id="qrs-camera-btn" title="${escapeHtml(t("camera_title"))}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ACTION_ICONS.camera}</svg>
        ${escapeHtml(t("camera_btn"))}
      </button>
      <button type="button" class="qrs-tool-btn" id="qrs-history-btn" title="${escapeHtml(t("scan_history"))}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>
        </svg>
        ${escapeHtml(t("history"))}
      </button>
      <button type="button" class="qrs-tool-btn" id="qrs-settings-btn" title="${escapeHtml(t("settings"))}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12.22 2h-.44a2 2 0 00-2 2v.18a2 2 0 01-1 1.73l-.43.25a2 2 0 01-2 0l-.15-.08a2 2 0 00-2.73.73l-.22.38a2 2 0 00.73 2.73l.15.1a2 2 0 011 1.72v.51a2 2 0 01-1 1.74l-.15.09a2 2 0 00-.73 2.73l.22.38a2 2 0 002.73.73l.15-.08a2 2 0 012 0l.43.25a2 2 0 011 1.73V20a2 2 0 002 2h.44a2 2 0 002-2v-.18a2 2 0 011-1.73l.43-.25a2 2 0 012 0l.15.08a2 2 0 002.73-.73l.22-.39a2 2 0 00-.73-2.73l-.15-.08a2 2 0 01-1-1.74v-.5a2 2 0 011-1.74l.15-.09a2 2 0 00.73-2.73l-.22-.38a2 2 0 00-2.73-.73l-.15.08a2 2 0 01-2 0l-.43-.25a2 2 0 01-1-1.73V4a2 2 0 00-2-2z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
        ${escapeHtml(t("settings"))}
      </button>
      <button type="button" class="qrs-tool-btn qrs-tool-btn--icon" id="qrs-close-tool" title="${escapeHtml(t("close"))}" aria-label="${escapeHtml(t("close"))}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    `;
    overlay.appendChild(dock);

    selBox = document.createElement("div");
    selBox.id = "qrs-selbox";
    selBox.innerHTML = `
      <span class="qrs-sel-corner qrs-sel-corner--tl" aria-hidden="true"></span>
      <span class="qrs-sel-corner qrs-sel-corner--tr" aria-hidden="true"></span>
      <span class="qrs-sel-corner qrs-sel-corner--bl" aria-hidden="true"></span>
      <span class="qrs-sel-corner qrs-sel-corner--br" aria-hidden="true"></span>
    `;
    overlay.appendChild(selBox);

    document.documentElement.appendChild(overlay);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => overlay.classList.add("qrs-overlay--visible"));
    });

    overlay.addEventListener("pointerdown", onPointerDown);
    overlay.addEventListener("pointermove", onPointerMove);
    overlay.addEventListener("pointerup", onPointerUp);
    overlay.addEventListener("pointercancel", onPointerUp);
    keyHandler = onKeyDown;
    document.addEventListener("keydown", keyHandler);

    document.getElementById("qrs-camera-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openCamera();
    });
    document.getElementById("qrs-history-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openHistoryPanel();
    });
    document.getElementById("qrs-settings-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openSettingsPanel();
    });
    document.getElementById("qrs-close-tool").addEventListener("click", (e) => {
      e.stopPropagation();
      closeWindow();
    });
  }

  function closeWindow() {
    void QRSnipPlatform.closeScanner();
  }

  function canManualSnip() {
    if (!autoScanEnabled) return true;
    if (!manualSnipEnabled && autoscanFoundCodes) return false;
    return true;
  }

  function syncOverlaySnipState() {
    if (!overlay) return;
    overlay.classList.toggle("qrs-overlay--nosnip", !canManualSnip());
    if (!canManualSnip()) {
      overlay.classList.remove("qrs-overlay--selecting");
      selBox?.classList.remove("qrs-selbox--active");
    }
  }

  // ─── Notice card (why there is no screenshot) ────────────────────────────
  function svgIcon(paths, size) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  }

  function noticeHost() {
    try {
      const u = new URL(sessionReturnUrl);
      if (u.protocol === "file:") return decodeURIComponent(u.pathname.split("/").pop() || "file");
      if (u.protocol === "http:" || u.protocol === "https:") return u.hostname;
      return `${u.protocol}//${u.hostname}`;
    } catch (_) {
      return "";
    }
  }

  function pasteShortcutLabel() {
    return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? "⌘V" : "Ctrl+V";
  }

  function showNotice(reason) {
    const cfg = NOTICE_REASONS[reason] || NOTICE_REASONS.capture_failed;
    if (!NOTICE_REASONS[reason]) reason = "capture_failed";
    activeNotice = reason;
    document.getElementById("qrs-notice")?.remove();

    const host = noticeHost();
    const actionLabel = {
      choose: t("notice_action_choose"),
      camera: t("camera_title"),
      retry: t("notice_action_retry"),
      back: t("notice_action_back"),
      file_settings: t("notice_action_file_settings"),
      screen_settings: t("notice_action_screen_settings"),
    };

    const buttons = cfg.actions
      .map(
        (a, i) => `
        <button type="button" class="qrs-notice-btn ${i === 0 ? "qrs-notice-btn--primary" : ""}" data-action="${a}">
          ${svgIcon(ACTION_ICONS[a], 15)}
          <span>${escapeHtml(actionLabel[a])}</span>
        </button>`
      )
      .join("");

    const card = document.createElement("div");
    card.id = "qrs-notice";
    card.className = `qrs-notice qrs-notice--${cfg.tone}`;
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-labelledby", "qrs-notice-title");
    card.setAttribute("aria-describedby", "qrs-notice-body");
    card.innerHTML = `
      <div class="qrs-notice-glow" aria-hidden="true"></div>
      <div class="qrs-notice-icon">${svgIcon(NOTICE_ICONS[cfg.icon], 26)}</div>
      <div class="qrs-notice-eyebrow">${escapeHtml(t(cfg.eyebrow))}</div>
      <h2 class="qrs-notice-title" id="qrs-notice-title">${escapeHtml(t(`notice_${reason}_title`))}</h2>
      <p class="qrs-notice-body" id="qrs-notice-body">${escapeHtml(t(`notice_${reason}_body`))}</p>
      ${
        host
          ? `<div class="qrs-notice-host" dir="ltr">${svgIcon(NOTICE_ICONS.lock, 12)}<span>${escapeHtml(host)}</span></div>`
          : ""
      }
      <div class="qrs-notice-actions">${buttons}</div>
      <div class="qrs-notice-foot">
        <span>${escapeHtml(t("notice_alt"))}</span>
        <kbd class="qrs-kbd">${escapeHtml(pasteShortcutLabel())}</kbd>
      </div>
      <input type="file" accept="image/*" id="qrs-notice-file" hidden>
    `;
    overlay.appendChild(card);
    overlay.classList.add("qrs-overlay--notice");

    const fileInput = card.querySelector("#qrs-notice-file");
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (file) void loadImageFile(file);
    });

    card.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      e.stopPropagation();
      const action = btn.dataset.action;
      if (action === "choose") fileInput.click();
      else if (action === "camera") openCamera();
      else if (action === "back") closeWindow();
      else if (action === "file_settings") QRSnipPlatform.openFileAccessSettings?.();
      else if (action === "screen_settings") QRSnipPlatform.openScreenCaptureSettings?.();
      else if (action === "retry") retryFromNotice(btn);
    });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        card.classList.add("qrs-notice--visible");
        card.querySelector(".qrs-notice-btn--primary")?.focus({ preventScroll: true });
      });
    });
  }

  function retryFromNotice(btn) {
    if (btn.classList.contains("qrs-notice-btn--busy")) return;
    btn.classList.add("qrs-notice-btn--busy");
    void QRSnipPlatform.retryCapture().then((res) => {
      // On success the platform reloads this page with the fresh capture.
      if (!res?.ok) {
        btn.classList.remove("qrs-notice-btn--busy");
        showToast(t(res?.reason === "source_gone" ? "notice_source_gone" : "toast_capture_failed"), "error");
      }
    });
  }

  function hideNotice() {
    activeNotice = null;
    overlay?.classList.remove("qrs-overlay--notice");
    const card = document.getElementById("qrs-notice");
    if (!card) return;
    card.classList.remove("qrs-notice--visible");
    setTimeout(() => card.remove(), 220);
  }

  // ─── Pointer (mouse + touch + pen) ───────────────────────────────────────
  function onPointerDown(e) {
    if (modalOpen || historyOpen || settingsOpen) return;
    if (
      e.target.closest("#qrs-dock") ||
      e.target.closest("#qrs-notice") ||
      e.target.closest("#qrs-history-panel") ||
      e.target.closest("#qrs-settings-panel") ||
      e.target.closest(".qrs-autoscan-chip")
    ) {
      return;
    }
    if (activeNotice) return;
    if (!canManualSnip()) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    e.preventDefault();
    activePointerId = e.pointerId;
    try {
      overlay.setPointerCapture(e.pointerId);
    } catch (_) {}

    ++autoScanGeneration;
    clearAutoscanChips();
    overlay.classList.remove("qrs-overlay--autoscan");
    isSelecting = true;
    startX = e.clientX;
    startY = e.clientY;
    updateSelBox(startX, startY, 0, 0);
    selBox.classList.add("qrs-selbox--active");
    overlay.classList.add("qrs-overlay--selecting");
    document.getElementById("qrs-dock")?.classList.add("qrs-dock--hidden");
  }

  function onPointerMove(e) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;

    const gh = guideLines.querySelector(".qrs-guide-h");
    const gv = guideLines.querySelector(".qrs-guide-v");
    if (gh) gh.style.top = e.clientY + "px";
    if (gv) gv.style.left = e.clientX + "px";

    if (!isSelecting) return;
    const x = Math.min(e.clientX, startX);
    const y = Math.min(e.clientY, startY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);
    updateSelBox(x, y, w, h);
  }

  function onPointerUp(e) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    if (activePointerId !== null) {
      try {
        overlay.releasePointerCapture(activePointerId);
      } catch (_) {}
      activePointerId = null;
    }

    if (!isSelecting) return;
    isSelecting = false;

    const x = Math.min(e.clientX, startX);
    const y = Math.min(e.clientY, startY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);

    if (w < 10 || h < 10) {
      resetSelection();
      if (autoScanEnabled) void runAutoScan();
      return;
    }

    guideLines.style.display = "none";
    overlay.classList.add("qrs-overlay--frozen");
    captureSelection({ x, y, width: w, height: h });
  }

  function onKeyDown(e) {
    if (e.key === "Escape") {
      if (camera) {
        camera.close();
        return;
      }
      if (settingsOpen) {
        closeSettingsPanel();
        return;
      }
      if (historyOpen) {
        closeHistoryPanel();
        return;
      }
      if (modalOpen) {
        const modal = document.getElementById("qrs-modal");
        if (modal) dismissModal(modal, false);
        return;
      }
      closeWindow();
      return;
    }

    if (!modalOpen || camera) return;
    if (e.key === "c" || e.key === "C") {
      if (e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      const copyBtn = document.getElementById("qrs-copy-btn");
      const primaryBtn = document.getElementById("qrs-primary-btn");
      if (copyBtn) copyBtn.click();
      else if (primaryBtn) primaryBtn.click();
    }
    if (e.key === "Enter") {
      if (e.target instanceof Element && e.target.closest("button, a, input, select, textarea")) return;
      e.preventDefault();
      const primary = document.getElementById("qrs-primary-btn");
      if (primary) primary.click();
      else document.getElementById("qrs-copy-btn")?.click();
    }
  }

  function updateSelBox(x, y, w, h) {
    selBox.style.left = x + "px";
    selBox.style.top = y + "px";
    selBox.style.width = w + "px";
    selBox.style.height = h + "px";
  }

  function resetSelection() {
    selBox.classList.remove("qrs-selbox--active");
    overlay.classList.remove("qrs-overlay--selecting");
    overlay.classList.remove("qrs-overlay--frozen");
    guideLines.style.display = "block";
    document.getElementById("qrs-dock")?.classList.remove("qrs-dock--hidden");
    document.querySelector(".qrs-scan-wrap")?.remove();
  }

  function scanAgain() {
    if (resultFromCamera) {
      document.getElementById("qrs-modal")?.remove();
      modalOpen = false;
      openCamera();
      return;
    }
    const modal = document.getElementById("qrs-modal");
    if (modal) modal.remove();
    resetSelection();
    clearAutoscanChips();
    overlay?.classList.remove("qrs-overlay--autoscan");
    modalOpen = false;
    if (autoScanEnabled) void runAutoScan();
  }

  // ─── Image coordinate helpers (object-fit: contain, top-left) ───────────
  function getDisplayedImageRect(img) {
    const elW = img.clientWidth;
    const elH = img.clientHeight;
    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;
    const scale = Math.min(elW / natW, elH / natH);
    return {
      x: 0,
      y: 0,
      width: natW * scale,
      height: natH * scale,
      scale,
    };
  }

  function viewportRectToNatural(img, rect) {
    const disp = getDisplayedImageRect(img);
    const scale = disp.scale;
    return {
      x: (rect.x - disp.x) / scale,
      y: (rect.y - disp.y) / scale,
      width: rect.width / scale,
      height: rect.height / scale,
    };
  }

  function naturalBboxToViewport(img, bbox) {
    const disp = getDisplayedImageRect(img);
    const scale = disp.scale;
    return {
      cx: disp.x + (bbox.x + bbox.width / 2) * scale,
      cy: disp.y + (bbox.y + bbox.height / 2) * scale,
      width: bbox.width * scale,
      height: bbox.height * scale,
    };
  }

  function truncatePreview(text, max) {
    const s = String(text || "");
    if (s.length <= max) return s;
    return s.slice(0, max - 1) + "…";
  }

  function setDockHintText(text) {
    const hint = document.getElementById("qrs-dock-hint");
    if (!hint) return;
    hint.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 7V5a2 2 0 012-2h2"/><path d="M17 3h2a2 2 0 012 2v2"/><path d="M21 17v2a2 2 0 01-2 2h-2"/><path d="M7 21H5a2 2 0 01-2-2v-2"/>
      </svg>
      <span class="qrs-dock-hint-text">${escapeHtml(text)}</span>`;
    hint.title = text;
  }

  function clearAutoscanChips() {
    overlay?.querySelectorAll(".qrs-autoscan-chip").forEach((el) => el.remove());
    document.getElementById("qrs-autoscan-fx")?.remove();
    autoscanFoundCodes = false;
    syncOverlaySnipState();
  }

  function ensureAutoscanFx() {
    let fx = document.getElementById("qrs-autoscan-fx");
    if (fx) return fx;

    fx = document.createElement("div");
    fx.id = "qrs-autoscan-fx";
    fx.className = "qrs-autoscan-fx";
    fx.innerHTML = `
      <div class="qrs-autoscan-dim" aria-hidden="true"></div>
      <div class="qrs-autoscan-noise" aria-hidden="true"></div>
      <div class="qrs-autoscan-border" aria-hidden="true"></div>
      <div class="qrs-autoscan-pulse" aria-hidden="true"></div>
    `;
    overlay.insertBefore(fx, overlay.firstChild);
    return fx;
  }

  function startAutoscanFx() {
    const fx = ensureAutoscanFx();
    overlay.insertBefore(fx, overlay.firstChild);
    fx.classList.remove("qrs-autoscan-fx--done");
    fx.classList.add("qrs-autoscan-fx--scanning");
    return fx;
  }

  function finishAutoscanFx() {
    const fx = document.getElementById("qrs-autoscan-fx");
    if (!fx) return;
    fx.classList.remove("qrs-autoscan-fx--scanning");
    fx.classList.add("qrs-autoscan-fx--done");
  }

  function autoscanDockHint(count) {
    if (count === 0) {
      return empty ? t("hint_drop") : t("hint_no_codes");
    }
    if (canManualSnip()) {
      return count === 1 ? t("hint_one_found") : t("hint_many_found", { n: count });
    }
    return count === 1 ? t("hint_one_tap") : t("hint_many_tap", { n: count });
  }

  function autoscanChipIcon(type) {
    return typeGlyph(type).replace(/width="18" height="18"/g, 'width="14" height="14"');
  }

  async function openAutoscanResult(det) {
    const parsed = parsePayload(det.rawValue, det.format);
    currentResults = [parsed];
    resultFromCamera = false;
    showResultModal(parsed);
    saveResultsToHistory([parsed]);
  }

  function renderAutoscanChips(detections) {
    overlay?.querySelectorAll(".qrs-autoscan-chip").forEach((el) => el.remove());

    const img = document.getElementById("screenshot-bg");

    detections.forEach((det, index) => {
      const parsed = parsePayload(det.rawValue, det.format);
      const vp = naturalBboxToViewport(img, det.bbox);
      const preview = truncatePreview(parsed.display, 32);

      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "qrs-autoscan-chip";
      chip.style.left = `${vp.cx}px`;
      chip.style.top = `${vp.cy}px`;
      chip.style.animationDelay = `${index * 45}ms`;
      chip.innerHTML = `
        <span class="qrs-autoscan-chip-icon" aria-hidden="true">${autoscanChipIcon(parsed.type)}</span>
        <span class="qrs-autoscan-chip-text">${escapeHtml(preview)}</span>
      `;
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        void openAutoscanResult(det);
      });
      overlay.appendChild(chip);
    });
  }

  async function runAutoScan({ enhance = false, autoOpenSingle = false } = {}) {
    if (modalOpen) return;
    const generation = ++autoScanGeneration;

    const img = document.getElementById("screenshot-bg");
    if (!img?.src || img.style.display === "none" || !img.naturalWidth) return;

    const imageSource = img.src;
    autoscanFoundCodes = false;
    clearAutoscanChips();
    overlay.classList.add("qrs-overlay--autoscan");
    syncOverlaySnipState();
    startAutoscanFx();
    setDockHintText(t("hint_detecting"));


    try {
      await initDecoder();
      const detections = await detectCodesWithBounds(img, { enhance });
      if (generation !== autoScanGeneration || img.src !== imageSource || modalOpen || isSelecting) return;

      finishAutoscanFx();

      if (!detections.length) {
        overlay.classList.remove("qrs-overlay--autoscan");
        document.getElementById("qrs-autoscan-fx")?.remove();
        setDockHintText(autoscanDockHint(0));
        showToast(t("toast_no_codes_area"), "info");
        return;
      }

      autoscanFoundCodes = true;
      syncOverlaySnipState();
      renderAutoscanChips(detections);
      setDockHintText(autoscanDockHint(detections.length));
      if (autoOpenSingle && !historyOpen && !settingsOpen && detections.length === 1) void openAutoscanResult(detections[0]);
    } catch (err) {
      if (generation !== autoScanGeneration || img.src !== imageSource) return;
      console.error("[QRSnip] Auto-scan failed:", err);
      finishAutoscanFx();
      overlay.classList.remove("qrs-overlay--autoscan");
      document.getElementById("qrs-autoscan-fx")?.remove();
      autoscanFoundCodes = false;
      syncOverlaySnipState();
      setDockHintText(t("hint_drag"));
      showToast(t("toast_autoscan_failed"), "error");
    }

  }

  // ─── Capture & Decode ────────────────────────────────────────────────────
  async function captureSelection(rect) {
    const generation = ++autoScanGeneration;
    clearAutoscanChips();
    overlay?.classList.remove("qrs-overlay--autoscan");

    const scanEl = buildScanAnimation(rect);
    overlay.appendChild(scanEl);

    scanEl.style.setProperty("--qrs-scan-ms", "160ms");

    const img = document.getElementById("screenshot-bg");
    if (!img || !img.src || img.style.display === "none") {
      scanEl.remove();
      showToast(t("toast_no_image"), "info");
      resetSelection();
      return;
    }

    const nat = viewportRectToNatural(img, rect);
    const x = Math.max(0, Math.floor(nat.x));
    const y = Math.max(0, Math.floor(nat.y));
    const width = Math.min(img.naturalWidth, Math.ceil(nat.x + nat.width)) - x;
    const height = Math.min(img.naturalHeight, Math.ceil(nat.y + nat.height)) - y;
    if (width <= 0 || height <= 0) {
      scanEl.remove();
      showToast(t("toast_no_code_crop"), "info");
      resetSelection();
      return;
    }
    const scale = Math.min(1, 4096 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(img, x, y, width, height, 0, 0, canvas.width, canvas.height);
    try { await detectFromCanvas(canvas, generation); }
    finally { scanEl.remove(); }
  }

  function saveResultsToHistory(results) {
    void (async () => {
      for (const r of results) await addHistoryEntry({ format: r.format, type: r.type, raw: r.raw });
    })().catch(console.warn);
  }

  async function detectFromCanvas(canvas, generation) {
    try {
      await initDecoder();
    } catch (_) {
      if (generation !== autoScanGeneration) return;
      showToast(t("toast_decoder_unavailable"), "error");
      resetSelection();
      return;
    }

    let barcodes = [];
    try {
      barcodes = await detectCodes(canvas, { enhance: true });
    } catch (_) {
      if (generation !== autoScanGeneration) return;
      showToast(t("toast_decode_error"), "error");
      resetSelection();
      return;
    }

    if (generation !== autoScanGeneration || modalOpen) return;
    if (!barcodes.length) {
      showToast(t("toast_no_code_crop"), "info");
      resetSelection();
      return;
    }

    const results = barcodes.map((b) =>
      parsePayload(b.rawValue || "", b.format || "unknown")
    );
    currentResults = results;
    resultFromCamera = false;

    saveResultsToHistory(results);

    if (results.length === 1) {
      showResultModal(results[0]);
    } else {
      showMultiResultModal(results);
    }
  }

  async function detectFromImageElement(imgEl) {
    const generation = ++autoScanGeneration;
    const source = imgEl.src;
    try {
      await initDecoder();
    } catch (_) {
      showToast(t("toast_decoder_unavailable"), "error");
      return;
    }

    if (generation !== autoScanGeneration || source !== imgEl.src || modalOpen) return;
    const scanRect = {
      x: Math.round(window.innerWidth * 0.15),
      y: Math.round(window.innerHeight * 0.15),
      width: Math.round(window.innerWidth * 0.7),
      height: Math.round(window.innerHeight * 0.7),
    };
    const scanEl = buildScanAnimation(scanRect);
    overlay.appendChild(scanEl);
    scanEl.style.setProperty("--qrs-scan-ms", "160ms");

    let barcodes = [];
    try {
      barcodes = await detectCodes(imgEl, { enhance: true });
    } catch (_) {
      scanEl.remove();
      if (generation !== autoScanGeneration) return;
      showToast(t("toast_decode_image"), "error");
      return;
    }

    scanEl.remove();
    if (generation !== autoScanGeneration || source !== imgEl.src || modalOpen) return;

    if (!barcodes.length) {
      showToast(t("toast_no_code_image"), "info");
      return;
    }

    const results = barcodes.map((b) =>
      parsePayload(b.rawValue || "", b.format || "unknown")
    );
    currentResults = results;
    resultFromCamera = false;
    saveResultsToHistory(results);

    if (results.length === 1) {
      showResultModal(results[0]);
    } else {
      showMultiResultModal(results);
    }
  }

  // ─── Camera ──────────────────────────────────────────────────────────────
  function openCamera({ exitWhenClosed = exitWhenDone } = {}) {
    if (camera) return;
    ++autoScanGeneration;
    clearAutoscanChips();
    overlay?.classList.remove("qrs-overlay--autoscan");
    closeHistoryPanel();
    closeSettingsPanel();
    modalOpen = true; // blocks drop / paste / auto-scan while the camera is up
    let gotResult = false;
    camera = openCameraScanner({
      onClose: () => {
        camera = null;
        modalOpen = false;
        // The camera closes itself just before reporting a result, so decide after that call.
        if (exitWhenClosed) queueMicrotask(() => gotResult || closeWindow());
      },
      onResult: (codes) => {
        gotResult = true;
        void showCameraResults(codes);
      },
    });
  }

  async function showCameraResults(codes) {
    const results = codes.map((c) => parsePayload(c.rawValue || "", c.format || "unknown"));
    currentResults = results;
    resultFromCamera = true;
    modalOpen = true;
    saveResultsToHistory(results);
    if (results.length === 1) showResultModal(results[0]);
    else showMultiResultModal(results);
  }

  // ─── Drop / Paste ────────────────────────────────────────────────────────
  function bindGlobalDropPaste() {
    const prevent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    ["dragenter", "dragover", "dragleave", "drop"].forEach((ev) => {
      document.addEventListener(ev, prevent);
    });

    document.addEventListener("drop", async (e) => {
      if (modalOpen) return;
      const file = [...(e.dataTransfer?.files || [])].find((f) =>
        f.type.startsWith("image/")
      );
      if (!file) return;
      await loadImageFile(file);
    });

    document.addEventListener("paste", async (e) => {
      if (modalOpen) return;
      const items = [...(e.clipboardData?.items || [])];
      const item = items.find((i) => i.type.startsWith("image/"));
      if (!item) return;
      const file = item.getAsFile();
      if (file) await loadImageFile(file);
    });
  }

  async function loadImageFile(file) {
    const loadGeneration = ++autoScanGeneration;
    clearAutoscanChips();
    overlay?.classList.remove("qrs-overlay--autoscan");
    let dataUrl;
    try { dataUrl = await readFileAsDataURL(file); }
    catch (_) { showToast(t("toast_decode_image"), "error"); return; }
    if (loadGeneration !== autoScanGeneration) return;
    const bgImg = document.getElementById("screenshot-bg");
    hideNotice();
    bgImg.style.display = "block";
    document.body.classList.remove("qrs-empty");

    try {
      bgImg.onload = null;
      bgImg.onerror = null;
      bgImg.src = dataUrl;
      await bgImg.decode();
    } catch (_) {
      if (bgImg.src !== dataUrl) return;
      bgImg.style.display = "none";
      document.body.classList.add("qrs-empty");
      showToast(t("toast_decode_image"), "error");
      return;
    }
    if (loadGeneration !== autoScanGeneration || bgImg.src !== dataUrl) return;

    const hint = document.getElementById("qrs-dock-hint");
    if (hint && !autoScanEnabled) {
      setDockHintText(t("hint_drag"));
    }

    if (autoScanEnabled) {
      await runAutoScan({ enhance: true, autoOpenSingle: QRSnipPlatform.store !== "desktop" });
    } else {
      await detectFromImageElement(bgImg);
    }
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ─── Scan Animation ──────────────────────────────────────────────────────
  function buildScanAnimation(rect) {
    const wrap = document.createElement("div");
    wrap.className = "qrs-scan-wrap";
    wrap.style.cssText = `
      left: ${rect.x}px;
      top: ${rect.y}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
    `;

    ["tl", "tr", "bl", "br"].forEach((pos) => {
      const c = document.createElement("div");
      c.className = `qrs-corner qrs-corner--${pos}`;
      wrap.appendChild(c);
    });

    const line = document.createElement("div");
    line.className = "qrs-scanline";
    wrap.appendChild(line);

    const glow = document.createElement("div");
    glow.className = "qrs-scanglow";
    wrap.appendChild(glow);

    return wrap;
  }

  // ─── Result Modal (single) ───────────────────────────────────────────────
  function showResultModal(parsed, { fromHistory = false } = {}) {
    modalOpen = true;
    document.getElementById("qrs-modal")?.remove();

    const modal = document.createElement("div");
    modal.id = "qrs-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    const primary = parsed.primary;
    const primaryIsCopy = primary && (primary.id === "copy" || primary.id === "copy_password");
    const linkDanger = primary?.id === "open" && parsed.link?.level === "danger";

    modal.innerHTML = `
      <div class="qrs-modal-inner">
        <div class="qrs-modal-header">
          <span class="qrs-modal-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </span>
          <div class="qrs-modal-titles">
            <span class="qrs-modal-label">${escapeHtml(t("code_detected"))}</span>
            <div class="qrs-chips">
              <span class="qrs-chip qrs-chip--format" style="animation-delay:40ms">${typeChipIcon(parsed.type)}${escapeHtml(parsed.formatLabel)}</span>
              <span class="qrs-chip qrs-chip--type" style="animation-delay:90ms">${escapeHtml(parsed.typeLabel)}</span>
              ${parsed.network ? `<span class="qrs-chip qrs-chip--type" style="animation-delay:140ms">${escapeHtml(parsed.network)}</span>` : ""}
            </div>
          </div>
          <div class="qrs-modal-header-actions">
            <button type="button" class="qrs-modal-tool" id="qrs-modal-history" title="${escapeHtml(t("scan_history"))}" aria-label="${escapeHtml(t("scan_history"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>
              </svg>
            </button>
            <button class="qrs-modal-close" aria-label="${escapeHtml(t("close"))}" id="qrs-close-btn">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>

        <div class="qrs-modal-body">
          ${renderResultBody(parsed)}
        </div>

        <div class="qrs-modal-actions">
          <button class="qrs-btn qrs-btn--ghost" id="qrs-again-btn" type="button">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg>
            ${escapeHtml(t("scan_again"))}
          </button>
          ${
            primaryIsCopy
              ? ""
              : `<button class="qrs-btn qrs-btn--ghost" id="qrs-copy-btn" type="button">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                  </svg>
                  ${escapeHtml(t("copy"))}
                </button>`
          }
          ${
            primary
              ? `<button class="qrs-btn ${linkDanger ? "qrs-btn--danger" : "qrs-btn--primary"}" id="qrs-primary-btn" type="button">
                  ${primaryActionIcon(primary.id)}
                  ${escapeHtml(linkDanger ? t("open_anyway") : primary.label)}
                </button>`
              : `<button class="qrs-btn qrs-btn--primary" id="qrs-copy-btn" type="button">${escapeHtml(t("copy"))}</button>`
          }
        </div>
      </div>
    `;

    document.documentElement.appendChild(modal);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => modal.classList.add("qrs-modal--visible"));
    });

    wireResultModal(modal, parsed, primaryIsCopy);
    if (!fromHistory) void attachReviewPrompt(modal, [parsed]);
  }

  // ─── Review row ──────────────────────────────────────────────────────────
  // A neutral rating request, at most once every 30 days after three eligible sessions.

  async function attachReviewPrompt(modal, results) {
    if (reviewCounted) return;
    // Not the moment to ask while we're warning about a risky link.
    if (results.some((r) => r.link && (r.link.level === "warn" || r.link.level === "danger"))) return;
    // Nothing to rate yet on the first-run sample.
    if (results.some((r) => isWelcomeDemoText(r.raw))) return;
    const inner = modal.querySelector(".qrs-modal-inner");
    if (!REVIEW_URL || !inner) return;
    reviewCounted = true;
    try {
      if (!(await reserveReviewPrompt()) || !modal.isConnected) return;
    } catch (_) { return; }

    const el = document.createElement("div");
    el.id = "qrs-review-prompt";
    el.innerHTML = `
      <span class="qrs-review-star" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none">
          <path d="M12 2l2.4 7.4H22l-6 4.6 2.3 7-6.3-4.6L5.7 21l2.3-7-6-4.6h7.6z"/>
        </svg>
      </span>
      <span class="qrs-review-text">${escapeHtml(t("review_title"))}</span>
      <a class="qrs-review-rate" id="qrs-review-link" href="${REVIEW_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(IS_FIREFOX ? t("rate_firefox") : t("review_share"))}</a>
      <button type="button" class="qrs-review-later" id="qrs-review-later">${escapeHtml(t("review_later"))}</button>
    `;
    inner.appendChild(el);
    el.querySelector("#qrs-review-later")?.addEventListener("click", () => el.remove());
    el.querySelector("#qrs-review-link")?.addEventListener("click", () => { void markReviewClicked().catch(console.warn); });
  }

  function wireResultModal(modal, parsed, primaryIsCopy) {
    document.getElementById("qrs-close-btn")?.addEventListener("click", () =>
      dismissModal(modal, false)
    );
    document.getElementById("qrs-again-btn")?.addEventListener("click", scanAgain);
    document.getElementById("qrs-modal-history")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openHistoryFromModal(modal);
    });

    const doCopy = async (btn) => {
      try {
        await navigator.clipboard.writeText(parsed.copyValue);
        if (btn) markCopied(btn);
      } catch (_) { showToast(t("toast_action_failed"), "error"); }
    };

    const copyBtn = document.getElementById("qrs-copy-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => doCopy(copyBtn));
    }

    document.getElementById("qrs-copy-inline")?.addEventListener("click", async (e) => {
      e.stopPropagation();
      try { await navigator.clipboard.writeText(parsed.copyValue); }
      catch (_) { showToast(t("toast_action_failed"), "error"); return; }
      const inline = e.currentTarget;
      inline.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
      inline.style.color = "var(--qrs-success)";
    });

    const primaryBtn = document.getElementById("qrs-primary-btn");
    if (primaryBtn && parsed.primary) {
      primaryBtn.addEventListener("click", async () => {
        let result;
        try { result = await runPrimaryAction(parsed.primary); }
        catch (_) { showToast(t("toast_action_failed"), "error"); return; }
        if (result === "copied") {
          markCopied(primaryBtn);
        } else if (result === "saved") {
          markCopied(primaryBtn, t("saved"));
        } else if (result === "opened") {
          dismissModal(modal, false);
        }
      });
    }

    modal.addEventListener("click", (e) => {
      if (e.target === modal) dismissModal(modal, false);
    });
  }

  function openHistoryFromModal(modal) {
    if (modal) {
      modal.remove();
      modalOpen = false;
    }
    resetSelection();
    openHistoryPanel();
  }

  function markCopied(btn, label) {
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> ${escapeHtml(label || t("copied"))}`;
    btn.classList.add("qrs-btn--copied");
  }

  function primaryActionIcon(id) {
    if (id === "download") {
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    }
    if (id === "open" || id === "maps") {
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
    }
    if (id === "tel") {
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>`;
    }
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`;
  }

  function formatGlyph(format) {
    const f = (format || "").toLowerCase();
    if (f.includes("qr") || f.includes("aztec") || f.includes("matrix") || f.includes("maxi")) {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v6M14 20h3"/></svg>`;
    }
    if (f.includes("pdf")) {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>`;
    }
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5v14M7 5v14M10 5v14M14 5v14M18 5v14M21 5v14"/></svg>`;
  }

  function typeGlyph(type) {
    const t = (type || "").toLowerCase();
    if (t === "url" || t === "link") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>`;
    }
    if (t === "wifi") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0114.08 0"/><path d="M1.42 9a16 16 0 0121.16 0"/><path d="M8.53 16.11a6 6 0 016.95 0"/><circle cx="12" cy="20" r="1"/></svg>`;
    }
    if (t === "vcard" || t === "contact" || t === "mecard") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }
    if (t === "tel" || t === "sms") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>`;
    }
    if (t === "email" || t === "mailto") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`;
    }
    if (t === "geo" || t === "maps") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
    }
    if (t === "event") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;
    }
    if (t === "payment") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>`;
    }
    if (t === "crypto") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7h5a3 3 0 010 6H9z"/><path d="M9 13h6a3 3 0 010 6H9zM9 5v16M11 3v2M11 21v-2"/></svg>`;
    }
    if (t === "book") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5z"/><path d="M4 19.5A2.5 2.5 0 006.5 22H20v-5"/></svg>`;
    }
    if (t === "product") {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>`;
    }
    return formatGlyph("barcode");
  }

  // ─── Rich result bodies (link inspector / field list) ────────────────────
  const COPY_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`;

  function copyInlineButton() {
    return `<button type="button" class="qrs-result-copy-inline" id="qrs-copy-inline" title="${escapeHtml(t("copy"))}" aria-label="${escapeHtml(t("copy"))}">${COPY_SVG}</button>`;
  }

  const LEVEL_ICONS = {
    safe: `<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z"/><path d="M9 12l2 2 4-4"/>`,
    ok: `<path d="M20 6L9 17l-5-5"/>`,
    warn: `<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/>`,
    danger: `<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z"/><path d="M12 8v5M12 16h.01"/>`,
    info: `<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>`,
  };

  function levelIcon(level, size = 14) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LEVEL_ICONS[level] || LEVEL_ICONS.info}</svg>`;
  }

  function renderResultBody(parsed) {
    if (parsed.link) return renderLinkInspector(parsed);
    if (parsed.fields?.length) return renderFieldList(parsed);
    return `
      <div class="qrs-result-plate">
        <p class="qrs-result-text">${escapeHtml(parsed.display)}</p>
        ${copyInlineButton()}
      </div>`;
  }

  function renderLinkInspector(parsed) {
    const link = parsed.link;
    const flags = link.flags
      .map(
        (f) => `<li class="qrs-link-flag qrs-link-flag--${f.level}">
          ${levelIcon(f.level === "danger" ? "danger" : f.level === "warn" ? "warn" : "ok", 13)}
          <span>${escapeHtml(t(`link_flag_${f.key}`, f.vars))}</span>
        </li>`
      )
      .join("");

    const url = link.registrable
      ? `<span class="qrs-link-scheme">${escapeHtml(link.scheme)}://</span>${
          link.subdomain ? `<span class="qrs-link-sub">${escapeHtml(link.subdomain)}.</span>` : ""
        }<strong class="qrs-link-domain">${escapeHtml(link.registrable)}</strong><span class="qrs-link-rest">${escapeHtml(link.rest)}</span>`
      : `<span class="qrs-link-rest">${escapeHtml(parsed.raw.slice(0, 200))}</span>`;

    return `
      <div class="qrs-link qrs-link--${link.level}">
        <div class="qrs-link-head">
          <span class="qrs-link-verdict">${levelIcon(link.level, 15)}${escapeHtml(t(`link_verdict_${link.level}`))}</span>
          ${copyInlineButton()}
        </div>
        <div class="qrs-link-url" dir="ltr">${url}</div>
        ${flags ? `<ul class="qrs-link-flags">${flags}</ul>` : ""}
      </div>`;
  }

  function renderFieldList(parsed) {
    const rows = parsed.fields
      .map(
        (f) => `<div class="qrs-field">
          <dt>${escapeHtml(f.label)}</dt>
          <dd class="${f.mono ? "qrs-field--mono" : ""} ${f.strong ? "qrs-field--strong" : ""}" ${f.mono ? 'dir="ltr"' : ""}>${escapeHtml(f.value)}</dd>
        </div>`
      )
      .join("");
    const title = parsed.title && parsed.type !== "payment" && parsed.type !== "crypto"
      ? `<div class="qrs-rich-title">${escapeHtml(parsed.title)}</div>`
      : "";
    const contactName = parsed.type === "vcard" && parsed.meta?.name
      ? `<div class="qrs-rich-title">${escapeHtml(parsed.meta.name)}</div>`
      : "";
    const noteLevel = parsed.noteLevel || (parsed.type === "payment" || parsed.type === "crypto" ? "safe" : "info");
    return `
      <div class="qrs-rich">
        <div class="qrs-rich-head">
          ${title || contactName || "<span></span>"}
          ${copyInlineButton()}
        </div>
        <dl class="qrs-fields">${rows}</dl>
        ${
          parsed.note
            ? `<p class="qrs-rich-note qrs-rich-note--${noteLevel}">${levelIcon(noteLevel === "safe" ? "safe" : noteLevel, 13)}<span>${escapeHtml(parsed.note)}</span></p>`
            : ""
        }
      </div>`;
  }

  function typeChipIcon(type) {
    const t = (type || "").toLowerCase();
    if (t === "url" || t === "link") {
      return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`;
    }
    return "";
  }

  // ─── Multi Result Modal ──────────────────────────────────────────────────
  function showMultiResultModal(results) {
    modalOpen = true;
    document.getElementById("qrs-modal")?.remove();

    const modal = document.createElement("div");
    modal.id = "qrs-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    const items = results
      .map(
        (r, i) => `
      <button type="button" class="qrs-result-item" data-index="${i}" style="animation-delay:${40 + i * 50}ms">
        <span class="qrs-result-item-icon" aria-hidden="true">${formatGlyph(r.format)}</span>
        <span class="qrs-result-item-format">${escapeHtml(r.formatLabel)}</span>
        <span class="qrs-result-item-preview">${
          r.link && r.link.level !== "safe"
            ? `<span class="qrs-risk-dot qrs-risk-dot--${r.link.level}" aria-hidden="true"></span>`
            : ""
        }${escapeHtml(r.display.slice(0, 80))}</span>
        <span class="qrs-chip qrs-chip--type">${escapeHtml(r.typeLabel)}</span>
      </button>`
      )
      .join("");

    modal.innerHTML = `
      <div class="qrs-modal-inner qrs-modal-inner--list">
        <div class="qrs-modal-header">
          <span class="qrs-modal-icon qrs-modal-icon--list" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
            </svg>
          </span>
          <div class="qrs-modal-titles">
            <span class="qrs-modal-label">${escapeHtml(t("codes_found", { n: results.length }))}</span>
            <span class="qrs-modal-sub">${escapeHtml(t("scanned_just_now"))}</span>
          </div>
          <div class="qrs-modal-header-actions">
            <button type="button" class="qrs-modal-tool" id="qrs-modal-history" title="${escapeHtml(t("scan_history"))}" aria-label="${escapeHtml(t("scan_history"))}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>
              </svg>
            </button>
            <button class="qrs-modal-close" aria-label="${escapeHtml(t("close"))}" id="qrs-close-btn">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="qrs-modal-body qrs-modal-body--list">
          <div class="qrs-result-list">${items}</div>
        </div>
        <div class="qrs-modal-actions qrs-modal-actions--stack">
          <button class="qrs-btn qrs-btn--primary" id="qrs-again-btn" type="button">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg>
            ${escapeHtml(t("scan_again"))}
          </button>
        </div>
      </div>
    `;

    document.documentElement.appendChild(modal);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => modal.classList.add("qrs-modal--visible"));
    });
    void attachReviewPrompt(modal, results);

    document.getElementById("qrs-close-btn")?.addEventListener("click", () =>
      dismissModal(modal, false)
    );
    document.getElementById("qrs-again-btn")?.addEventListener("click", scanAgain);
    document.getElementById("qrs-modal-history")?.addEventListener("click", (e) => {
      e.stopPropagation();
      openHistoryFromModal(modal);
    });

    modal.querySelectorAll(".qrs-result-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.index);
        modal.remove();
        showResultModal(results[idx]);
      });
    });

    modal.addEventListener("click", (e) => {
      if (e.target === modal) dismissModal(modal, false);
    });
  }

  function dismissModal(modal, closeWindowAfter) {
    modal.classList.remove("qrs-modal--visible");
    setTimeout(() => {
      modal.remove();
      if (document.getElementById("qrs-modal")) return;
      modalOpen = false;
      if (closeWindowAfter || exitWhenDone) {
        closeWindow();
      } else {
        resetSelection();
      }
    }, 280);
  }

  // ─── History Panel ───────────────────────────────────────────────────────
  async function openHistoryPanel() {
    if (historyOpen) {
      closeHistoryPanel();
      return;
    }
    closeSettingsPanel();
    historyOpen = true;
    document.getElementById("qrs-history-panel")?.remove();

    const list = await getHistory();
    const panel = document.createElement("div");
    panel.id = "qrs-history-panel";
    panel.innerHTML = `
      <div class="qrs-history-header">
        <span class="qrs-history-title">${escapeHtml(t("scan_history"))}</span>
        <div class="qrs-history-actions">
          ${
            list.length
              ? `<button type="button" class="qrs-tool-btn qrs-tool-btn--danger" id="qrs-history-clear">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>
                  ${escapeHtml(t("clear"))}
                </button>`
              : ""
          }
          <button type="button" class="qrs-tool-btn qrs-tool-btn--icon" id="qrs-history-close" aria-label="${escapeHtml(t("close_history"))}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
      </div>
      <div class="qrs-history-list">
        ${
          list.length
            ? list
                .map((e) => {
                  const parsed = parsePayload(e.raw, e.format);
                  return `
          <button type="button" class="qrs-history-item" data-id="${escapeHtml(e.id)}">
            <span class="qrs-history-item-icon" aria-hidden="true">${typeGlyph(parsed.type || e.type)}</span>
            <div class="qrs-history-item-main">
              <span class="qrs-history-preview">${escapeHtml(e.preview || e.raw)}</span>
              <div class="qrs-history-item-meta">
                <span class="qrs-chip qrs-chip--format" style="opacity:1;animation:none;height:22px;font-size:10.5px;padding:0 9px">${escapeHtml(formatLabel(e.format))}</span>
                <span class="qrs-history-time">${escapeHtml(formatTime(e.timestamp))}</span>
              </div>
            </div>
            <span class="qrs-history-item-aside">
              <span class="qrs-history-chevron" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </span>
            </span>
          </button>`;
                })
                .join("")
            : `<p class="qrs-history-empty">${escapeHtml(t("history_empty"))}</p>`
        }
      </div>
    `;

    document.documentElement.appendChild(panel);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => panel.classList.add("qrs-history-panel--visible"));
    });

    document.getElementById("qrs-history-close")?.addEventListener("click", closeHistoryPanel);
    document.getElementById("qrs-history-clear")?.addEventListener("click", async () => {
      await clearHistory();
      closeHistoryPanel();
      showToast(t("history_cleared"), "info");
    });

    const byId = Object.fromEntries(list.map((e) => [e.id, e]));
    panel.querySelectorAll(".qrs-history-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = byId[btn.getAttribute("data-id")];
        if (!entry) return;
        closeHistoryPanel();
        resultFromCamera = false;
        showResultModal(parsePayload(entry.raw, entry.format), { fromHistory: true });
      });
    });
  }

  function closeHistoryPanel() {
    const panel = document.getElementById("qrs-history-panel");
    if (!panel) {
      historyOpen = false;
      return;
    }
    panel.classList.remove("qrs-history-panel--visible");
    setTimeout(() => {
      panel.remove();
      historyOpen = false;
    }, 220);
  }

  async function getShortcutLabel() {
    return (await QRSnipPlatform.shortcut.getLabel()) || t("not_set");
  }

  // ─── Settings Panel ────────────────────────────────────────────────────────
  async function openSettingsPanel() {
    // Desktop: settings live in their own window, not on top of the screenshot.
    if (QRSnipPlatform.openSettingsWindow) {
      QRSnipPlatform.openSettingsWindow();
      return;
    }
    if (settingsOpen) {
      closeSettingsPanel();
      return;
    }
    closeHistoryPanel();
    settingsOpen = true;
    document.getElementById("qrs-settings-panel")?.remove();

    const settings = await getSettings();
    const shortcutLabel = await getShortcutLabel();
    autoScanEnabled = settings.autoScanEnabled;
    manualSnipEnabled = settings.manualSnipEnabled;
    const lang = settings.language || "auto";

    const panel = document.createElement("div");
    panel.id = "qrs-settings-panel";
    panel.innerHTML = `
      <div class="qrs-settings-header">
        <span class="qrs-settings-title">${escapeHtml(t("settings_title"))}</span>
        <button type="button" class="qrs-tool-btn qrs-tool-btn--icon" id="qrs-settings-close" aria-label="${escapeHtml(t("close_settings"))}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
      <label class="qrs-settings-row" for="qrs-setting-autoscan">
        <input type="checkbox" id="qrs-setting-autoscan" class="qrs-settings-checkbox" ${
          settings.autoScanEnabled ? "checked" : ""
        } />
        <span class="qrs-settings-label">
          <span class="qrs-settings-label-title">${escapeHtml(t("setting_autoscan"))}</span>
          <span class="qrs-settings-label-hint">${escapeHtml(t("setting_autoscan_hint"))}</span>
        </span>
      </label>
      <label class="qrs-settings-row" for="qrs-setting-manual-snip">
        <input type="checkbox" id="qrs-setting-manual-snip" class="qrs-settings-checkbox" ${
          settings.manualSnipEnabled ? "checked" : ""
        } />
        <span class="qrs-settings-label">
          <span class="qrs-settings-label-title">${escapeHtml(t("setting_manual"))}</span>
          <span class="qrs-settings-label-hint">${escapeHtml(t("setting_manual_hint"))}</span>
        </span>
      </label>
      <div class="qrs-settings-row qrs-settings-row--select">
        <span class="qrs-settings-label">
          <span class="qrs-settings-label-title">${escapeHtml(t("setting_language"))}</span>
          <span class="qrs-settings-label-hint">${escapeHtml(t("setting_language_hint"))}</span>
        </span>
        <select id="qrs-setting-language" class="qrs-settings-select" aria-label="${escapeHtml(t("setting_language"))}">
          <option value="auto" ${lang === "auto" ? "selected" : ""}>${escapeHtml(t("lang_auto"))}</option>
          <option value="en" ${lang === "en" ? "selected" : ""}>${escapeHtml(t("lang_en"))}</option>
          <option value="ja" ${lang === "ja" ? "selected" : ""}>${escapeHtml(t("lang_ja"))}</option>
          <option value="zh" ${lang === "zh" ? "selected" : ""}>${escapeHtml(t("lang_zh"))}</option>
          <option value="ru" ${lang === "ru" ? "selected" : ""}>${escapeHtml(t("lang_ru"))}</option>
          <option value="de" ${lang === "de" ? "selected" : ""}>${escapeHtml(t("lang_de"))}</option>
          <option value="uz" ${lang === "uz" ? "selected" : ""}>${escapeHtml(t("lang_uz"))}</option>
          <option value="hi" ${lang === "hi" ? "selected" : ""}>${escapeHtml(t("lang_hi"))}</option>
          <option value="id" ${lang === "id" ? "selected" : ""}>${escapeHtml(t("lang_id"))}</option>
          <option value="th" ${lang === "th" ? "selected" : ""}>${escapeHtml(t("lang_th"))}</option>
          <option value="fr" ${lang === "fr" ? "selected" : ""}>${escapeHtml(t("lang_fr"))}</option>
          <option value="es" ${lang === "es" ? "selected" : ""}>${escapeHtml(t("lang_es"))}</option>
          <option value="ar" ${lang === "ar" ? "selected" : ""}>${escapeHtml(t("lang_ar"))}</option>
          <option value="fa" ${lang === "fa" ? "selected" : ""}>${escapeHtml(t("lang_fa"))}</option>
          <option value="vi" ${lang === "vi" ? "selected" : ""}>${escapeHtml(t("lang_vi"))}</option>
        </select>
      </div>
      <div class="qrs-settings-shortcut">
        <div class="qrs-settings-shortcut-row">
          <span class="qrs-settings-label-title">${escapeHtml(t("shortcut"))}</span>
          <kbd class="qrs-kbd" id="qrs-shortcut-label">${escapeHtml(shortcutLabel)}</kbd>
        </div>
        ${QRSnipPlatform.shortcut.showHint ? `<p class="qrs-settings-label-hint">${escapeHtml(t("shortcut_hint"))}</p>` : ""}
        ${
          QRSnipPlatform.shortcut.openSettings
            ? `<button type="button" class="qrs-btn qrs-btn--ghost qrs-settings-shortcut-btn" id="qrs-open-shortcuts">${escapeHtml(t("set_shortcut"))}</button>`
            : ""
        }
      </div>
      <div class="qrs-settings-support">
        <span class="qrs-settings-label-title">${escapeHtml(t("support_title"))}</span>
        <p class="qrs-settings-label-hint">${escapeHtml(t("support_hint"))}</p>
        ${
          REVIEW_URL
            ? `<a class="qrs-btn qrs-btn--primary qrs-settings-support-btn" id="qrs-support-rate" href="${REVIEW_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(IS_FIREFOX ? t("rate_firefox") : t("support_rate"))}</a>`
            : ""
        }
        <a class="qrs-bmc-btn qrs-settings-support-btn" id="qrs-support-coffee" href="${SUPPORT_URL}" target="_blank" rel="noopener noreferrer">${bmcButtonInner(t("support_coffee"))}</a>
      </div>
    `;

    document.documentElement.appendChild(panel);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => panel.classList.add("qrs-settings-panel--visible"));
    });

    document.getElementById("qrs-settings-close")?.addEventListener("click", closeSettingsPanel);
    document.getElementById("qrs-setting-autoscan")?.addEventListener("change", async (e) => {
      const next = await setAutoScanEnabled(e.target.checked);
      autoScanEnabled = next.autoScanEnabled;
      if (autoScanEnabled) {
        void runAutoScan();
      } else {
        ++autoScanGeneration;
        clearAutoscanChips();
        overlay?.classList.remove("qrs-overlay--autoscan");
        syncOverlaySnipState();
        setDockHintText(t("hint_drag"));
      }
    });
    document.getElementById("qrs-setting-manual-snip")?.addEventListener("change", async (e) => {
      const next = await setManualSnipEnabled(e.target.checked);
      manualSnipEnabled = next.manualSnipEnabled;
      syncOverlaySnipState();
      if (autoscanFoundCodes) {
        const count = overlay?.querySelectorAll(".qrs-autoscan-chip").length || 0;
        setDockHintText(autoscanDockHint(count));
      }
    });
    document.getElementById("qrs-setting-language")?.addEventListener("change", async (e) => {
      await setLanguage(e.target.value);
      // Reload clears the in-memory screenshot; ask the platform to keep the session for the next read.
      const bg = document.getElementById("screenshot-bg");
      const src = bg?.src || "";
      try {
        if (src && bg.style.display !== "none" && !document.body.classList.contains("qrs-empty")) {
          await QRSnipPlatform.session.preserve({ capturedImage: src });
        }
        if (activeNotice) await QRSnipPlatform.session.preserve({ openHint: activeNotice });
      } catch (_) {
        /* quota — language still applies after reload */
      }
      location.reload();
    });
    document.getElementById("qrs-open-shortcuts")?.addEventListener("click", async () => {
      await QRSnipPlatform.shortcut.openSettings?.();
      const label = document.getElementById("qrs-shortcut-label");
      if (label) label.textContent = await getShortcutLabel();
    });
  }

  function closeSettingsPanel() {
    const panel = document.getElementById("qrs-settings-panel");
    if (!panel) {
      settingsOpen = false;
      return;
    }
    panel.classList.remove("qrs-settings-panel--visible");
    setTimeout(() => {
      panel.remove();
      settingsOpen = false;
    }, 220);
  }

  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (_) {
      return "";
    }
  }

  // ─── Toast ───────────────────────────────────────────────────────────────
  function showToast(message, type = "info") {
    document.getElementById("qrs-toast")?.remove();

    const toast = document.createElement("div");
    toast.id = "qrs-toast";
    toast.className = `qrs-toast qrs-toast--${type}`;

    const icon =
      type === "error"
        ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`
        : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

    toast.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;
    document.documentElement.appendChild(toast);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => toast.classList.add("qrs-toast--visible"));
    });

    setTimeout(() => {
      toast.classList.remove("qrs-toast--visible");
      setTimeout(() => toast.remove(), 400);
    }, 3200);
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /** Buy Me a Coffee–style button contents (local SVG — no remote script). */
  function bmcButtonInner(label) {
    return `
      <svg class="qrs-bmc-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="#ffffff" stroke="#000000" stroke-width="1.4" stroke-linejoin="round"
          d="M4.5 9.2h11.2v5.6c0 2.2-1.8 4-4 4H8.5c-2.2 0-4-1.8-4-4V9.2z"/>
        <path fill="none" stroke="#000000" stroke-width="1.5" stroke-linecap="round"
          d="M15.7 10.2h1.6c1.3 0 2.4 1.1 2.4 2.4s-1.1 2.4-2.4 2.4h-1.6"/>
        <path fill="none" stroke="#000000" stroke-width="1.4" stroke-linecap="round"
          d="M8.2 6.2c.4-.7 1-.7 1.4 0M11 5.6c.5-.9 1.2-.9 1.7 0M13.8 6.2c.4-.7 1-.7 1.4 0"/>
      </svg>
      <span>${escapeHtml(label)}</span>
    `;
  }
}
