//! Menu-bar (macOS) / notification-area (Windows) presence: the app lives here
//! between scans. Menu labels are set by the page (`set_tray_labels`) so they
//! follow the same language as the rest of the UI.

use crate::{camera_window, overlay, settings_window};
use tauri::{
    image::Image,
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, State,
};

const ID_SCAN: &str = "scan";
const ID_CAMERA: &str = "camera";
const ID_SETTINGS: &str = "settings";
const ID_QUIT: &str = "quit";
/// The menu has to be closed and faded out before we screenshot the screen.
const MENU_CLOSE_DELAY_MS: u64 = 350;

/// Items kept so their text can change when the user switches language.
pub struct TrayMenu {
    scan: MenuItem<tauri::Wry>,
    camera: MenuItem<tauri::Wry>,
    settings: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

pub fn create(app: &AppHandle, hotkey: &str) -> tauri::Result<()> {
    // English until the page reports the user's language.
    let scan = MenuItem::with_id(app, ID_SCAN, "Scan screen", true, (!hotkey.is_empty()).then_some(hotkey))?;
    let camera = MenuItem::with_id(app, ID_CAMERA, "Scan with camera", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, ID_SETTINGS, "Settings…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, ID_QUIT, "Quit QRSnip", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&scan, &camera, &settings, &PredefinedMenuItem::separator(app)?, &quit])?;

    let builder = TrayIconBuilder::with_id("main")
        .tooltip("QRSnip")
        .menu(&menu)
        .on_menu_event(on_menu_event);

    // macOS: a monochrome "template" image that adapts to light/dark menu bars.
    // Windows: the full-colour app icon (a black glyph vanishes on a dark taskbar).
    #[cfg(target_os = "macos")]
    let builder = builder.icon_templated(Image::from_bytes(include_bytes!("../icons/tray-template.png"))?);
    #[cfg(not(target_os = "macos"))]
    let builder = {
        // An owned copy, because the tray outlives this function.
        let icon: Image<'static> =
            app.default_window_icon().cloned().map(Image::to_owned).ok_or(tauri::Error::WindowNotFound)?;
        builder
            .icon(icon)
            // Windows convention: left click acts, right click opens the menu.
            .show_menu_on_left_click(false)
            .on_tray_icon_event(|tray, event| {
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                    overlay::start_scan(tray.app_handle());
                }
            })
    };

    builder.build(app)?;
    app.manage(TrayMenu { scan, camera, settings, quit });
    Ok(())
}

fn on_menu_event(app: &AppHandle, event: MenuEvent) {
    match event.id.as_ref() {
        ID_SCAN => overlay::start_scan_after(app, MENU_CLOSE_DELAY_MS),
        ID_CAMERA => camera_window::open(app),
        ID_SETTINGS => settings_window::open(app),
        ID_QUIT => app.exit(0),
        _ => {}
    }
}

#[tauri::command]
pub fn set_tray_labels(
    menu: State<TrayMenu>,
    scan: String,
    camera: String,
    settings: String,
    quit: String,
) -> Result<(), String> {
    menu.scan.set_text(scan).map_err(|e| e.to_string())?;
    menu.camera.set_text(camera).map_err(|e| e.to_string())?;
    menu.settings.set_text(settings).map_err(|e| e.to_string())?;
    menu.quit.set_text(quit).map_err(|e| e.to_string())
}

/// Show the current hotkey next to "Scan screen". Cosmetic, so failures are ignored.
pub fn show_hotkey(app: &AppHandle, accelerator: &str) {
    if let Some(menu) = app.try_state::<TrayMenu>() {
        let _ = menu.scan.set_accelerator(Some(accelerator));
    }
}
