//! The Settings window (tray menu → Settings…, or Settings in the scanner's dock).
//! The page itself is desktop/web/settings.html; this only opens it.

use crate::{overlay, windows};
use tauri::AppHandle;

pub fn open(app: &AppHandle) {
    if let Err(err) = windows::open(app, &windows::SETTINGS) {
        eprintln!("[qrsnip] could not open settings: {err}");
    }
}

/// From the scanner overlay: leave the overlay and show the Settings window.
#[tauri::command]
pub fn open_settings_window(app: AppHandle) {
    overlay::close(&app);
    open(&app);
}
