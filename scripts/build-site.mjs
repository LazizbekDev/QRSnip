#!/usr/bin/env node
/**
 * Generates the download pages (one per language) into /download, plus sitemap.xml,
 * robots.txt and .nojekyll at the repo root. GitHub Pages serves the root of `main`.
 *
 *   npm run build:site
 *
 * Sources: site-src/strings.mjs (text, 14 languages), site-src/site.css, site-src/site.js.
 * Hand-made assets in download/assets (icons, og-image.png, qr-sample.png) are left alone;
 * og-image.png is rendered from site-src/og-image.svg (see the note inside that file).
 *
 * URLs: English lives at /download/, every other language at /download/<code>/.
 * The privacy policy at the site root (index.html) is the URL registered with the Chrome
 * Web Store, so it stays where it is.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LANGUAGES, STRINGS } from "../site-src/strings.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://lazizbekdev.github.io/QRSnip/";
const REPO = "https://github.com/LazizbekDev/QRSnip";
const RELEASES = `${REPO}/releases`;
const AUTHOR = { name: "Lazizbek", alternateName: ["Laziz", "LazizbekDev"], url: "https://github.com/LazizbekDev" };
const CHROME_STORE = "https://chromewebstore.google.com/detail/pjecadbnlcipeofmeammkpchfgeagmmg";
const FIREFOX_STORE = "https://addons.mozilla.org/firefox/addon/qrsnip-qr-code-barcode-scanner/";
const COFFEE = "https://www.buymeacoffee.com/lazizcore";
const BUILD_DATE = new Date().toISOString().slice(0, 10);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pagePath = (code) => (code === "en" ? "download/" : `download/${code}/`);
const pageUrl = (code) => SITE + pagePath(code);
/** Relative link from one language page to another (works on Pages and when opened from disk). */
const link = (from, to) => {
  const up = from === "en" ? "" : "../";
  return to === "en" ? up || "./" : `${up}${to}/`;
};

// ── Inline icons (24×24) ──────────────────────────────────────────────────────
const icon = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  globe: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>'),
  check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  chevron: icon('<path d="M6 9l6 6 6-6"/>'),
  arrow: icon('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  github: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 00-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02A9.56 9.56 0 0112 6.8c.85 0 1.7.11 2.5.34 1.9-1.29 2.74-1.02 2.74-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0012 2z"/></svg>',
  apple: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.37 12.6c-.03-2.45 2-3.63 2.1-3.69-1.15-1.67-2.92-1.9-3.55-1.93-1.5-.15-2.94.89-3.7.89-.77 0-1.95-.87-3.2-.85-1.65.02-3.17.96-4.02 2.43-1.72 2.98-.44 7.38 1.23 9.79.82 1.18 1.8 2.5 3.08 2.46 1.24-.05 1.7-.8 3.2-.8 1.49 0 1.91.8 3.2.77 1.33-.02 2.17-1.2 2.98-2.39.94-1.37 1.33-2.7 1.35-2.77-.03-.01-2.59-.99-2.62-3.9zM13.9 5.4c.68-.83 1.14-1.97 1.01-3.12-.98.04-2.17.65-2.87 1.47-.63.73-1.18 1.9-1.03 3.02 1.09.08 2.2-.55 2.89-1.37z"/></svg>',
  windows: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.6l7.4-1v7H3zM11.4 4.5L21 3.2v8.3h-9.6zM3 12.5h7.4v7L3 18.4zM11.4 12.5H21v8.3l-9.6-1.3z"/></svg>',
};

