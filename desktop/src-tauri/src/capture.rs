//! Screen capture of the monitor under the cursor.

use crate::platform_native;
use xcap::Monitor;

/// Raw RGBA pixels of one monitor (physical pixels).
pub struct Capture {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// A monitor's frame in xcap's native units: points on macOS, pixels on Windows.
/// Exactly the units the OS window APIs use on that platform (see overlay::place).
#[derive(Clone, Copy, Debug)]
pub struct Frame {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

pub enum CaptureError {
    /// macOS Screen Recording permission is missing.
    PermissionDenied,
    Failed(String),
}

impl CaptureError {
    /// Notice reason understood by shared/ui/cropper.js (NOTICE_REASONS).
    pub fn hint(&self) -> &'static str {
        match self {
            CaptureError::PermissionDenied => "screen_permission",
            CaptureError::Failed(_) => "capture_failed",
        }
    }
}

fn failed(err: impl ToString) -> CaptureError {
    CaptureError::Failed(err.to_string())
}

/// The monitor the cursor is on; the primary monitor if that cannot be determined.
pub fn monitor_under_cursor() -> Result<Monitor, CaptureError> {
    if let Some((x, y)) = platform_native::cursor_position() {
        if let Ok(monitor) = Monitor::from_point(x, y) {
            return Ok(monitor);
        }
    }
    let monitors = Monitor::all().map_err(failed)?;
    let primary = monitors.iter().position(|m| m.is_primary().unwrap_or(false));
    monitors
        .into_iter()
        .nth(primary.unwrap_or(0))
        .ok_or_else(|| failed("no monitors found"))
}

pub fn frame(monitor: &Monitor) -> Result<Frame, CaptureError> {
    Ok(Frame {
        x: monitor.x().map_err(failed)?,
        y: monitor.y().map_err(failed)?,
        width: monitor.width().map_err(failed)?,
        height: monitor.height().map_err(failed)?,
    })
}

pub fn capture(monitor: &Monitor) -> Result<Capture, CaptureError> {
    if !platform_native::screen_capture_allowed() {
        // Without permission macOS silently returns only the wallpaper; ask once and report.
        platform_native::request_screen_capture();
        return Err(CaptureError::PermissionDenied);
    }
    let image = monitor.capture_image().map_err(failed)?;
    Ok(Capture {
        width: image.width(),
        height: image.height(),
        rgba: image.into_raw(),
    })
}
