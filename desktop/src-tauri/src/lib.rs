mod capture;

use tauri::Emitter;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// Default hotkey for the spike. The real default is an open question (plans.md).
const HOTKEY: &str = "CommandOrControl+Shift+Q";

pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        let _ = app.emit("hotkey", ());
                    }
                })
                .build(),
        )
        .setup(|app| {
            app.global_shortcut().register(HOTKEY)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            capture::list_monitors,
            capture::capture_monitor
        ])
        .run(tauri::generate_context!())
        .expect("error while running QRSnip desktop");
}
