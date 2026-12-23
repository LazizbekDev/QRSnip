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

// ── Inline icons (24×24, stroke) ──────────────────────────────────────────────
const icon = (body, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
const ICON = {
  globe: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>'),
  check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  download: icon('<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 20h16"/>'),
  apple: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.37 12.6c-.03-2.45 2-3.63 2.1-3.69-1.15-1.67-2.92-1.9-3.55-1.93-1.5-.15-2.94.89-3.7.89-.77 0-1.95-.87-3.2-.85-1.65.02-3.17.96-4.02 2.43-1.72 2.98-.44 7.38 1.23 9.79.82 1.18 1.8 2.5 3.08 2.46 1.24-.05 1.7-.8 3.2-.8 1.49 0 1.91.8 3.2.77 1.33-.02 2.17-1.2 2.98-2.39.94-1.37 1.33-2.7 1.35-2.77-.03-.01-2.59-.99-2.62-3.9zM13.9 5.4c.68-.83 1.14-1.97 1.01-3.12-.98.04-2.17.65-2.87 1.47-.63.73-1.18 1.9-1.03 3.02 1.09.08 2.2-.55 2.89-1.37z"/></svg>',
  windows: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.6l7.4-1v7H3zM11.4 4.5L21 3.2v8.3h-9.6zM3 12.5h7.4v7L3 18.4zM11.4 12.5H21v8.3l-9.6-1.3z"/></svg>',
  f1: icon('<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 9h18"/>'),
  f2: icon('<path d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4M8 12h8"/>'),
  f3: icon('<path d="M3 8a2 2 0 012-2h2l1.5-2h7L17 6h2a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><circle cx="12" cy="13" r="3.5"/>'),
  f4: icon('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2 2 4-4"/>'),
  f5: icon('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  f6: icon('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  clock: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  gear: icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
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

  const alternates = LANGUAGES.map((l) => `<link rel="alternate" hreflang="${l.hreflang}" href="${pageUrl(l.code)}">`).join("\n");
  const ogAlt = LANGUAGES.filter((l) => l.code !== code).map((l) => `<meta property="og:locale:alternate" content="${l.locale}">`).join("\n");
  const langItems = LANGUAGES.map((l) => `<li><a href="${link(code, l.code)}" hreflang="${l.hreflang}" lang="${l.hreflang}"${l.code === code ? ' aria-current="true"' : ""}>${esc(l.name)}</a></li>`).join("");

  const steps = [1, 2, 3].map((n) => `<li><h3>${esc(s[`how${n}T`])}</h3><p>${esc(s[`how${n}D`])}</p></li>`).join("");
  const feats = [1, 2, 3, 4, 5, 6].map((n) => `<li><div class="ic">${ICON[`f${n}`]}</div><h3>${esc(s[`f${n}T`])}</h3><p>${esc(s[`f${n}D`])}</p></li>`).join("");
  const trust = [1, 2, 3, 4, 5].map((n) => `<li>${ICON.check}${esc(s[`trust${n}`])}</li>`).join("");
  const faq = [1, 2, 3, 4, 5, 6, 7].map((n) => `<details><summary>${esc(s[`q${n}`])}</summary><p>${esc(s[`a${n}`])}</p></details>`).join("");
  const li = (keys) => keys.map((k) => `<li>${esc(s[k])}</li>`).join("");

  return `<!doctype html>
<html lang="${lang.hreflang}" dir="${lang.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.metaTitle)}</title>
<meta name="description" content="${esc(s.metaDesc)}">
<meta name="author" content="${AUTHOR.name}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<meta name="theme-color" content="#090d12">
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
<link rel="stylesheet" href="${assets}site.css">
</head>
<body>
<a class="skip" href="#main">${esc(s.skip)}</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="${link(code, "en") === "./" ? "./" : link(code, code)}"><img src="${assets}icon-256.png" width="30" height="30" alt="">QRSnip</a>
    <div class="top-actions">
      <details class="lang">
        <summary aria-label="${esc(s.langLabel)}">${ICON.globe}<span>${esc(lang.name)}</span></summary>
        <ul>${langItems}</ul>
      </details>
    </div>
  </div>
</header>

<main id="main">
  <section class="hero" style="padding-top:72px">
    <div class="wrap">
      <div>
        <span class="eyebrow">${esc(s.eyebrow)}</span>
        <h1>${esc(s.h1)}</h1>
        <p class="lead">${esc(s.sub)}</p>
        <div class="downloads">
          <div class="dl dl-mac">
            <a class="btn btn--primary" href="${RELEASES}" data-dl="mac">${ICON.apple}<span>${esc(s.dlMac)}</span></a>
            <small data-size="mac">${esc(s.dlMacNote)}</small>
          </div>
          <div class="dl dl-win">
            <a class="btn btn--primary" href="${RELEASES}" data-dl="win">${ICON.windows}<span>${esc(s.dlWin)}</span></a>
            <small data-size="win">${esc(s.dlWinNote)}</small>
          </div>
        </div>
        <p class="soon" data-soon>${esc(s.dlSoon)}</p>
        <div class="meta-row">
          <span data-version="${esc(s.dlVersion)}" hidden></span>
          <a href="${RELEASES}">${esc(s.dlAll)}</a>
        </div>
      </div>
      <div class="stage" aria-hidden="true">
        <div class="dots"><i></i><i></i><i></i></div>
        <div class="skel"><b></b><b></b><b></b><b></b></div>
        <div class="code"><img src="${assets}qr-sample.png" alt="" width="296" height="296"></div>
        <div class="frame"></div>
        <div class="result">
          <div class="ok"><i>${ICON.check}</i><b></b></div>
          <div class="url">https://<span>example.com</span>/menu</div>
          <div class="go"></div>
        </div>
        <div class="dock"><i>${ICON.f2}</i><i>${ICON.f3}</i><i>${ICON.clock}</i><i>${ICON.gear}</i></div>
      </div>
    </div>
  </section>

  <div class="trust"><div class="wrap"><ul>${trust}</ul></div></div>

  <section id="how">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.howTitle)}</h2>
      <ol class="steps">${steps}</ol>
    </div>
  </section>

  <section id="features">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.featTitle)}</h2>
      <ul class="feat">${feats}</ul>
    </div>
  </section>

  <section id="install">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.instTitle)}</h2>
      <div class="install">
        <div><h3>${ICON.apple}${esc(s.macT)}</h3><ol>${li(["mac1", "mac2", "mac3"])}</ol></div>
        <div><h3>${ICON.windows}${esc(s.winT)}</h3><ol>${li(["win1", "win2", "win3"])}</ol></div>
      </div>
      <p class="note">${esc(s.instNote)}</p>
    </div>
  </section>

  <div class="band">
    <div class="wrap"><div>
      <div><h2>${esc(s.extTitle)}</h2><p>${esc(s.extText)}</p></div>
      <div class="links">
        <a class="btn btn--small" href="${CHROME_STORE}" rel="noopener">${esc(s.extChrome)}</a>
        <a class="btn btn--small" href="${FIREFOX_STORE}" rel="noopener">${esc(s.extFirefox)}</a>
      </div>
    </div></div>
  </div>

  <section id="faq">
    <div class="wrap">
      <h2 class="sec-title">${esc(s.faqTitle)}</h2>
      <div class="faq-list">${faq}</div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <p>© ${BUILD_DATE.slice(0, 4)} QRSnip · ${esc(s.madeBy)} <strong><a href="${AUTHOR.url}" rel="author noopener">${AUTHOR.name}</a></strong></p>
    <nav>
      <a href="${SITE}">${esc(s.privacy)}</a>
      <a href="${REPO}" rel="noopener">${esc(s.source)}</a>
      <a href="${COFFEE}" rel="noopener">${esc(s.coffee)}</a>
    </nav>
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
