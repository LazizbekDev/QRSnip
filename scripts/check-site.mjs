#!/usr/bin/env node
/**
 * Sanity checks for the generated download pages (run after `npm run build:site`):
 * one <h1>, title/description lengths, canonical + full hreflang set, valid JSON-LD,
 * relative links and assets that exist, and a sitemap that lists every page.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LANGUAGES } from "../site-src/strings.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://lazizbekdev.github.io/QRSnip/";
const problems = [];
const bad = (page, msg) => problems.push(`${page}: ${msg}`);

const PAGES = ["", "releases"];
for (const page of PAGES) for (const { code, hreflang } of LANGUAGES) {
  const rel = (code === "en" ? "download/" : `download/${code}/`) + (page ? `${page}/` : "") + "index.html";
  const file = join(ROOT, rel);
  if (!existsSync(file)) { bad(rel, "missing"); continue; }
  const html = readFileSync(file, "utf8");

  const count = (re) => (html.match(re) || []).length;
  if (count(/<h1[ >]/g) !== 1) bad(rel, `expected one <h1>, found ${count(/<h1[ >]/g)}`);
  const title = /<title>(.*?)<\/title>/s.exec(html)?.[1] ?? "";
  const desc = /<meta name="description" content="(.*?)">/s.exec(html)?.[1] ?? "";
  if (!title || title.length > 80) bad(rel, `title length ${title.length}`);
  if (desc.length < 60 || desc.length > 180) bad(rel, `description length ${desc.length}`);
  if (!html.includes(`<html lang="${hreflang}"`)) bad(rel, "wrong <html lang>");
  if (count(/rel="canonical"/g) !== 1) bad(rel, "canonical count");
  if (count(/rel="alternate" hreflang=/g) !== LANGUAGES.length + 1) bad(rel, "hreflang count");
  if (!html.includes('hreflang="x-default"')) bad(rel, "no x-default");
  if (!html.includes("Lazizbek")) bad(rel, "author name missing");

  for (const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try { JSON.parse(m[1]); } catch (e) { bad(rel, `invalid JSON-LD (${e.message})`); }
  }
  // Relative href/src must resolve to a file or a directory page.
  for (const m of html.matchAll(/(?:href|src)="([^":#]+)"/g)) {
    const target = resolve(dirname(file), m[1]);
    const ok = existsSync(target) && (!m[1].endsWith("/") || existsSync(join(target, "index.html")));
    if (!ok) bad(rel, `broken link ${m[1]}`);
  }
}

const sitemap = readFileSync(join(ROOT, "sitemap.xml"), "utf8");
for (const page of PAGES) for (const { code } of LANGUAGES) {
  const url = SITE + (code === "en" ? "download/" : `download/${code}/`) + (page ? `${page}/` : "");
  if (!sitemap.includes(`<loc>${url}</loc>`)) bad("sitemap.xml", `missing ${url}`);
}
if (!readFileSync(join(ROOT, "robots.txt"), "utf8").includes(`${SITE}sitemap.xml`)) bad("robots.txt", "no sitemap line");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Site OK — ${LANGUAGES.length * PAGES.length} pages checked`);
