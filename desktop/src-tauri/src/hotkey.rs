//! The global "scan now" hotkey: validation, registration and rebinding.

use crate::{overlay, settings, tray};
use std::{str::FromStr, sync::Mutex};
use tauri::{AppHandle, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};

/// Same default as the browser extension (⌥Q on macOS).
pub const DEFAULT: &str = "Alt+Q";

/// The accelerator currently registered, e.g. "Alt+Q" / "Ctrl+Shift+K".
pub struct Hotkey(Mutex<String>);

impl Hotkey {
    pub fn new(accelerator: &str) -> Self {
        Hotkey(Mutex::new(accelerator.to_string()))
    }

    pub fn accelerator(&self) -> String {
        self.0.lock().unwrap().clone()
    }
}

/// Why a combination was refused. The page maps these codes to translated messages.
#[derive(Debug, PartialEq)]
pub enum Refusal {
    /// Not a usable combination (unparsable, or would hijack normal typing/copy-paste).
    Invalid,
    /// Reserved by the OS, or already taken by another app.
    Unavailable,
}

impl Refusal {
    fn code(&self) -> &'static str {
        match self {
            Refusal::Invalid => "invalid",
            Refusal::Unavailable => "unavailable",
        }
    }
}

/// A global hotkey fires in every app, so it must not steal everyday keys:
/// require Alt, or at least two modifiers (Ctrl+C, ⌘V or Shift+A alone are out).
fn validate(shortcut: &Shortcut) -> Result<(), Refusal> {
    let mods = shortcut.mods;
    let strong = mods.contains(Modifiers::ALT) || mods.bits().count_ones() >= 2;
    if mods.is_empty() || !strong {
        return Err(Refusal::Invalid);
    }

    // Combinations the OS owns (⌘⇧Q is Log Out on macOS, ⌘⇧3/4/5 are screenshots, Alt+F4 closes windows).
    let only_super_shift = mods == (Modifiers::SUPER | Modifiers::SHIFT);
    let reserved_super_shift = only_super_shift && matches!(shortcut.key, Code::KeyQ | Code::Digit3 | Code::Digit4 | Code::Digit5);
    let alt_f4 = mods == Modifiers::ALT && shortcut.key == Code::F4;
    if reserved_super_shift || alt_f4 {
        return Err(Refusal::Unavailable);
    }
    Ok(())
}

/// Register at startup: the saved hotkey, else the default. Never fatal.
pub fn register_initial(app: &AppHandle) -> Hotkey {
    let saved = settings::load_hotkey(app);
    for candidate in saved.iter().map(String::as_str).chain([DEFAULT]) {
        let registered = Shortcut::from_str(candidate)
            .map_err(|_| Refusal::Invalid)
            .and_then(|s| validate(&s).map(|_| s))
            .and_then(|s| app.global_shortcut().register(s).map_err(|_| Refusal::Unavailable));
        match registered {
            Ok(()) => return Hotkey::new(candidate),
            Err(refusal) => eprintln!("[qrsnip] hotkey {candidate} not usable: {}", refusal.code()),
        }
    }
    Hotkey::new("")
}

#[tauri::command]
pub fn hotkey_get(hotkey: State<Hotkey>) -> String {
    hotkey.0.lock().unwrap().clone()
}

/// Rebind. Returns the new accelerator, or an error code ("invalid" | "unavailable").
#[tauri::command]
pub fn hotkey_set(app: AppHandle, hotkey: State<Hotkey>, accelerator: String) -> Result<String, String> {
    let new = Shortcut::from_str(&accelerator).map_err(|_| Refusal::Invalid.code())?;
    validate(&new).map_err(|r| r.code())?;

    let gs = app.global_shortcut();
    let mut current = hotkey.0.lock().unwrap();
    let old = Shortcut::from_str(&current).ok();
    if old == Some(new) {
        return Ok(current.clone());
    }

    if let Some(old) = old {
        let _ = gs.unregister(old);
    }
    if gs.register(new).is_err() {
        // Keep the user's working hotkey if the new one is taken.
        if let Some(old) = old {
            let _ = gs.register(old);
        }
        return Err(Refusal::Unavailable.code().to_string());
    }

    settings::save_hotkey(&app, &accelerator)?;
    *current = accelerator.clone();
    tray::show_hotkey(&app, &accelerator);
    Ok(accelerator)
}

/// Handler for the global shortcut plugin.
pub fn on_pressed(app: &AppHandle) {
    overlay::start_scan(app);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(accelerator: &str) -> Result<(), Refusal> {
        validate(&Shortcut::from_str(accelerator).unwrap())
    }

    #[test]
    fn accepts_alt_or_two_modifiers() {
        assert_eq!(check("Alt+Q"), Ok(()));
        assert_eq!(check("Ctrl+Shift+K"), Ok(()));
        assert_eq!(check("Super+Alt+K"), Ok(()));
    }

    #[test]
    fn refuses_keys_that_hijack_everyday_typing() {
        assert_eq!(check("Ctrl+C"), Err(Refusal::Invalid));
        assert_eq!(check("Super+V"), Err(Refusal::Invalid));
        assert_eq!(check("Shift+A"), Err(Refusal::Invalid));
    }

    #[test]
    fn refuses_os_reserved_combinations() {
        assert_eq!(check("Super+Shift+Q"), Err(Refusal::Unavailable));
        assert_eq!(check("Super+Shift+4"), Err(Refusal::Unavailable));
        assert_eq!(check("Alt+F4"), Err(Refusal::Unavailable));
    }
}
