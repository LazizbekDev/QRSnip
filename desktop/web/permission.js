// ─── QRSnip desktop · "allow screen access" window ──────────────────────────
// Opened by the scan hotkey/tray when macOS has not granted Screen Recording. It walks the
// user through System Settings and, once the permission is visible to the app, offers to scan.

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const POLL_MS = 1000;
  const $ = (id) => document.getElementById(id);
  let allowed = false;

  function render() {
    document.querySelector(".pm").classList.toggle("is-allowed", allowed);
    // Allowed: the page says so and offers the scan; the steps and the explanation are done with.
    $("title").textContent = t(allowed ? "welcome_perm_ok" : "notice_screen_permission_title");
    $("later").hidden = allowed;
    $("primary").textContent = t(allowed ? "perm_scan_now" : "notice_action_screen_settings");
    QRSnipUI.fitWindow("permission");
  }

  async function refresh() {
    const now = await invoke("screen_permission_status");
    if (now !== allowed) {
      allowed = now;
      render();
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    document.body.classList.toggle("is-mac", IS_MAC);
    document.documentElement.classList.toggle("is-mac", IS_MAC);
    initI18n((await getSettings()).language);
    document.title = t("notice_screen_permission_title");
    document.querySelectorAll("[data-t]").forEach((el) => {
      el.textContent = t(el.dataset.t);
    });

    $("primary").addEventListener("click", async () => {
      if (allowed) return void invoke("permission_scan_now");
      // Requesting first is what lists QRSnip in System Settings → Screen Recording.
      await invoke("request_screen_permission");
      await invoke("open_system_settings", { target: "screen_capture" });
    });
    $("later").addEventListener("click", () => void invoke("permission_close"));
    $("restart").addEventListener("click", () => void invoke("restart_app"));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") void invoke("permission_close");
    });

    allowed = await invoke("screen_permission_status");
    render();
    setInterval(() => void refresh().catch(() => {}), POLL_MS);
  });
})();
