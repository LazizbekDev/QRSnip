//! The first-run guide: a normal window (not the full-screen overlay) so the user
//! can press the hotkey while it is open and scan its sample code.

use crate::{platform_native, settings};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const LABEL: &str = "welcome";

/// Open the guide the first time the app runs.
pub fn open_if_first_run(app: &AppHandle) -> tauri::Result<()> {
    if settings::welcome_done(app) {
        return Ok(());
    }
    // A menu-bar-only (Accessory) app cannot bring a window in front of other apps.
    // Be a regular app while the guide is open; back to the menu bar when it closes.
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);

    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("welcome.html".into()))
        .title("QRSnip")
        .inner_size(520.0, 740.0)
        .resizable(false)
        .center()
        .build()?;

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
