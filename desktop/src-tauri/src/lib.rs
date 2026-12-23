mod capture;
mod overlay;
mod platform_native;
mod session;
mod system;

use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// Same default as the browser extension (⌥Q on macOS). Rebinding comes with a settings window.
const HOTKEY: &str = "Alt+Q";

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        overlay::start_scan(app);
                    }
                })
                .build(),
        )
        .manage(session::Session::default())
        .setup(|app| {
            overlay::create(app.handle())?;
            if let Err(err) = app.global_shortcut().register(HOTKEY) {
                eprintln!("[qrsnip] could not register {HOTKEY}: {err}");
            }
            overlay::start_scan(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            session::session_meta,
            session::session_pixels,
            overlay::overlay_show,
            overlay::overlay_close,
            overlay::retry_capture,
            system::open_external,
            system::open_system_settings,
            system::save_text_file,
        ])
        .build(tauri::generate_context!())
        .expect("error while building QRSnip desktop");

    app.run(|handle, event| {
        // Clicking the Dock icon starts a scan.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            overlay::start_scan(handle);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}
