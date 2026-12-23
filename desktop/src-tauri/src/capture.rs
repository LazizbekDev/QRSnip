//! Screen capture. Returns raw pixels so the webview can hand them straight to
//! the shared decoder without a PNG encode/decode round trip.

use serde::Serialize;
use tauri::ipc::Response;
use xcap::Monitor;

#[derive(Serialize)]
pub struct MonitorInfo {
    index: usize,
    name: String,
    primary: bool,
    x: i32,
    y: i32,
    /// Physical pixels.
    width: u32,
    height: u32,
    /// OS scale factor (Retina = 2.0, Windows 150% = 1.5).
    scale: f32,
}

fn monitors() -> Result<Vec<Monitor>, String> {
    Monitor::all().map_err(|e| e.to_string())
}

fn describe(index: usize, m: &Monitor) -> Result<MonitorInfo, String> {
    let e = |err: xcap::XCapError| err.to_string();
    Ok(MonitorInfo {
        index,
        name: m.name().map_err(e)?,
        primary: m.is_primary().map_err(e)?,
        x: m.x().map_err(e)?,
        y: m.y().map_err(e)?,
        width: m.width().map_err(e)?,
        height: m.height().map_err(e)?,
        scale: m.scale_factor().map_err(e)?,
    })
}

#[tauri::command]
pub fn list_monitors() -> Result<Vec<MonitorInfo>, String> {
    monitors()?
        .iter()
        .enumerate()
        .map(|(i, m)| describe(i, m))
        .collect()
}

/// Wire format: u32 LE width, u32 LE height, then width*height*4 RGBA bytes.
#[tauri::command]
pub fn capture_monitor(index: usize) -> Result<Response, String> {
    let all = monitors()?;
    let monitor = all.get(index).ok_or_else(|| format!("no monitor at index {index}"))?;
    let image = monitor.capture_image().map_err(|e| e.to_string())?;

    let (width, height) = (image.width(), image.height());
    let mut out = Vec::with_capacity(8 + (width as usize) * (height as usize) * 4);
    out.extend_from_slice(&width.to_le_bytes());
    out.extend_from_slice(&height.to_le_bytes());
    out.extend_from_slice(&image.into_raw());
    Ok(Response::new(out))
}
