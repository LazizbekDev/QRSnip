//! Settings the Rust side needs before the page exists (the global hotkey).
//! Everything else lives in the page's own storage (see desktop/web/platform.js).

use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Default, Serialize, Deserialize)]
struct Stored {
    hotkey: Option<String>,
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("settings.json"))
}

fn read(app: &AppHandle) -> Stored {
    path(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn load_hotkey(app: &AppHandle) -> Option<String> {
    read(app).hotkey
}

pub fn save_hotkey(app: &AppHandle, accelerator: &str) -> Result<(), String> {
    let path = path(app).ok_or("no config directory")?;
    let mut stored = read(app);
    stored.hotkey = Some(accelerator.to_string());
    fs::create_dir_all(path.parent().ok_or("bad config path")?).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&stored).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())
}
