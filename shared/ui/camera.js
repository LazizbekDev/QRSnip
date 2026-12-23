// ─── QRSnip · Camera / webcam scanner ───────────────────────────────────────
// Live decoding from a camera. Frames are read and decoded on this device only.
// Uses t() (i18n.js) and detectCodes() (decoder.js).

const CAMERA_DEVICE_KEY = "cameraDeviceId";
/** Pause between two decode attempts. */
const CAMERA_SCAN_INTERVAL_MS = 150;
/** Frames are downscaled to this width before decoding. */
const CAMERA_MAX_FRAME_WIDTH = 1280;
/** Every Nth empty frame, the middle of the picture gets the slower retry. */
const CAMERA_ENHANCE_EVERY = 5;

/**
 * Show the camera window and start scanning.
 * @param {{
 *   onResult: (codes: { rawValue: string, format: string }[]) => void,
 *   onClose: () => void
 * }} handlers onResult fires once, after the camera is already off.
 * @returns {{ close: () => void }}
 */
function openCameraScanner({ onResult, onClose }) {
  const root = document.createElement("div");
  root.id = "qrs-camera";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.innerHTML = `
    <div class="qrs-camera-card">
      <div class="qrs-camera-head">
        <span class="qrs-camera-title"></span>
        <button type="button" class="qrs-camera-close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
      <div class="qrs-camera-view">
        <video autoplay muted playsinline></video>
        <span class="qrs-camera-frame" aria-hidden="true"></span>
      </div>
      <p class="qrs-camera-status" role="status"></p>
      <div class="qrs-camera-actions">
        <button type="button" class="qrs-btn qrs-btn--ghost" data-camera="switch" hidden></button>
        <button type="button" class="qrs-btn qrs-btn--ghost" data-camera="settings" hidden></button>
        <button type="button" class="qrs-btn qrs-btn--primary" data-camera="retry" hidden></button>
      </div>
    </div>`;

  const video = root.querySelector("video");
  const status = root.querySelector(".qrs-camera-status");
  const closeBtn = root.querySelector(".qrs-camera-close");
  const switchBtn = root.querySelector('[data-camera="switch"]');
  const settingsBtn = root.querySelector('[data-camera="settings"]');
  const retryBtn = root.querySelector('[data-camera="retry"]');
  const canvas = document.createElement("canvas");

  root.querySelector(".qrs-camera-title").textContent = t("camera_title");
  closeBtn.setAttribute("aria-label", t("close"));
  switchBtn.textContent = t("camera_switch");
  settingsBtn.textContent = t("camera_settings");
  retryBtn.textContent = t("camera_retry");

  let stream = null;
  let timer = null;
  let cameras = [];
  let closed = false;
  let frames = 0;
  const middle = document.createElement("canvas");
  /** Bumped on every start/stop so stale async work can tell it is stale. */
  let generation = 0;

  function stop() {
    generation += 1;
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
  }

  function close() {
    if (closed) return;
    closed = true;
    stop();
    document.removeEventListener("visibilitychange", onVisibility);
    root.remove();
    onClose();
  }

  function showError(key, { settings = false } = {}) {
    root.classList.add("qrs-camera--error");
    status.textContent = t(key);
    switchBtn.hidden = true;
    // Only Chromium lets an extension open the site permission page.
    settingsBtn.hidden = !settings || location.protocol === "moz-extension:";
    retryBtn.hidden = false;
  }

  async function start(deviceId) {
    stop();
    const mine = generation;
    root.classList.remove("qrs-camera--error", "qrs-camera--live");
    status.textContent = t("camera_starting");
    settingsBtn.hidden = true;
    retryBtn.hidden = true;

    const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
    const video_ = deviceId
      ? { ...size, deviceId: { exact: deviceId } }
      : { ...size, facingMode: { ideal: "environment" } };

    let next;
    try {
      next = await navigator.mediaDevices.getUserMedia({ audio: false, video: video_ });
    } catch (err) {
      if (mine !== generation) return;
      // The remembered camera may have been unplugged.
      if (deviceId) return start(null);
      console.warn("[QRSnip] Camera failed:", err);
      if (err.name === "NotAllowedError") showError("camera_denied", { settings: true });
      else if (err.name === "NotFoundError") showError("camera_not_found");
      else showError("camera_failed");
      return;
    }
    if (mine !== generation) {
      next.getTracks().forEach((track) => track.stop());
      return;
    }

    stream = next;
    const settings = stream.getVideoTracks()[0]?.getSettings() || {};
    // Mirror the preview for front / desktop cameras; decoding uses raw frames.
    video.classList.toggle("qrs-camera-mirror", settings.facingMode !== "environment");
    video.srcObject = stream;
    try {
      await video.play();
    } catch (_) {}
    if (mine !== generation) return;

    root.classList.add("qrs-camera--live");
    status.textContent = t("camera_hint");

    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    if (mine !== generation) return;
    cameras = devices.filter((d) => d.kind === "videoinput");
    switchBtn.hidden = cameras.length < 2;

    scan(mine);
  }

  async function scan(mine) {
    if (mine !== generation) return;
    let codes = [];
    if (video.videoWidth) {
      const scale = Math.min(1, CAMERA_MAX_FRAME_WIDTH / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas
        .getContext("2d", { willReadFrequently: true })
        .drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        codes = await detectCodes(canvas);
        if (!codes.length && ++frames % CAMERA_ENHANCE_EVERY === 0) {
          // The area inside the on-screen frame, where people hold the code.
          const side = Math.round(Math.min(canvas.width, canvas.height) * 0.7);
          middle.width = middle.height = side;
          middle
            .getContext("2d", { willReadFrequently: true })
            .drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, side, side);
          codes = await detectCodes(middle, { enhance: true });
        }
      } catch (err) {
        console.warn("[QRSnip] Camera decode failed:", err);
        if (mine !== generation) return;
        stop();
        showError("toast_decoder_unavailable");
        return;
      }
    }
    if (mine !== generation) return;
    if (codes.length) {
      close();
      onResult(codes);
      return;
    }
    timer = setTimeout(() => scan(mine), CAMERA_SCAN_INTERVAL_MS);
  }

  // Never keep the camera on while the tab is in the background.
  function onVisibility() {
    if (document.visibilityState === "hidden") close();
  }

  closeBtn.addEventListener("click", close);
  root.addEventListener("click", (e) => {
    if (e.target === root) close();
  });
  retryBtn.addEventListener("click", () => void start(null));
  settingsBtn.addEventListener("click", () => {
    chrome.tabs.create({
      url: `chrome://settings/content/siteDetails?site=${encodeURIComponent(location.origin)}`,
    });
  });
  switchBtn.addEventListener("click", () => {
    const current = stream?.getVideoTracks()[0]?.getSettings().deviceId;
    const index = cameras.findIndex((c) => c.deviceId === current);
    const next = cameras[(index + 1) % cameras.length];
    if (!next) return;
    void chrome.storage.local.set({ [CAMERA_DEVICE_KEY]: next.deviceId });
    void start(next.deviceId);
  });

  document.addEventListener("visibilitychange", onVisibility);
  document.documentElement.appendChild(root);
  closeBtn.focus({ preventScroll: true });

  const mine = generation;
  void chrome.storage.local.get(CAMERA_DEVICE_KEY).then((data) => {
    if (!closed && mine === generation) void start(data[CAMERA_DEVICE_KEY] || null);
  });

  return { close };
}
