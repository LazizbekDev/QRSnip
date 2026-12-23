// ─── QRSnip desktop · small UI helpers shared by the app's windows ──────────

const QRSnipUI = (() => {
  const { invoke } = window.__TAURI__.core;

  /** "⌥Q" → ["⌥", "Q"]; "Ctrl+Alt+K" → ["Ctrl", "Alt", "K"]. */
  function keyParts(label) {
    return label.includes("+") ? label.split("+") : [...label];
  }

  /** A hotkey label as a row of key caps (<kbd class="keycap">). */
  function keycaps(label) {
    return keyParts(label).map((part) => {
      const cap = document.createElement("kbd");
      cap.className = "keycap";
      cap.textContent = part;
      return cap;
    });
  }

  /**
   * Ask the host to size this window to its content. The root element ([data-fit])
   * is measured with its height released, because it normally fills the window.
   * @param {string} label  Window label (see windows.rs).
   */
  function fitWindow(label) {
    const root = document.querySelector("[data-fit]");
    root.style.height = "auto";
    const height = Math.ceil(root.offsetHeight);
    root.style.height = "";
    void invoke("window_fit", { label, height });
  }

  return { keycaps, fitWindow };
})();
