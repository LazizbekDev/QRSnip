mod camera_window;
mod capture;
mod hotkey;
mod overlay;
mod permission_window;
mod platform_native;
mod session;
mod settings;
mod settings_window;
mod system;
mod tray;
mod welcome;
mod windows;

use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::ShortcutState;

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        hotkey::on_pressed(app);
                    }
                })
                .build(),
        )
        .manage(session::Session::default())
        .setup(|app| {
            // Menu-bar app: no Dock icon, no app menu. Quit lives in the tray menu.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            overlay::create(app.handle())?;
            let hotkey = hotkey::register_initial(app.handle());
            tray::create(app.handle(), &hotkey.accelerator())?;
            app.manage(hotkey);
            welcome::open_if_first_run(app.handle())?;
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
            tray::set_tray_labels,
            hotkey::hotkey_get,
            hotkey::hotkey_set,
            welcome::welcome_finish,
            windows::window_fit,
            settings_window::open_settings_window,
            camera_window::close_camera_window,
            permission_window::permission_close,
            permission_window::permission_scan_now,
            permission_window::restart_app,
            welcome::screen_permission_status,
            welcome::request_screen_permission,
            system::autostart_enabled,
            system::set_autostart,
        ])
        .build(tauri::generate_context!())
        .expect("error while building QRSnip desktop");

    app.run(|handle, event| {
        // Reopening the app (Dock/Finder) starts a scan.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            overlay::start_scan(handle);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}
