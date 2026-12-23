// Tray / menu-bar labels follow the in-app language (same i18n table as the UI).
// Runs on every scanner page load, so a language change in Settings applies after its reload.

document.addEventListener("DOMContentLoaded", async () => {
  initI18n((await getSettings()).language);
  void window.__TAURI__.core.invoke("set_tray_labels", { scan: t("tray_scan"), camera: t("camera_title"), settings: t("tray_settings"), quit: t("tray_quit") });
});
