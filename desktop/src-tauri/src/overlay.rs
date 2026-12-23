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

/// What the overlay is opened for.
#[derive(Clone, Copy)]
enum Kind {
    /// Capture the screen and scan it.
    Scan,
    /// Show the settings panel over an empty scanner (no capture, so no need to hide first).
    Settings,
}

/// Hide the overlay, then publish the session for the page to read.
/// Blocking (~hundreds of ms for a capture): call from a worker thread.
fn prepare_session(app: &AppHandle, extra_delay_ms: u64, kind: Kind) -> Result<WebviewWindow, String> {
    let win = window(app)?;
    set_fullscreen(&win, false);
    let _ = win.hide();
    if matches!(kind, Kind::Scan) {
        std::thread::sleep(HIDE_SETTLE + Duration::from_millis(extra_delay_ms));
    }

    let started = std::time::Instant::now();
    let session = app.state::<Session>();
    let monitor = capture::monitor_under_cursor();
    // Cover the monitor even if capturing fails, so the notice fills the right screen.
    if let Ok(frame) = monitor.as_ref().map_err(|_| ()).and_then(|m| capture::frame(m).map_err(|_| ())) {
        let _ = place(&win, frame);
    }

    match kind {
        Kind::Settings => session.begin_panel("settings"),
        Kind::Scan => {
            let result = monitor.and_then(|m| capture::capture(&m));
            match &result {
                Ok(c) => eprintln!("[qrsnip] captured {}x{} in {:?}", c.width, c.height, started.elapsed()),
                Err(capture::CaptureError::Failed(msg)) => eprintln!("[qrsnip] capture failed: {msg}"),
                Err(capture::CaptureError::PermissionDenied) => {
                    eprintln!("[qrsnip] screen recording permission missing")
                }
            }
            session.begin(result.map_err(|e| e.hint()));
        }
    }
    Ok(win)
}

fn start(app: &AppHandle, extra_delay_ms: u64, kind: Kind) {
    let app = app.clone();
    std::thread::spawn(move || match prepare_session(&app, extra_delay_ms, kind) {
        // The page reads the new session on load, then asks us to show it (overlay_show).
        Ok(win) => {
            let _ = win.eval("location.reload()");
        }
        Err(err) => eprintln!("[qrsnip] could not open the overlay: {err}"),
    });
}

/// Entry point for the hotkey and for reopening the app.
pub fn start_scan(app: &AppHandle) {
    start(app, 0, Kind::Scan);
}

/// Like `start_scan`, but waits first, e.g. for a closing menu to fade out of the screenshot.
pub fn start_scan_after(app: &AppHandle, extra_delay_ms: u64) {
    start(app, extra_delay_ms, Kind::Scan);
}

/// Open the settings panel (tray menu → Settings…).
pub fn start_settings(app: &AppHandle) {
    start(app, 0, Kind::Settings);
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

#[tauri::command]
pub fn overlay_close(app: AppHandle, win: WebviewWindow, session: tauri::State<Session>) {
    session.end();
    set_fullscreen(&win, false);
    let _ = win.hide();
    // Hand focus back to the app the user was in.
    #[cfg(target_os = "macos")]
    if !crate::welcome::is_open(&app) {
        let _ = app.hide();
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/// "Try again" on a notice card: capture afresh. The page reloads itself on success.
#[tauri::command]
pub async fn retry_capture(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || prepare_session(&app, 0, Kind::Scan).map(|_| ()))
        .await
        .map_err(|e| e.to_string())?
}
