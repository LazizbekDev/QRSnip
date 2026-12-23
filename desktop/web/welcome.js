// ─── QRSnip desktop · first-run guide ───────────────────────────────────────
// A normal window, so the user can press the hotkey right here and scan the
// sample code. On macOS it also walks through the Screen Recording permission.

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const PERMISSION_POLL_MS = 1500;
  const $ = (id) => document.getElementById(id);

  /** Put the hotkey as key caps where the translated sentence has {key}. */
  function renderTryHeading(label) {
    const marker = "\u0000";
    const [before, after = ""] = t("welcome_try_key", { key: marker }).split(marker);
    $("try").replaceChildren(before, ...QRSnipUI.keycaps(label), after);
  }

  async function setUpPermissionStep() {
    $("perm").hidden = false;

    async function refresh() {
      const allowed = await invoke("screen_permission_status");
      const changed = allowed !== $("perm").classList.contains("is-done");
      $("perm").classList.toggle("is-done", allowed);
      $("perm-ok").hidden = !allowed;
      if (changed) QRSnipUI.fitWindow("welcome");
    }

    $("perm-btn").addEventListener("click", async () => {
      // Requesting first is what lists QRSnip in System Settings → Screen Recording.
      await invoke("request_screen_permission");
      await invoke("open_system_settings", { target: "screen_capture" });
      $("perm-restart").hidden = false;
      QRSnipUI.fitWindow("welcome");
    });

    await refresh();
    setInterval(() => void refresh().catch(() => {}), PERMISSION_POLL_MS);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    document.body.classList.toggle("is-mac", IS_MAC);
    initI18n((await getSettings()).language);
    document.title = t("welcome_title");
    document.querySelectorAll("[data-t]").forEach((el) => {
      el.textContent = t(el.dataset.t);
    });

    // The sample code says "it works" in the page's language, so the scan result matches.
    $("demo").src = `welcome-demo/${getLocale()}.png`;
    $("where").textContent = t(IS_MAC ? "welcome_where_mac" : "welcome_where_win");

    // If the hotkey could not be registered the tray menu is the way in; skip the try-it step.
    const key = await QRSnipPlatform.shortcut.getLabel();
    $("try-step").hidden = !key;
    if (key) renderTryHeading(key);

    if (IS_MAC) await setUpPermissionStep();
    QRSnipUI.fitWindow("welcome");
    $("done").addEventListener("click", () => void invoke("welcome_finish"));
  });
})();
