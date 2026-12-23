// QRSnip download page: pick the visitor's OS and point the buttons at the latest published
// desktop release. Everything works without this script (buttons link to the Releases page).
(() => {
  const REPO = "LazizbekDev/QRSnip";
  const root = document.documentElement;
  const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || "";
  root.classList.add(/mac|iphone|ipad/i.test(platform) ? "os-mac" : /win/i.test(platform) ? "os-win" : "os-other");

  const formatSize = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

  async function latestDesktopRelease() {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(String(res.status));
    // Releases of the browser extension (if any) use other tags; only desktop-v* are ours here.
    return (await res.json()).find((r) => !r.draft && /^desktop-v/.test(r.tag_name)) || null;
  }

  function apply(release) {
    const assets = release.assets || [];
    const targets = [
      ["mac", assets.find((a) => /\.dmg$/i.test(a.name))],
      ["win", assets.find((a) => /setup\.exe$/i.test(a.name))],
    ];
    for (const [key, asset] of targets) {
      if (!asset) continue;
      document.querySelectorAll(`[data-dl="${key}"]`).forEach((a) => (a.href = asset.browser_download_url));
      document.querySelectorAll(`[data-size="${key}"]`).forEach((el) => (el.textContent += ` · ${formatSize(asset.size)}`));
    }
    const version = release.tag_name.replace(/^desktop-v/, "").replace(/-.*/, "");
    document.querySelectorAll("[data-version]").forEach((el) => {
      el.textContent = el.dataset.version.replace("{v}", version);
      el.hidden = false;
    });
    document.querySelectorAll("[data-soon]").forEach((el) => (el.hidden = true));
  }

  latestDesktopRelease().then((release) => release && apply(release)).catch(() => {});
})();
