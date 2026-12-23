// Draws macOS traffic lights where the real window has them (the page leaves room for them).
document.addEventListener("DOMContentLoaded", () => {
  const dots = document.createElement("div");
  dots.style.cssText = "position:fixed;left:20px;top:19px;display:flex;gap:8px;z-index:99999";
  for (const color of ["#ff5f57", "#febc2e", "#28c840"]) {
    const dot = document.createElement("i");
    dot.style.cssText = `width:12px;height:12px;border-radius:50%;background:${color};display:block`;
    dots.append(dot);
  }
  document.body.append(dots);
});
