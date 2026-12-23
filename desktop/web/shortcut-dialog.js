// ─── QRSnip desktop · "press the new shortcut" dialog ───────────────────────
// Opened from Settings → Set shortcut. The Rust side (hotkey.rs) decides whether a
// combination is allowed and registers it; this file only records the key press
// and shows the outcome in the user's language.

const QRSnipDesktop = (() => {
  const { invoke } = window.__TAURI__.core;
  const MODIFIER_KEYS = new Set(["Control", "Alt", "Shift", "Meta", "AltGraph", "CapsLock"]);
  /** Rust refusal code → translated message key. */
  const REFUSAL_MESSAGE = { invalid: "shortcut_invalid", unavailable: "shortcut_taken" };
  const SAVED_LINGER_MS = 700;

  /** KeyboardEvent.code → the key part of a Tauri accelerator, or null if unsupported. */
  function keyName(code) {
    const letter = /^Key([A-Z])$/.exec(code);
    if (letter) return letter[1];
    const digit = /^Digit(\d)$/.exec(code);
    if (digit) return digit[1];
    if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
    return null;
  }

  /** @returns {string|null} e.g. "Ctrl+Shift+K", or null when the key is not supported. */
  function toAccelerator(event) {
    const key = keyName(event.code);
    if (!key) return null;
    const mods = [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Super"];
    return [...mods.filter(Boolean), key].join("+");
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** Resolves once the dialog closes (saved or cancelled). */
  function promptShortcut() {
    return new Promise((resolve) => {
      const backdrop = el("div", "qrs-sc-backdrop");
      const card = el("div", "qrs-sc-card");
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      const title = el("h2", "qrs-sc-title", t("shortcut"));
      const prompt = el("p", "qrs-sc-prompt", t("shortcut_press"));
      const keys = el("kbd", "qrs-kbd qrs-sc-keys", "…");
      const message = el("p", "qrs-sc-message");
      message.setAttribute("aria-live", "polite");
      const cancel = el("button", "qrs-btn qrs-btn--ghost", t("cancel"));
      cancel.type = "button";
      card.append(title, prompt, keys, message, cancel);
      backdrop.append(card);

      let busy = false;
      function close() {
        window.removeEventListener("keydown", onKeyDown, true);
        backdrop.remove();
        resolve();
      }

      async function onKeyDown(event) {
        // Everything typed now belongs to this dialog, not to the scanner behind it.
        event.preventDefault();
        event.stopImmediatePropagation();
        if (busy || event.repeat) return;
        if (event.key === "Escape") return close();
        if (MODIFIER_KEYS.has(event.key)) {
          keys.textContent = QRSnipPlatform.shortcut.format(
            [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Super"]
              .filter(Boolean)
              .concat("…")
              .join("+"),
          );
          return;
        }

        const accelerator = toAccelerator(event);
        if (!accelerator) {
          message.textContent = t("shortcut_invalid");
          return;
        }
        keys.textContent = QRSnipPlatform.shortcut.format(accelerator);
        busy = true;
        try {
          await invoke("hotkey_set", { accelerator });
          message.textContent = t("shortcut_saved");
          message.className = "qrs-sc-message qrs-sc-message--ok";
          setTimeout(close, SAVED_LINGER_MS);
        } catch (code) {
          message.textContent = t(REFUSAL_MESSAGE[code] || "shortcut_taken");
          message.className = "qrs-sc-message qrs-sc-message--error";
          busy = false;
        }
      }

      cancel.addEventListener("click", close);
      backdrop.addEventListener("click", (e) => e.target === backdrop && close());
      window.addEventListener("keydown", onKeyDown, true);
      document.documentElement.appendChild(backdrop);
      cancel.focus({ preventScroll: true });
    });
  }

  return { promptShortcut };
})();
