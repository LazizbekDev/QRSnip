//! The scanner overlay: one borderless window covering the monitor that was
//! captured, showing the frozen screenshot. It is created once, hidden, and
//! reused for every scan.

use crate::capture::{self, Frame};
use crate::session::Session;
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "overlay";
/// Time for the compositor to drop our window before we screenshot the screen.
const HIDE_SETTLE: Duration = Duration::from_millis(120);

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("scanner.html".into()))
        .title("QRSnip")
        .visible(false)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .build()?;
    Ok(())
}

fn window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(LABEL).ok_or_else(|| "overlay window missing".to_string())
}

/// Cover exactly one monitor. Units match the platform: points on macOS, pixels on Windows.
fn place(win: &WebviewWindow, f: Frame) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        use tauri::{LogicalPosition, LogicalSize};
        win.set_position(LogicalPosition::new(f.x, f.y))?;
        win.set_size(LogicalSize::new(f.width, f.height))
    }
    #[cfg(not(target_os = "macos"))]
    {
        use tauri::{PhysicalPosition, PhysicalSize};
        win.set_position(PhysicalPosition::new(f.x, f.y))?;
        win.set_size(PhysicalSize::new(f.width, f.height))
    }
}

fn set_fullscreen(win: &WebviewWindow, on: bool) {
    // macOS "simple" fullscreen skips the Spaces animation and covers menu bar + Dock.
    #[cfg(target_os = "macos")]
    let _ = win.set_simple_fullscreen(on);
    #[cfg(not(target_os = "macos"))]
    let _ = win.set_fullscreen(on);
}

/// Hide the overlay and cover the monitor under the cursor with it (still hidden).
/// Returns the window and that monitor, if it could be determined.
fn cover_cursor_monitor(app: &AppHandle) -> Result<(WebviewWindow, Result<xcap::Monitor, capture::CaptureError>), String> {
    let win = window(app)?;
    set_fullscreen(&win, false);
    let _ = win.hide();
    let monitor = capture::monitor_under_cursor();
    // Cover the monitor even if capturing fails, so a notice fills the right screen.
    if let Ok(frame) = monitor.as_ref().map_err(|_| ()).and_then(|m| capture::frame(m).map_err(|_| ())) {
        let _ = place(&win, frame);
    }
    Ok((win, monitor))
}

/// Hide the overlay, capture the monitor under the cursor, and publish it as the session.
/// Returns the overlay to show, or `None` when macOS has not allowed screen capture: the
/// user then gets the permission window instead of a full-screen notice.
/// Blocking (~hundreds of ms): call from a worker thread.
fn prepare_session(app: &AppHandle, extra_delay_ms: u64) -> Result<Option<WebviewWindow>, String> {
    let (win, monitor) = cover_cursor_monitor(app)?;
    // Let the compositor drop our window before the screenshot.
    std::thread::sleep(HIDE_SETTLE + Duration::from_millis(extra_delay_ms));

    let started = std::time::Instant::now();
    let result = monitor.and_then(|m| capture::capture(&m));
    match &result {
        Ok(c) => eprintln!("[qrsnip] captured {}x{} in {:?}", c.width, c.height, started.elapsed()),
        Err(capture::CaptureError::Failed(msg)) => eprintln!("[qrsnip] capture failed: {msg}"),
        Err(capture::CaptureError::PermissionDenied) => eprintln!("[qrsnip] screen recording permission missing"),
    }
    if matches!(result, Err(capture::CaptureError::PermissionDenied)) {
        app.state::<Session>().end();
        crate::permission_window::open(app);
        return Ok(None);
    }
    app.state::<Session>().begin(result.map_err(|e| e.hint()));
    Ok(Some(win))
}

/// Entry point for the hotkey and for reopening the app.
pub fn start_scan(app: &AppHandle) {
    start_scan_after(app, 0);
}

/// Like `start_scan`, but waits first, e.g. for a closing menu to fade out of the screenshot.
pub fn start_scan_after(app: &AppHandle, extra_delay_ms: u64) {
    let app = app.clone();
    std::thread::spawn(move || match prepare_session(&app, extra_delay_ms) {
        // The page reads the new session on load, then asks us to show it (overlay_show).
        Ok(Some(win)) => {
            let _ = win.eval("location.reload()");
        }
        Ok(None) => {}
        Err(err) => eprintln!("[qrsnip] scan failed: {err}"),
    });
}

/// Called by the page once its UI is built. No-op unless a scan was requested,
/// so the initial page load at app start never shows an empty overlay.
#[tauri::command]
pub fn overlay_show(win: WebviewWindow, session: tauri::State<Session>) {
    if !session.is_active() {
        return;
    }
    set_fullscreen(&win, true);
    let _ = win.show();
    let _ = win.set_focus();
}

/// End the scan session and hide the overlay.
pub fn close(app: &AppHandle) {
    app.state::<Session>().end();
    if let Ok(win) = window(app) {
        set_fullscreen(&win, false);
        let _ = win.hide();
    }
    // Hand focus back to the app the user was in (unless one of our own windows is open).
    #[cfg(target_os = "macos")]
    if !crate::windows::any_visible(app) {
        let _ = app.hide();
    }
}

#[tauri::command]
pub fn overlay_close(app: AppHandle) {
    close(&app);
}

/// "Try again" on a notice card: capture afresh. The page reloads itself on success.
#[tauri::command]
pub async fn retry_capture(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || prepare_session(&app, 0).map(|_| ()))
        .await
        .map_err(|e| e.to_string())?
}
