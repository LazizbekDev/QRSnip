// ─── QRSnip · Universal Decoder (native + ZXing WASM) ───────────────────────

const NATIVE_FORMATS = [
  "qr_code",
  "aztec",
  "data_matrix",
  "pdf417",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "code_93",
  "codabar",
  "itf",
];

/** @type {BarcodeDetector | null} */
let nativeDetector = null;
let zxingReady = false;
let initPromise = null;

/**
 * Normalize ZXing / BarcodeDetector format names to snake_case ids.
 * @param {string} format
 * @returns {string}
 */
function normalizeFormat(format) {
  if (!format) return "unknown";
  const raw = String(format).trim();
  const lower = raw.toLowerCase().replace(/[\s-]+/g, "_");

  const aliases = {
    qrcode: "qr_code",
    qr_code_model_1: "qr_code",
    qr_code_model_2: "qr_code",
    microqrcode: "micro_qr_code",
    micro_qrcode: "micro_qr_code",
    rmqrcode: "rm_qr_code",
    r_m_qr_code: "rm_qr_code",
    datamatrix: "data_matrix",
    maxicode: "maxi_code",
    azteccode: "aztec",
    aztecrune: "aztec_rune",
    pdf_417: "pdf417",
    compactpdf417: "compact_pdf417",
    micropdf417: "micro_pdf417",
    code39: "code_39",
    code39std: "code_39",
    code39ext: "code_39",
    code32: "code_32",
    code93: "code_93",
    code128: "code_128",
    ean13: "ean_13",
    ean8: "ean_8",
    eanupc: "ean_13",
    upca: "upc_a",
    upce: "upc_e",
    isbn: "ean_13",
    itf14: "itf_14",
    databar: "databar",
    databaromni: "databar",
    databarstk: "databar_stacked",
    databarstkomni: "databar_stacked",
    databarltd: "databar_limited",
    databarexp: "databar_expanded",
    databarexpstk: "databar_expanded",
    telepenalpha: "telepen",
    telepennumeric: "telepen",
  };

  if (aliases[lower]) return aliases[lower];
  // Already snake_case from BarcodeDetector
  if (/^[a-z0-9_]+$/.test(lower)) return lower;
  // CamelCase → snake_case
  return raw
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

/**
 * @param {HTMLCanvasElement | HTMLImageElement} source
 * @returns {HTMLCanvasElement}
 */
function toCanvas(source) {
  if (source instanceof HTMLCanvasElement) return source;
  const canvas = document.createElement("canvas");
  const w = source.naturalWidth || source.width || 1;
  const h = source.naturalHeight || source.height || 1;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0);
  return canvas;
}

/**
 * Initialize native BarcodeDetector + ZXing WASM (idempotent).
 * @returns {Promise<void>}
 */
function initDecoder() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      if (typeof BarcodeDetector !== "undefined") {
        let formats = NATIVE_FORMATS;
        if (typeof BarcodeDetector.getSupportedFormats === "function") {
          const supported = await BarcodeDetector.getSupportedFormats();
          formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
        }
        nativeDetector = new BarcodeDetector({
          formats: formats.length ? formats : undefined,
        });
      }
    } catch (err) {
      console.warn("[QRSnip] Native BarcodeDetector init failed:", err);
      nativeDetector = null;
    }

    try {
      if (typeof QRSnipZXing !== "undefined" && QRSnipZXing.init) {
        await QRSnipZXing.init();
        zxingReady = true;
      } else {
        console.warn("[QRSnip] ZXing bundle not loaded");
      }
    } catch (err) {
      console.warn("[QRSnip] ZXing WASM init failed:", err);
      zxingReady = false;
    }

    if (!nativeDetector && !zxingReady) {
      throw new Error("No barcode decoder available");
    }
  })();
  return initPromise;
}

/**
 * @param {{ x: number, y: number }[]} points
 * @returns {{ x: number, y: number, width: number, height: number } | null}
 */
function bboxFromPoints(points) {
  if (!points?.length) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const width = maxX - minX;
  const height = maxY - minY;
  if (width <= 0 || height <= 0) return null;
  return { x: minX, y: minY, width, height };
}

/**
 * @param {{ x: number, y: number, width: number, height: number }} bbox
 * @returns {number}
 */
function bboxArea(bbox) {
  return bbox.width * bbox.height;
}

/**
 * One decode pass over a canvas.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<{ rawValue: string, format: string, bbox: { x: number, y: number, width: number, height: number } }[]>}
 */
