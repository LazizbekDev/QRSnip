//! The few OS calls Tauri and xcap do not cover: cursor position in the same
//! coordinate space xcap reports monitors in, and the screen-recording permission.

/// Cursor position in xcap's native units (points on macOS, pixels on Windows).
#[cfg(target_os = "macos")]
pub fn cursor_position() -> Option<(i32, i32)> {
    use std::ffi::c_void;

    #[repr(C)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const c_void) -> *const c_void;
        fn CGEventGetLocation(event: *const c_void) -> CGPoint;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(object: *const c_void);
    }

    // SAFETY: CGEventCreate(NULL) returns an owned event (or NULL); we release it exactly once.
    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if event.is_null() {
            return None;
        }
        let point = CGEventGetLocation(event);
        CFRelease(event);
        Some((point.x as i32, point.y as i32))
    }
}

#[cfg(target_os = "windows")]
pub fn cursor_position() -> Option<(i32, i32)> {
    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetCursorPos(point: *mut Point) -> i32;
    }

    let mut point = Point { x: 0, y: 0 };
    // SAFETY: `point` is a valid, writable POINT for the duration of the call.
    let ok = unsafe { GetCursorPos(&mut point) };
    (ok != 0).then_some((point.x, point.y))
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn cursor_position() -> Option<(i32, i32)> {
    None
}

/// macOS only: may this process capture other apps' windows? Always true elsewhere.
#[cfg(target_os = "macos")]
pub fn screen_capture_allowed() -> bool {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGPreflightScreenCaptureAccess() -> bool;
    }
    // SAFETY: no arguments, no pointers.
    unsafe { CGPreflightScreenCaptureAccess() }
}

/// Shows the system "Screen Recording" prompt once; later calls are silent.
#[cfg(target_os = "macos")]
pub fn request_screen_capture() {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGRequestScreenCaptureAccess() -> bool;
    }
    // SAFETY: no arguments, no pointers.
    unsafe {
        CGRequestScreenCaptureAccess();
    }
}

#[cfg(not(target_os = "macos"))]
pub fn screen_capture_allowed() -> bool {
    true
}

#[cfg(not(target_os = "macos"))]
pub fn request_screen_capture() {}