function jsonLd(lang, s) {
  const url = pageUrl(lang.code);
  const app = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "QRSnip",
    alternateName: ["QRSnip Desktop", "QRSnip QR Code Scanner"],
    description: s.metaDesc,
    url,
    image: `${SITE}download/assets/og-image.png`,
    screenshot: `${SITE}download/assets/og-image.png`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Windows 10, Windows 11, macOS 12 or later",
    softwareVersion: "0.1.0",
    downloadUrl: RELEASES,
    installUrl: RELEASES,
    license: "https://opensource.org/license/isc-license-txt",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock" },
    inLanguage: LANGUAGES.map((l) => l.hreflang),
    featureList: [1, 2, 3, 4, 5, 6].map((n) => `${s[`f${n}T`]} — ${s[`f${n}D`]}`),
    author: { "@type": "Person", ...AUTHOR },
    creator: { "@type": "Person", ...AUTHOR },
    publisher: { "@type": "Person", ...AUTHOR },
    sameAs: [REPO, CHROME_STORE, FIREFOX_STORE],
  };
  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: lang.hreflang,
    mainEntity: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
      "@type": "Question",
      name: s[`q${n}`],
      acceptedAnswer: { "@type": "Answer", text: s[`a${n}`] },
    })),
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "QRSnip", item: SITE },
      { "@type": "ListItem", position: 2, name: s.h1, item: url },
    ],
  };
  return [app, faq, crumbs].map((d) => `<script type="application/ld+json">${JSON.stringify(d)}</script>`).join("\n");
}

