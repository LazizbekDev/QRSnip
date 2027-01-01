// ─── QRSnip · First-run guide ───────────────────────────────────────────────
// Opened once after install. Scanning the sample code on this page is the
// quickest way to see that the icon and the keyboard shortcut work.

document.addEventListener("DOMContentLoaded", async () => {
  initI18n((await getSettings()).language);
  document.title = t("welcome_title");
  const demo = document.getElementById("demo");
  demo.src = QRSnipPlatform.assetUrl(`welcome-demo/${getLocale()}.png`);
  demo.alt = t("welcome_demo_text");
  document.querySelectorAll("[data-t]").forEach((el) => {
    el.textContent = t(el.dataset.t);
  });

  const isFirefox = location.protocol === "moz-extension:";
  const setShortcut = document.getElementById("set-shortcut");
  setShortcut.hidden = isFirefox && typeof chrome.commands.openShortcutSettings !== "function";
  setShortcut.addEventListener("click", () => {
    if (isFirefox) void chrome.commands.openShortcutSettings();
    else chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });

  // The user may pin the icon or set the shortcut while this page is open.
  async function refresh() {
    const commands = await chrome.commands.getAll();
    const shortcut = commands.find((c) => c.name === "_execute_action")?.shortcut || "";
    document.getElementById("no-shortcut").hidden = !!shortcut;
    document.getElementById("try").textContent = shortcut
      ? t("welcome_try_key", { key: shortcut })
      : t("welcome_try_click");

    const pin = document.getElementById("pin");
    const settings = await chrome.action.getUserSettings?.();
    pin.textContent = t(settings?.isOnToolbar ? "welcome_pinned" : "welcome_pin");
  }

  await refresh();
  setInterval(() => void refresh(), 1500);
});
