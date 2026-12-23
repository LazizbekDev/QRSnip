// QRSnip download pages. Two jobs, both reading the public GitHub release list (version metadata only):
//  1. recommend the visitor's system and point the download buttons straight at the newest installer;
//  2. on the Releases page, list every desktop release with direct download links.
// Without this script the buttons link to the Releases page of this site.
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
  const CACHE = "qrsnip-releases-v1";

  // Unauthenticated GitHub API calls are limited per IP, so the list is kept for a few minutes per tab.
  async function desktopReleases() {
    try {
      const hit = JSON.parse(sessionStorage.getItem(CACHE) || "null");
      if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.list;
    } catch {}
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=50`, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(String(res.status));
    // Only desktop-v* tags are desktop releases; drafts are invisible here anyway.
    const list = (await res.json()).filter((r) => !r.draft && /^desktop-v/.test(r.tag_name)).map((r) => ({
      tag: r.tag_name, date: r.published_at || r.created_at, pre: !!r.prerelease, body: r.body || "",
      files: {
        mac: pick(r.assets, /\.dmg$/i),
        win: pick(r.assets, /setup\.exe$/i),
      },
    }));
    try { sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), list })); } catch {}
    return list;
  }

  function pick(assets, re) {
    const a = (assets || []).find((x) => re.test(x.name));
    return a ? { name: a.name, size: a.size, url: a.browser_download_url } : null;
  }
  const versionOf = (tag) => tag.replace(/^desktop-v/, "").replace(/-.*/, "");
  const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

  // ── Download page: buttons ──────────────────────────────────────────────────
  function apply(release) {
    for (const [key, file] of Object.entries(release.files)) {
      if (!file) continue;
      links(key).forEach((a) => (a.href = file.url));
      document.querySelectorAll(`[data-size="${key}"]`).forEach((el) => (el.textContent += ` · ${mb(file.size)}`));
    }
    // The header button downloads straight away for a known system; otherwise it goes to the choices.
    if (header && release.files[os]) header.href = release.files[os].url;
    document.querySelectorAll("[data-version]").forEach((el) => {
      el.textContent = el.dataset.version.replace("{v}", versionOf(release.tag));
      el.hidden = false;
    });
    document.querySelectorAll("[data-soon]").forEach((el) => (el.hidden = true));
  }

  // ── Releases page: the full list ────────────────────────────────────────────
  const box = document.querySelector("[data-releases]");

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Release notes are Markdown written by the maintainer; show them as plain text, never as HTML.
  function notes(body) {
    const wrap = el("div", "rel-notes-body");
    let ul = null;
    for (const raw of body.split(/\r?\n/)) {
      const line = raw.replace(/^#+\s*/, "").replace(/\*\*|__|`/g, "").trim();
      if (!line) { ul = null; continue; }
      if (/^[-*]\s+/.test(line)) {
        if (!ul) wrap.appendChild((ul = el("ul")));
        ul.appendChild(el("li", "", line.replace(/^[-*]\s+/, "")));
      } else {
        ul = null;
        wrap.appendChild(el("p", "", line));
      }
    }
    return wrap.childNodes.length ? wrap : null;
  }

  function fileRow(t, key, file) {
    const row = el(file ? "a" : "div", `rel-file${file ? "" : " is-missing"}`);
    const icon = document.querySelector(`template[data-icon="${key}"]`);
    if (icon) row.appendChild(icon.content.cloneNode(true));
    const text = el("span", "rel-file-text");
    text.appendChild(el("strong", "", t[key]));
    text.appendChild(el("small", "", file ? `${file.name} · ${mb(file.size)}` : t.noFile));
    row.appendChild(text);
    if (file) {
      row.href = file.url;
      row.dataset.os = key;
      row.appendChild(el("span", "rel-file-go", t.download));
    }
    return row;
  }

  function card(t, r, isLatest) {
    const art = el("article", `rel${isLatest ? " rel--latest" : ""}`);
    const head = el("div", "rel-head");
    head.appendChild(el("h2", "", t.version.replace("{v}", versionOf(r.tag))));
    if (isLatest) head.appendChild(el("span", "rel-tag", t.latest));
    if (r.pre) head.appendChild(el("span", "rel-tag rel-tag--pre", t.pre));
    const time = el("time", "", new Date(r.date).toLocaleDateString(t.locale, { year: "numeric", month: "long", day: "numeric" }));
    time.dateTime = r.date;
    head.appendChild(time);
    art.appendChild(head);

    const files = el("div", "rel-files");
    // The visitor's own system first.
    (os === "win" ? ["win", "mac"] : ["mac", "win"]).forEach((k) => files.appendChild(fileRow(t, k, r.files[k])));
    art.appendChild(files);

    const n = notes(r.body);
    if (n) {
      const d = el("details", "rel-notes");
      d.open = isLatest;
      d.appendChild(el("summary", "", t.notes));
      d.appendChild(n);
      art.appendChild(d);
    }
    return art;
  }

  function renderReleases(list) {
    const t = JSON.parse(box.dataset.i18n);
    box.replaceChildren();
    if (!list.length) {
      box.appendChild(el("p", "rel-status", t.empty));
      return;
    }
    box.appendChild(card(t, list[0], true));
    if (list.length > 1) {
      box.appendChild(el("h2", "rel-older", t.older));
      list.slice(1).forEach((r) => box.appendChild(card(t, r, false)));
    }
  }

  function renderError() {
    const t = JSON.parse(box.dataset.i18n);
    box.replaceChildren(el("p", "rel-status", t.error));
    const a = el("a", "rel-status-link", t.github);
    a.href = t.githubUrl;
    a.rel = "noopener";
    box.appendChild(a);
  }

  desktopReleases()
    .then((list) => {
      if (list[0]) apply(list[0]);
      if (box) renderReleases(list);
    })
    .catch(() => box && renderError());
})();
