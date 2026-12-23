//! The camera scanner (tray menu → Scan with camera): its own small window, not
//! the full-screen overlay. The page is desktop/web/camera.html.

use crate::windows;
use tauri::{AppHandle, Manager};

pub fn open(app: &AppHandle) {
    if let Err(err) = windows::open(app, &windows::CAMERA) {
        eprintln!("[qrsnip] could not open the camera window: {err}");
    }
}

#[tauri::command]
pub fn close_camera_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window(windows::CAMERA.label) {
        let _ = win.close();
    }
}
