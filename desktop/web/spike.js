/* Phase 0 spike: capture a display via Rust, decode it with the shared decoder.
 * Throwaway code — measures the risky parts listed in plans.md, nothing more. */
const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const $ = (id) => document.getElementById(id);
const envEl = $("env");
const resultsEl = $("results");
const canvas = $("shot");

const log = (el, line, cls) => {
  const row = document.createElement("div");
  if (cls) row.className = cls;
  row.textContent = line;
  el.appendChild(row);
};

/** Raw capture format from Rust: u32 LE width, u32 LE height, then RGBA bytes. */
function toImageData(buffer) {
  const header = new DataView(buffer, 0, 8);
  const width = header.getUint32(0, true);
  const height = header.getUint32(4, true);
  return new ImageData(new Uint8ClampedArray(buffer, 8, width * height * 4), width, height);
}

async function describeEnvironment() {
  envEl.textContent = "";
  log(envEl, `devicePixelRatio: ${window.devicePixelRatio}`);
  log(envEl, `native BarcodeDetector: ${typeof BarcodeDetector !== "undefined" ? "yes" : "no"}`);
  log(envEl, `getUserMedia: ${navigator.mediaDevices?.getUserMedia ? "yes" : "no"}`);
  try {
    const monitors = await invoke("list_monitors");
    monitors.forEach((m) =>
      log(envEl, `monitor #${m.index}${m.primary ? " (primary)" : ""} ${m.name}: ${m.width}x${m.height} @ (${m.x},${m.y}) scale ${m.scale}`),
    );
  } catch (err) {
    log(envEl, `list_monitors failed: ${err}`, "bad");
  }
}

async function captureAndDecode(index = 0) {
  resultsEl.textContent = "";
  const t0 = performance.now();
  let buffer;
  try {
    buffer = await invoke("capture_monitor", { index });
  } catch (err) {
    log(resultsEl, `capture failed: ${err}`, "bad");
    return;
  }
  const t1 = performance.now();
  const image = toImageData(buffer);
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").putImageData(image, 0, 0);
  log(resultsEl, `captured ${image.width}x${image.height} in ${(t1 - t0).toFixed(0)} ms (incl. IPC)`);

  try {
    await initDecoder();
    const t2 = performance.now();
    const codes = await detectCodesWithBounds(canvas, { enhance: false });
    log(resultsEl, `decoded ${codes.length} code(s) in ${(performance.now() - t2).toFixed(0)} ms`, codes.length ? "ok" : "");
    codes.forEach((c) => log(resultsEl, `  [${c.format}] ${c.rawValue}`));
  } catch (err) {
    log(resultsEl, `decode failed: ${err}`, "bad");
  }
}

$("capture").addEventListener("click", () => captureAndDecode());
listen("hotkey", () => captureAndDecode());
describeEnvironment();
