//! One scan session: the screenshot (or the reason there is none) the scanner
//! page reads. Rust owns it until the scanner closes, so reloading the page
//! (language change, retry) just reads it again.

use crate::capture::Capture;
use serde::Serialize;
use std::sync::Mutex;
use tauri::{ipc::Response, State};

#[derive(Default)]
struct Inner {
    /// A scan was requested and the overlay may be shown.
    active: bool,
    capture: Option<Capture>,
    /// Notice reason when there is no capture (see CaptureError::hint).
    hint: Option<&'static str>,
}

#[derive(Default)]
pub struct Session(Mutex<Inner>);

impl Session {
    /// Start a session with the capture result.
    pub fn begin(&self, result: Result<Capture, &'static str>) {
        let mut s = self.0.lock().unwrap();
        s.active = true;
        match result {
            Ok(capture) => {
                s.capture = Some(capture);
                s.hint = None;
            }
            Err(hint) => {
                s.capture = None;
                s.hint = Some(hint);
            }
        }
    }

    pub fn is_active(&self) -> bool {
        self.0.lock().unwrap().active
    }

    pub fn end(&self) {
        *self.0.lock().unwrap() = Inner::default();
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionMeta {
    has_capture: bool,
    hint: Option<&'static str>,
}

#[tauri::command]
pub fn session_meta(session: State<Session>) -> SessionMeta {
    let s = session.0.lock().unwrap();
    SessionMeta {
        has_capture: s.capture.is_some(),
        hint: s.hint,
    }
}

/// Wire format: u32 LE width, u32 LE height, then width*height*4 RGBA bytes.
/// Raw pixels avoid a PNG encode/decode round trip through IPC.
#[tauri::command]
pub fn session_pixels(session: State<Session>) -> Result<Response, String> {
    let s = session.0.lock().unwrap();
    let capture = s.capture.as_ref().ok_or("no capture in this session")?;
    let mut out = Vec::with_capacity(8 + capture.rgba.len());
    out.extend_from_slice(&capture.width.to_le_bytes());
    out.extend_from_slice(&capture.height.to_le_bytes());
    out.extend_from_slice(&capture.rgba);
    Ok(Response::new(out))
}
