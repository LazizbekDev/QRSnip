//! The first-run guide: a normal window (not the full-screen overlay) so the user
//! can press the hotkey while it is open and scan its sample code.

use crate::{platform_native, settings, windows};
use tauri::{AppHandle, Manager, WindowEvent};

/// Open the guide the first time the app runs.
pub fn open_if_first_run(app: &AppHandle) -> tauri::Result<()> {
    if settings::welcome_done(app) {
        return Ok(());
    }
    let (win, created) = windows::open(app, &windows::WELCOME)?;
    if created {
        // Closing the window by any means counts as having seen it.
        let handle = app.clone();
        win.on_window_event(move |event| {
            if matches!(event, WindowEvent::CloseRequested { .. }) {
                settings::mark_welcome_done(&handle);
            }
        });
    }
    Ok(())
}

#[tauri::command]
pub fn welcome_finish(app: AppHandle) {
    settings::mark_welcome_done(&app);
    if let Some(win) = app.get_webview_window(windows::WELCOME.label) {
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