async function detectOnce(canvas) {
  /** @type {Map<string, { rawValue: string, format: string, bbox: { x: number, y: number, width: number, height: number } }>} */
  const byValue = new Map();

  const push = (rawValue, format, bbox) => {
    const text = (rawValue || "").trim();
    if (!text || !bbox) return;
    const fmt = normalizeFormat(format);
    const existing = byValue.get(text);
    if (!existing) {
      byValue.set(text, { rawValue: text, format: fmt, bbox });
      return;
    }
    if (bboxArea(bbox) > bboxArea(existing.bbox)) {
      existing.bbox = bbox;
    }
  };

  if (nativeDetector) {
    try {
      const barcodes = await nativeDetector.detect(canvas);
      for (const b of barcodes) {
        let bbox = null;
        if (b.boundingBox) {
          bbox = {
            x: b.boundingBox.x,
            y: b.boundingBox.y,
            width: b.boundingBox.width,
            height: b.boundingBox.height,
          };
        } else if (b.cornerPoints?.length) {
          bbox = bboxFromPoints(b.cornerPoints);
        }
        push(b.rawValue || "", b.format || "unknown", bbox);
      }
    } catch (err) {
      console.warn("[QRSnip] Native detect failed:", err);
    }
  }

  if (zxingReady) {
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const zxResults = await QRSnipZXing.read(imageData);
      for (const r of zxResults || []) {
        if (r && r.isValid === false) continue;
        const text = r.text || "";
        const pos = r.position;
        const bbox = pos
          ? bboxFromPoints([pos.topLeft, pos.topRight, pos.bottomRight, pos.bottomLeft])
          : null;
        push(text, r.format || "unknown", bbox);
      }
    } catch (err) {
      console.warn("[QRSnip] ZXing detect failed:", err);
    }
  }

  return Array.from(byValue.values());
}

// ─── Second chance for small, blurry or faint codes ─────────────────────────
// Tried only when the untouched image has no readable code.
const ENHANCE_PASSES = [
  { scale: 2, sharpen: { radius: 4, amount: 3 } }, // small and blurred
  { scale: 2, filter: "grayscale(1) contrast(2.5)" }, // faint and noisy
  { scale: 1, sharpen: { radius: 2, amount: 2 } }, // slightly soft
];
/** Upper size of an enhanced copy, so large images stay responsive. */
const ENHANCE_MAX_PIXELS = 8_000_000;
/** White margin added around the copy; a tight crop has no quiet zone. */
const ENHANCE_PAD = 24;

function blankCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

/**
 * Unsharp mask on the grey values.
 * @param {HTMLCanvasElement} source
 */
function unsharp(source, { radius, amount }) {
  const { width, height } = source;
  const blurred = blankCanvas(width, height);
  blurred.ctx.filter = `blur(${radius}px)`;
  blurred.ctx.drawImage(source, 0, 0);
  const soft = blurred.ctx.getImageData(0, 0, width, height).data;
  const ctx = source.getContext("2d");
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const grey = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    const softGrey = (soft[i] * 77 + soft[i + 1] * 150 + soft[i + 2] * 29) >> 8;
    d[i] = d[i + 1] = d[i + 2] = grey + amount * (grey - softGrey); // clamped by the array
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * @returns {Promise<Awaited<ReturnType<typeof detectOnce>>>} bounding boxes are
 *   mapped back to the coordinates of `source`.
 */
async function detectEnhanced(source) {
  const fit = Math.sqrt(ENHANCE_MAX_PIXELS / (source.width * source.height));
  for (const pass of ENHANCE_PASSES) {
    const scale = Math.min(pass.scale, fit);
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const { canvas, ctx } = blankCanvas(width + 2 * ENHANCE_PAD, height + 2 * ENHANCE_PAD);
    ctx.imageSmoothingQuality = "high";
    ctx.filter = pass.filter || "none";
    ctx.drawImage(source, ENHANCE_PAD, ENHANCE_PAD, width, height);
    ctx.filter = "none";
    if (pass.sharpen) unsharp(canvas, pass.sharpen);

    const found = await detectOnce(canvas);
    if (found.length) {
      return found.map((r) => ({
        ...r,
        bbox: {
          x: (r.bbox.x - ENHANCE_PAD) / scale,
          y: (r.bbox.y - ENHANCE_PAD) / scale,
          width: r.bbox.width / scale,
          height: r.bbox.height / scale,
        },
      }));
    }
  }
  return [];
}

/**
 * Detect barcodes with bounding boxes in natural image pixel coordinates.
 * @param {HTMLCanvasElement | HTMLImageElement} source
 * @param {{ enhance?: boolean }} [options] enhance: retry sharpened / upscaled
 *   copies when nothing is found. Slower, so use it where a code is expected.
 */
async function detectCodesWithBounds(source, { enhance = false } = {}) {
  await initDecoder();
  const canvas = toCanvas(source);
  const found = await detectOnce(canvas);
  return found.length || !enhance ? found : detectEnhanced(canvas);
}

/**
 * Detect barcodes using native API and/or ZXing WASM. Dedupes by raw value.
 * @param {HTMLCanvasElement | HTMLImageElement} source
 * @param {{ enhance?: boolean }} [options]
 * @returns {Promise<{ rawValue: string, format: string }[]>}
 */
async function detectCodes(source, options) {
  const withBounds = await detectCodesWithBounds(source, options);
  return withBounds.map(({ rawValue, format }) => ({ rawValue, format }));
}

/**
 * @returns {boolean}
 */
function isDecoderReady() {
  return !!(nativeDetector || zxingReady);
}
