//! The first-run guide: a normal window (not the full-screen overlay) so the user
//! can press the hotkey while it is open and scan its sample code.

use crate::{platform_native, settings};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const LABEL: &str = "welcome";
const WIDTH: f64 = 560.0;
const MIN_HEIGHT: f64 = 380.0;
const MAX_HEIGHT: f64 = 820.0;

/// Open the guide the first time the app runs.
pub fn open_if_first_run(app: &AppHandle) -> tauri::Result<()> {
    if settings::welcome_done(app) {
        return Ok(());
    }
    // A menu-bar-only (Accessory) app cannot bring a window in front of other apps.
    // Be a regular app while the guide is open; back to the menu bar when it closes.
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);

    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("welcome.html".into()))
        .title("QRSnip")
        .inner_size(WIDTH, 640.0)
        .resizable(false)
        .center();
    // macOS: transparent title bar, the page draws underneath the traffic lights.
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    let win = builder.build()?;

    // Closing the window by any means counts as having seen it.
    let handle = app.clone();
    win.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { .. } => settings::mark_welcome_done(&handle),
        #[cfg(target_os = "macos")]
        WindowEvent::Destroyed => {
            let _ = handle.set_activation_policy(tauri::ActivationPolicy::Accessory);
        }
        _ => {}
    });
    let _ = win.set_focus();
    Ok(())
}

/// Whether the guide is on screen (the overlay must not hide the whole app then).
pub fn is_open(app: &AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some_and(|w| w.is_visible().unwrap_or(false))
}

/// The page measures its content and asks for a window of that height.
#[tauri::command]
pub fn welcome_fit(app: AppHandle, height: f64) -> Result<(), String> {
    let win = app.get_webview_window(LABEL).ok_or("guide window missing")?;
    win.set_size(tauri::LogicalSize::new(WIDTH, height.clamp(MIN_HEIGHT, MAX_HEIGHT)))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn welcome_finish(app: AppHandle) {
    settings::mark_welcome_done(&app);
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.close();
    }
}

/// macOS Screen Recording permission (always true on other systems).
#[tauri::command]
pub fn screen_permission_status() -> bool {
    platform_native::screen_capture_allowed()
}

/// Ask macOS for the permission. That is also what makes the app appear in the
/// Screen Recording list in System Settings, so call it before opening the pane.
#[tauri::command]
pub fn request_screen_permission() {
    platform_native::request_screen_capture();
}
