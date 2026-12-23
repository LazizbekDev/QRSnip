//! The "allow screen access" window. Shown instead of the full-screen overlay when macOS
//! has not granted Screen Recording: a normal, small window the user can move aside while
//! they flip the switch in System Settings. The page is desktop/web/permission.html.

use crate::{overlay, windows};
use tauri::{AppHandle, Manager};

/// Open (or bring forward) the window. Safe to call from any thread.
pub fn open(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Err(err) = windows::open(&handle, &windows::PERMISSION) {
            eprintln!("[qrsnip] could not open the permission window: {err}");
        }
    });
}

#[tauri::command]
pub fn permission_close(app: AppHandle) {
    if let Some(win) = app.get_webview_window(windows::PERMISSION.label) {
        let _ = win.close();
    }
}

/// Permission arrived while the window was open: close it and scan right away.
#[tauri::command]
pub fn permission_scan_now(app: AppHandle) {
    permission_close(app.clone());
    // A beat for the window to leave the screen, so it is not in the screenshot.
    overlay::start_scan_after(&app, 250);
}

/// macOS only reads a newly granted Screen Recording permission after the app restarts.
#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.restart();
}