function renderPage(lang) {
  const s = STRINGS[lang.code];
  const code = lang.code;
  const assets = code === "en" ? "assets/" : "../assets/";
  const url = pageUrl(code);
  const og = `${SITE}download/assets/og-image.png`;
  const home = link(code, code);

  const alternates = LANGUAGES.map((l) => `<link rel="alternate" hreflang="${l.hreflang}" href="${pageUrl(l.code)}">`).join("\n");
  const ogAlt = LANGUAGES.filter((l) => l.code !== code).map((l) => `<meta property="og:locale:alternate" content="${l.locale}">`).join("\n");
  const langItems = LANGUAGES.map((l) => `<li><a href="${link(code, l.code)}" hreflang="${l.hreflang}" lang="${l.hreflang}"${l.code === code ? ' aria-current="true"' : ""}>${esc(l.name)}</a></li>`).join("");
  const footLangs = LANGUAGES.map((l) => `<li><a href="${link(code, l.code)}" hreflang="${l.hreflang}" lang="${l.hreflang}">${esc(l.name)}</a></li>`).join("");

  const nav = [["features", "navFeatures"], ["how", "navHow"], ["install", "navInstall"], ["faq", "navFaq"]];
  const navLinks = nav.map(([id, key]) => `<a href="#${id}">${esc(s[key])}</a>`).join("");
  const trust = [1, 2, 3, 4, 5].map((n) => `<li>${esc(s[`trust${n}`])}</li>`).join("");
  const steps = [1, 2, 3].map((n) => `<li><h3>${esc(s[`how${n}T`])}</h3><p>${esc(s[`how${n}D`])}</p></li>`).join("");
  const faq = [1, 2, 3, 4, 5, 6, 7].map((n) => `<details><summary>${esc(s[`q${n}`])}</summary><p>${esc(s[`a${n}`])}</p></details>`).join("");
  const li = (keys) => keys.map((k) => `<li>${esc(s[k])}</li>`).join("");
  const item = (n) => `<div class="point"><h3>${esc(s[`f${n}T`])}</h3><p>${esc(s[`f${n}D`])}</p></div>`;
  const alsoFor = (os) => esc(s.alsoFor.replace("{os}", os));

  /** Download block: the visitor's own system gets the main button, the other becomes a quiet link. */
  const downloads = (id) => `
        <div class="dl"${id ? ` id="${id}"` : ""}>
          <p class="rec">${ICON.check}<span>${esc(s.recommended)}</span></p>
          <div class="dl-row">
            <div class="dl-item dl-mac">
              <a class="btn btn--lg" href="${RELEASES}" data-dl="mac">${ICON.apple}<span>${esc(s.dlMac)}</span></a>
              <small data-size="mac">${esc(s.dlMacNote)}</small>
            </div>
            <div class="dl-item dl-win">
              <a class="btn btn--lg" href="${RELEASES}" data-dl="win">${ICON.windows}<span>${esc(s.dlWin)}</span></a>
              <small data-size="win">${esc(s.dlWinNote)}</small>
            </div>
          </div>
          <p class="alt alt-win"><a href="${RELEASES}" data-dl="win">${alsoFor("Windows")}${ICON.arrow}</a></p>
          <p class="alt alt-mac"><a href="${RELEASES}" data-dl="mac">${alsoFor("macOS")}${ICON.arrow}</a></p>
          <div class="dl-foot">
            <p class="soon" data-soon>${esc(s.dlSoon)}</p>
            <p class="meta"><span data-version="${esc(s.dlVersion)}" hidden></span><a href="${RELEASES}">${esc(s.dlAll)}</a></p>
          </div>
        </div>`;

  const showcase = (n, flip, shot, alt, w, h, points) => `
      <div class="showcase${flip ? " showcase--flip" : ""}">
        <div class="showcase-text">
          <span class="num">0${n}</span>
          ${points.map(item).join("")}
        </div>
        <figure class="showcase-shot"><img src="${assets}screens/${shot}" width="${w}" height="${h}" alt="${esc(alt)}" loading="lazy" decoding="async"></figure>
      </div>`;

  return `<!doctype html>
<html lang="${lang.hreflang}" dir="${lang.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.metaTitle)}</title>
<meta name="description" content="${esc(s.metaDesc)}">
<meta name="author" content="${AUTHOR.name}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<meta name="theme-color" content="#fbfaf8">
<link rel="canonical" href="${url}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${pageUrl("en")}">
<link rel="icon" type="image/png" sizes="32x32" href="${assets}favicon-32.png">
<link rel="apple-touch-icon" href="${assets}apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="QRSnip">
<meta property="og:title" content="${esc(s.metaTitle)}">
<meta property="og:description" content="${esc(s.metaDesc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(s.h1)}">
<meta property="og:locale" content="${lang.locale}">
${ogAlt}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(s.metaTitle)}">
<meta name="twitter:description" content="${esc(s.metaDesc)}">
<meta name="twitter:image" content="${og}">
${jsonLd(lang, s)}
<link rel="preload" as="image" href="${assets}screens/scan.jpg" fetchpriority="high">
<link rel="stylesheet" href="${assets}site.css">
</head>
<body>
<a class="skip" href="#main">${esc(s.skip)}</a>

<header class="top">
  <div class="wrap bar">
    <a class="brand" href="${home}"><img src="${assets}icon-256.png" width="28" height="28" alt=""><span>QRSnip</span></a>
    <nav class="nav" aria-label="QRSnip">${navLinks}</nav>
    <div class="bar-end">
      <details class="lang">
        <summary aria-label="${esc(s.langLabel)}">${ICON.globe}<span>${esc(lang.name)}</span>${ICON.chevron}</summary>
        <ul>${langItems}</ul>
      </details>
      <a class="icon-link" href="${REPO}" rel="noopener" aria-label="GitHub">${ICON.github}</a>
      <a class="btn btn--sm" href="#download" data-dl-auto>${esc(s.navDownload)}</a>
      <details class="menu">
        <summary aria-label="${esc(s.menu)}">${ICON.menu}</summary>
        <nav aria-label="QRSnip">${navLinks}</nav>
      </details>
    </div>
  </div>
</header>

<main id="main">
  <section class="hero">
    <div class="wrap">
      <p class="eyebrow">${esc(s.eyebrow)}</p>
      <h1>${esc(s.h1)}</h1>
      <p class="lead">${esc(s.sub)}</p>
      ${downloads("download")}
    </div>
    <div class="wrap">
      <figure class="hero-shot">
        <img src="${assets}screens/scan.jpg" width="2400" height="1500" alt="${esc(s.shotAlt1)}" fetchpriority="high" decoding="async">
      </figure>
    </div>
  </section>

  <div class="facts"><div class="wrap"><ul>${trust}</ul></div></div>

  <section id="features">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.featTitle)}</h2>
      ${showcase(1, false, "detail.jpg", s.shotAlt1, 1760, 700, [1, 2])}
      ${showcase(2, true, "result.jpg", s.shotAlt2, 1440, 960, [4, 5])}
      ${showcase(3, false, "settings.jpg", s.shotAlt3, 1040, 1180, [6, 3])}
    </div>
  </section>

  <section id="how">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.howTitle)}</h2>
      <ol class="steps">${steps}</ol>
    </div>
  </section>

  <section id="install">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.instTitle)}</h2>
      <div class="install">
        <div class="os os-card-mac"><h3>${ICON.apple}${esc(s.macT)}<span class="tag">${esc(s.recommended)}</span></h3><ol>${li(["mac1", "mac2", "mac3"])}</ol></div>
        <div class="os os-card-win"><h3>${ICON.windows}${esc(s.winT)}<span class="tag">${esc(s.recommended)}</span></h3><ol>${li(["win1", "win2", "win3"])}</ol></div>
      </div>
      <p class="note">${esc(s.instNote)}</p>
    </div>
  </section>

  <section id="faq">
    <div class="wrap faq">
      <h2 class="sec-title">${esc(s.faqTitle)}</h2>
      <div class="faq-list">${faq}</div>
    </div>
  </section>

  <section class="cta-sec">
    <div class="wrap">
      <div class="cta">
        <h2>${esc(s.ctaTitle)}</h2>
        <p>${esc(s.ctaSub)}</p>
        ${downloads("")}
      </div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <div class="ext">
      <div><strong>${esc(s.extTitle)}</strong><span>${esc(s.extText)}</span></div>
      <p><a href="${CHROME_STORE}" rel="noopener">${esc(s.extChrome)}</a><a href="${FIREFOX_STORE}" rel="noopener">${esc(s.extFirefox)}</a></p>
    </div>
    <div class="cols">
      <div class="col-brand">
        <a class="brand" href="${home}"><img src="${assets}icon-256.png" width="26" height="26" alt=""><span>QRSnip</span></a>
        <p>© ${BUILD_DATE.slice(0, 4)} QRSnip · ${esc(s.madeBy)} <a href="${AUTHOR.url}" rel="author noopener"><strong>${AUTHOR.name}</strong></a></p>
      </div>
      <nav class="col" aria-label="${esc(s.navFeatures)}">
        ${navLinks}
      </nav>
      <nav class="col" aria-label="${esc(s.source)}">
        <a href="${RELEASES}">${esc(s.dlAll)}</a>
        <a href="${REPO}" rel="noopener">${esc(s.source)}</a>
        <a href="${SITE}">${esc(s.privacy)}</a>
        <a href="${COFFEE}" rel="noopener">${esc(s.coffee)}</a>
      </nav>
      <div class="col col-lang">
        <span class="col-title">${esc(s.langLabel)}</span>
        <ul>${footLangs}</ul>
      </div>
    </div>
  </div>
</footer>
<script src="${assets}site.js" defer></script>
</body>
</html>
`;
}

