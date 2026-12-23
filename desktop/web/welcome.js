// ─── QRSnip desktop · first-run guide ───────────────────────────────────────
// A normal window, so the user can press the hotkey right here and scan the
// sample code. On macOS it also walks through the Screen Recording permission.

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const PERMISSION_POLL_MS = 1500;
  const $ = (id) => document.getElementById(id);

  async function showPermissionStep() {
    $("perm").hidden = false;

    async function refresh() {
      const allowed = await invoke("screen_permission_status");
      $("perm-btn").hidden = allowed;
      $("perm-ok").hidden = !allowed;
      if (allowed) $("perm-restart").hidden = true;
    }

    $("perm-btn").addEventListener("click", async () => {
      // Requesting first is what lists QRSnip in System Settings → Screen Recording.
      await invoke("request_screen_permission");
      await invoke("open_system_settings", { target: "screen_capture" });
      $("perm-restart").hidden = false;
    });

    await refresh();
    setInterval(() => void refresh().catch(() => {}), PERMISSION_POLL_MS);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initI18n((await getSettings()).language);
    document.title = t("welcome_title");
    document.querySelectorAll("[data-t]").forEach((el) => {
      el.textContent = t(el.dataset.t);
    });

    $("where").textContent = t(IS_MAC ? "welcome_where_mac" : "welcome_where_win");

    // If the hotkey could not be registered the tray menu is the way in; skip the try-it box.
    const key = await QRSnipPlatform.shortcut.getLabel();
    $("try-box").hidden = !key;
    if (key) $("try").textContent = t("welcome_try_key", { key });

    if (IS_MAC) await showPermissionStep();
    $("done").addEventListener("click", () => void invoke("welcome_finish"));
  });
})();
