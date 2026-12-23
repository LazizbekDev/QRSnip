//! The app's regular windows (first-run guide, Settings): ordinary, decorated
//! windows, as opposed to the full-screen scanner overlay in overlay.rs.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// One regular window: its label, the page it shows and its (fixed) width in points.
pub struct Spec {
    pub label: &'static str,
    pub page: &'static str,
    pub width: f64,
    /// Initial height; pages then ask for the height of their content (`window_fit`).
    pub height: f64,
    /// macOS: draw the page under a transparent title bar (pages that have their own header can opt out).
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub transparent_title_bar: bool,
}

pub const WELCOME: Spec = Spec { label: "welcome", page: "welcome.html", width: 560.0, height: 640.0, transparent_title_bar: true };
pub const SETTINGS: Spec = Spec { label: "settings", page: "preferences.html", width: 520.0, height: 600.0, transparent_title_bar: true };
pub const CAMERA: Spec = Spec { label: "camera", page: "camera.html", width: 720.0, height: 540.0, transparent_title_bar: true };
pub const PERMISSION: Spec = Spec { label: "permission", page: "permission.html", width: 460.0, height: 520.0, transparent_title_bar: true };
const ALL: [&Spec; 4] = [&WELCOME, &SETTINGS, &CAMERA, &PERMISSION];

const MIN_WIDTH: f64 = 360.0;
const MAX_WIDTH: f64 = 900.0;
const MIN_HEIGHT: f64 = 220.0;
const MAX_HEIGHT: f64 = 820.0;

/// Show the window, creating it if needed. Returns it and whether it was newly created.
pub fn open(app: &AppHandle, spec: &'static Spec) -> tauri::Result<(WebviewWindow, bool)> {
    if let Some(win) = app.get_webview_window(spec.label) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok((win, false));
    }

    // A menu-bar-only (Accessory) app cannot bring a window in front of other apps.
    // Be a regular app while one of these windows is open.
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);

    let builder = WebviewWindowBuilder::new(app, spec.label, WebviewUrl::App(spec.page.into()))
        .title("QRSnip")
        .inner_size(spec.width, spec.height)
        .resizable(false)
        .center()
        // No white flash while the page loads.
        .background_color(tauri::window::Color(12, 16, 20, 255));
    // macOS: transparent title bar, the page draws underneath the traffic lights.
    #[cfg(target_os = "macos")]
    let builder = if spec.transparent_title_bar {
        builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
    } else {
        builder
    };
    let win = builder.build()?;

    #[cfg(target_os = "macos")]
    {
        let handle = app.clone();
        win.on_window_event(move |event| {
            // Back to menu-bar-only once the last regular window is gone.
            if matches!(event, tauri::WindowEvent::Destroyed) && !other_open(&handle, spec.label) {
                let _ = handle.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
        });
    }
    let _ = win.set_focus();
    Ok((win, true))
}

#[cfg(target_os = "macos")]
fn other_open(app: &AppHandle, closing: &str) -> bool {
    ALL.iter().any(|s| s.label != closing && app.get_webview_window(s.label).is_some())
}

/// Whether one of these windows is on screen (the overlay must not hide the whole app then).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn any_visible(app: &AppHandle) -> bool {
    ALL.iter().any(|s| app.get_webview_window(s.label).is_some_and(|w| w.is_visible().unwrap_or(false)))
}

/// A page asks for a window of the size its content needs. `width` is optional: most
/// windows keep their fixed width; the camera window switches between picture and result.
#[tauri::command]
pub fn window_fit(app: AppHandle, label: String, height: f64, width: Option<f64>) -> Result<(), String> {
    let spec = ALL.iter().find(|s| s.label == label).ok_or("unknown window")?;
    let win = app.get_webview_window(spec.label).ok_or("window not open")?;
    let new_width = width.map_or(spec.width, |w| w.clamp(MIN_WIDTH, MAX_WIDTH));
    let size = tauri::LogicalSize::new(new_width, height.clamp(MIN_HEIGHT, MAX_HEIGHT));
    let width_changed = win.inner_size().ok().zip(win.scale_factor().ok()).map_or(false, |(inner, scale)| {
        (inner.width as f64 / scale - new_width).abs() > 1.0
    });
    win.set_size(size).map_err(|e| e.to_string())?;
    if width_changed {
        let _ = win.center(); // a resize keeps the top-left corner; keep the window on screen
    }
    Ok(())
}