// ── Validate: every language has every key ────────────────────────────────────
const keys = Object.keys(STRINGS.en);
const problems = LANGUAGES.flatMap((l) => keys.filter((k) => !STRINGS[l.code]?.[k]).map((k) => `${l.code}.${k}`));
if (problems.length) {
  console.error(`Missing strings: ${problems.join(", ")}`);
  process.exit(1);
}

// ── Write ─────────────────────────────────────────────────────────────────────
for (const lang of LANGUAGES) {
  const dir = join(ROOT, pagePath(lang.code));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), renderPage(lang));
}
mkdirSync(join(ROOT, "download/assets"), { recursive: true });
copyFileSync(join(ROOT, "site-src/site.css"), join(ROOT, "download/assets/site.css"));
copyFileSync(join(ROOT, "site-src/site.js"), join(ROOT, "download/assets/site.js"));

const urls = LANGUAGES.map((l) => {
  const alts = [...LANGUAGES.map((a) => `<xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${pageUrl(a.code)}"/>`), `<xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl("en")}"/>`].join("\n    ");
  return `  <url>\n    <loc>${pageUrl(l.code)}</loc>\n    <lastmod>${BUILD_DATE}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${l.code === "en" ? "1.0" : "0.8"}</priority>\n    ${alts}\n  </url>`;
});
urls.push(`  <url>\n    <loc>${SITE}</loc>\n    <lastmod>${BUILD_DATE}</lastmod>\n    <changefreq>yearly</changefreq>\n    <priority>0.3</priority>\n  </url>`);
writeFileSync(join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`);
writeFileSync(join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
writeFileSync(join(ROOT, ".nojekyll"), "");

console.log(`Built ${LANGUAGES.length} pages, sitemap.xml, robots.txt`);
