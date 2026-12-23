//! Calls out to the operating system on behalf of the page: links, settings
//! screens and saving files. Each is restricted to what the UI actually needs.

use std::path::Path;
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// Schemes a scanned code may legitimately open (see shared/core/payload.js).
const OPENABLE_SCHEMES: [&str; 6] = ["http", "https", "mailto", "tel", "sms", "geo"];

#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    let scheme = url.split_once(':').map(|(s, _)| s.to_ascii_lowercase()).unwrap_or_default();
    if !OPENABLE_SCHEMES.contains(&scheme.as_str()) {
        return Err(format!("refusing to open a {scheme:?} link"));
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_system_settings(app: AppHandle, target: String) -> Result<(), String> {
    let url = match (target.as_str(), cfg!(target_os = "macos"), cfg!(target_os = "windows")) {
        ("screen_capture", true, _) => {
            "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"
        }
        ("camera", true, _) => "x-apple.systempreferences:com.apple.preference.security?Privacy_Camera",
        ("camera", _, true) => "ms-settings:privacy-webcam",
        _ => return Err(format!("no settings page for {target:?} on this system")),
    };
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Ask where to save, then write. Resolves false if the user cancelled.
#[tauri::command]
pub async fn save_text_file(
    app: AppHandle,
    window: WebviewWindow,
    filename: String,
    contents: String,
) -> Result<bool, String> {
    // Never let the page choose a directory: keep only the final path component.
    let name = Path::new(&filename)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("qrsnip.txt")
        .to_string();

    let Some(target) = app.dialog().file().set_parent(&window).set_file_name(name).blocking_save_file()
    else {
        return Ok(false);
    };
    let path = target.into_path().map_err(|e| e.to_string())?;
    std::fs::write(path, contents).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub fn autostart_enabled(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let launcher = app.autolaunch();
    if enabled { launcher.enable() } else { launcher.disable() }.map_err(|e| e.to_string())
}
