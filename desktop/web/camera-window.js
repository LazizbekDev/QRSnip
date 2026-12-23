// ─── QRSnip desktop · camera window glue ────────────────────────────────────
// The shared scanner builds the camera card and, after a scan, the result card. This
// adapts them to a window: a drag area under the macOS title bar, and a window size per
// state — wide for the picture, narrower and as tall as its content for the result.

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const CAMERA_SIZE = { width: 720, height: 540 }; // 4:3, like the camera picture
  const RESULT_WIDTH = 480;

  document.documentElement.classList.toggle("is-mac", IS_MAC);
  const resize = (width, height) =>
    void invoke("window_fit", { label: "camera", width, height: Math.ceil(height) });

  function markDragArea(root) {
    for (const part of root.querySelectorAll(".qrs-camera-head, .qrs-camera-title, .qrs-modal-header")) {
      part.setAttribute("data-tauri-drag-region", "");
    }
  }

  let state = null;
  let resultObserver = null;

  function showCamera(root) {
    markDragArea(root);
    resize(CAMERA_SIZE.width, CAMERA_SIZE.height);
  }

  function showResult(modal) {
    markDragArea(modal);
    const card = modal.querySelector(".qrs-modal-inner");
    resultObserver?.disconnect();
    resultObserver = new ResizeObserver(() => resize(RESULT_WIDTH, card.offsetHeight));
    resultObserver.observe(card);
  }

  new MutationObserver(() => {
    const modal = document.getElementById("qrs-modal");
    const camera = document.getElementById("qrs-camera");
    const next = modal ? "result" : camera ? "camera" : null;
    if (next === state) return;
    state = next;
    if (next === "result") showResult(modal);
    if (next === "camera") showCamera(camera);
  }).observe(document.documentElement, { childList: true });
})();
