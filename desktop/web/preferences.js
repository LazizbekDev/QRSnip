// ─── QRSnip desktop · Settings window ───────────────────────────────────────

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const WINDOW = "settings";
  const $ = (id) => document.getElementById(id);

  function fillLanguages(current) {
    const select = $("language");
    for (const code of ALLOWED_LANGUAGES) {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = t(code === "auto" ? "lang_auto" : `lang_${code}`);
      option.selected = code === current;
      select.append(option);
    }
  }

  async function showShortcut() {
    const label = await QRSnipPlatform.shortcut.getLabel();
    $("keys").replaceChildren(...(label ? QRSnipUI.keycaps(label) : [t("not_set")]));
  }

  /** Run a settings change; on failure undo the switch and tell the user. */
  async function applyToggle(box, change) {
    try {
      await change(box.checked);
    } catch (err) {
      console.error("[QRSnip] setting failed:", err);
      box.checked = !box.checked;
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    document.body.classList.toggle("is-mac", IS_MAC);
    const settings = await getSettings();
    initI18n(settings.language);
    document.title = t("settings_title");
    document.querySelectorAll("[data-t]").forEach((el) => {
      el.textContent = t(el.dataset.t);
    });

    $("autoscan").checked = settings.autoScanEnabled;
    $("manual").checked = settings.manualSnipEnabled;
    fillLanguages(settings.language);
    $("coffee").href = SUPPORT_URL;
    await showShortcut();

    try {
      $("autostart").checked = await invoke("autostart_enabled");
    } catch (_) {
      $("autostart").disabled = true; // not supported in this build/environment
    }

    $("autoscan").addEventListener("change", (e) => applyToggle(e.target, setAutoScanEnabled));
    $("manual").addEventListener("change", (e) => applyToggle(e.target, setManualSnipEnabled));
    $("autostart").addEventListener("change", (e) =>
      applyToggle(e.target, (enabled) => invoke("set_autostart", { enabled })),
    );
    $("language").addEventListener("change", async (e) => {
      await setLanguage(e.target.value);
      location.reload(); // re-render in the new language (the tray menu follows via tray.js)
    });
    $("change-key").addEventListener("click", async () => {
      await QRSnipDesktop.promptShortcut();
      await showShortcut();
    });

    QRSnipUI.fitWindow(WINDOW);
  });
})();
