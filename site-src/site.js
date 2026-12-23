// QRSnip download page: recommend the visitor's system and point the buttons at the newest
// published desktop release. Without this script both download buttons link to the Releases page.
(() => {
  const REPO = "LazizbekDev/QRSnip";
  const root = document.documentElement;
  const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
  const ua = navigator.userAgent || "";
  // Phones and tablets cannot install the desktop app: treat them like an unknown system (both buttons).
  const mobile = /android|iphone|ipad|ipod|mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /mac/i.test(platform));
  const os = mobile ? "other" : /mac/i.test(platform) ? "mac" : /win/i.test(platform) ? "win" : "other";
  root.classList.add(`os-${os}`);

  const links = (key) => document.querySelectorAll(`[data-dl="${key}"]`);
  const header = document.querySelector("[data-dl-auto]");

  async function latestDesktopRelease() {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(String(res.status));
    // Only desktop-v* tags are desktop releases; drafts are invisible here anyway.
    return (await res.json()).find((r) => !r.draft && /^desktop-v/.test(r.tag_name)) || null;
  }

  function apply(release) {
    const assets = release.assets || [];
    const found = { mac: assets.find((a) => /\.dmg$/i.test(a.name)), win: assets.find((a) => /setup\.exe$/i.test(a.name)) };
    for (const [key, asset] of Object.entries(found)) {
      if (!asset) continue;
      links(key).forEach((a) => (a.href = asset.browser_download_url));
      document.querySelectorAll(`[data-size="${key}"]`).forEach((el) => (el.textContent += ` · ${(asset.size / 1048576).toFixed(1)} MB`));
    }
    // The header button downloads straight away for a known system; otherwise it scrolls to the choices.
    if (header && found[os]) header.href = found[os].browser_download_url;
    const version = release.tag_name.replace(/^desktop-v/, "").replace(/-.*/, "");
    document.querySelectorAll("[data-version]").forEach((el) => {
      el.textContent = el.dataset.version.replace("{v}", version);
      el.hidden = false;
    });
    document.querySelectorAll("[data-soon]").forEach((el) => (el.hidden = true));
  }

  latestDesktopRelease().then((release) => release && apply(release)).catch(() => {});
})();
