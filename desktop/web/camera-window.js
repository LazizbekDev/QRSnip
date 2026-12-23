// ─── QRSnip desktop · camera window glue ────────────────────────────────────
// The shared camera scanner builds its own card; this file adapts it to a window:
// native drag area under the macOS title bar, and a window height that follows the
// card (the card is taller while the video plays than in an error state).

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const MIN_HEIGHT = 340;
  /** Tall enough for the result card that replaces the camera. */
  const RESULT_HEIGHT = 640;

  document.documentElement.classList.toggle("is-mac", IS_MAC);
  const fit = (height) => void invoke("window_fit", { label: "camera", height: Math.ceil(height) });

  function followCard(card) {
    for (const part of [card.querySelector(".qrs-camera-head"), card.querySelector(".qrs-camera-title")]) {
      part?.setAttribute("data-tauri-drag-region", "");
    }
    new ResizeObserver(() => fit(Math.max(card.offsetHeight, MIN_HEIGHT))).observe(card);
  }

  let followed = false;
  let resultShown = false;
  new MutationObserver(() => {
    const card = document.querySelector("#qrs-camera .qrs-camera-card");
    if (card && !followed) {
      followed = true;
      followCard(card);
    }
    if (!resultShown && document.getElementById("qrs-modal")) {
      resultShown = true;
      fit(RESULT_HEIGHT);
    }
  }).observe(document.documentElement, { childList: true });
})();
