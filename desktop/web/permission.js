// ─── QRSnip desktop · "allow screen access" window ──────────────────────────
// Opened by the scan hotkey/tray when macOS has not granted Screen Recording. It walks the
// user through System Settings and, once the permission is visible to the app, offers to scan.
// macOS often shows a new grant to a running app only after a restart, so after the user has
// been to System Settings the primary action is "Restart QRSnip".

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const POLL_MS = 1000;
  const $ = (id) => document.getElementById(id);
  let allowed = false;
  let opened = false;

  function render() {
    const pm = document.querySelector(".pm");
    pm.classList.toggle("is-allowed", allowed);
    pm.classList.toggle("is-opened", opened && !allowed);
    // Allowed: the page says so and offers the scan; the steps and the explanation are done with.
    $("title").textContent = t(allowed ? "welcome_perm_ok" : "notice_screen_permission_title");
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

    $("settings").addEventListener("click", async () => {
      // Requesting first is what lists QRSnip in System Settings → Screen Recording.
      await invoke("request_screen_permission");
      await invoke("open_system_settings", { target: "screen_capture" });
      opened = true;
      render();
    });
    $("restart").addEventListener("click", () => void invoke("restart_app"));
    $("scan").addEventListener("click", () => void invoke("permission_scan_now"));
    $("later").addEventListener("click", () => void invoke("permission_close"));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") void invoke("permission_close");
    });
    // Back from System Settings: look again straight away instead of waiting for the next poll.
    window.addEventListener("focus", () => void refresh().catch(() => {}));

    allowed = await invoke("screen_permission_status");
    render();
    setInterval(() => void refresh().catch(() => {}), POLL_MS);
  });
})();
