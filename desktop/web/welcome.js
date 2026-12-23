// ─── QRSnip desktop · first-run guide ───────────────────────────────────────
// A normal window, so the user can press the hotkey right here and scan the
// sample code. On macOS it also walks through the Screen Recording permission.

(() => {
  const { invoke } = window.__TAURI__.core;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
  const PERMISSION_POLL_MS = 1500;
  const $ = (id) => document.getElementById(id);

  /** "⌥Q" → ["⌥", "Q"]; "Ctrl+Alt+K" → ["Ctrl", "Alt", "K"]. */
  function keyParts(label) {
    return label.includes("+") ? label.split("+") : [...label];
  }

  /** Put the hotkey as key caps where the translated sentence has {key}. */
  function renderTryHeading(label) {
    const marker = "\u0000";
    const [before, after = ""] = t("welcome_try_key", { key: marker }).split(marker);
    const caps = keyParts(label).map((part) => {
      const cap = document.createElement("kbd");
      cap.className = "keycap";
      cap.textContent = part;
      return cap;
    });
    $("try").replaceChildren(before, ...caps, after);
  }

  /** Size the window to its content: the permission step is taller until it is allowed. */
  function fitWindow() {
    const wl = document.querySelector(".wl");
    const style = getComputedStyle(wl);
    const gap = (el) => el.offsetHeight + parseFloat(getComputedStyle(el).marginBottom);
    const content =
      gap(wl.querySelector(".wl-head")) +
      // The list stretches to fill the window, so add up the steps themselves.
      [...wl.querySelectorAll(".wl-step")].reduce((sum, step) => sum + step.offsetHeight, 0) +
      gap(wl.querySelector(".wl-foot"));
    const height = Math.ceil(content + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
    void invoke("welcome_fit", { height });
  }

  async function setUpPermissionStep() {
    $("perm").hidden = false;

    async function refresh() {
      const allowed = await invoke("screen_permission_status");
      const changed = allowed !== $("perm").classList.contains("is-done");
      $("perm").classList.toggle("is-done", allowed);
      $("perm-ok").hidden = !allowed;
      if (changed) fitWindow();
    }

    $("perm-btn").addEventListener("click", async () => {
      // Requesting first is what lists QRSnip in System Settings → Screen Recording.
      await invoke("request_screen_permission");
      await invoke("open_system_settings", { target: "screen_capture" });
      $("perm-restart").hidden = false;
      fitWindow();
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

    $("where").textContent = t(IS_MAC ? "welcome_where_mac" : "welcome_where_win");

    // If the hotkey could not be registered the tray menu is the way in; skip the try-it step.
    const key = await QRSnipPlatform.shortcut.getLabel();
    $("try-step").hidden = !key;
    if (key) renderTryHeading(key);

    if (IS_MAC) await setUpPermissionStep();
    fitWindow();
    $("done").addEventListener("click", () => void invoke("welcome_finish"));
  });
})();
