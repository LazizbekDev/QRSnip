// Screenshot harness: lets the real desktop pages run in an ordinary browser by faking the few
// Tauri commands they call. Used only by scripts/capture-screens.mjs.
(() => {
  const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  Object.defineProperty(navigator, "platform", { get: () => "MacIntel" }); // renders the macOS layout
  window.__TAURI__ = {
    core: {
      invoke: async (command) => {
        switch (command) {
          case "session_meta": return { hasCapture: true, hint: null };
          case "session_pixels": {
            const img = await loadImage("desk.png");
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0);
            const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const buffer = new ArrayBuffer(8 + data.length);
            const view = new DataView(buffer);
            view.setUint32(0, canvas.width, true);
            view.setUint32(4, canvas.height, true);
            new Uint8Array(buffer, 8).set(data);
            return buffer;
          }
          case "hotkey_get": return "Alt+Q";
          case "autostart_enabled": return false;
          default: return null;
        }
      },
    },
    event: { listen: async () => () => {} },
  };
})();
