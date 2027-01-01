#!/usr/bin/env bash
# Build a store-ready zip from the same runtime files.
#
#   npm run pack                 → Chrome Web Store  (dist/qrsnip-chrome-store.zip)
#   npm run pack --firefox       → Firefox Add-ons   (dist/qrsnip-firefox.zip + source zip)
#   npm run pack -- --firefox    → same (explicit argument form)
#   npm run pack:firefox / pack:all
#
# `npm run pack --firefox` reaches us as npm_config_firefox=true (npm treats it
# as a config flag rather than a script argument), so both forms are accepted.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

TARGET="chrome"
if [[ "${npm_config_firefox:-}" == "true" ]]; then TARGET="firefox"; fi
for arg in "$@"; do
  case "$arg" in
    --firefox|firefox) TARGET="firefox" ;;
    --chrome|chrome) TARGET="chrome" ;;
    --all|all) TARGET="all" ;;
    *) echo "Unknown option: $arg (use --chrome, --firefox or --all)" >&2; exit 2 ;;
  esac
done

if [[ "$TARGET" == "all" ]]; then
  npm_config_firefox="" bash "$0" --chrome
  npm_config_firefox="" bash "$0" --firefox
  exit 0
fi

# Ensure ZXing vendor bundle exists
if [[ ! -f "shared/vendor/zxing-decoder.js" || ! -f "shared/vendor/zxing_reader.wasm" ]]; then
  echo "Building ZXing decoder vendor…"
  npm run build:decoder
fi

if [[ "$TARGET" == "firefox" ]]; then
  OUT="dist/qrsnip-firefox.zip"
else
  OUT="dist/qrsnip-chrome-store.zip"
fi
TMP="dist/staging-$TARGET"
mkdir -p dist

# Assemble extension/ + shared/ into a flat folder (see scripts/build-extension.mjs).
# Only what the layout lists is copied — never store assets, docs, scripts or src.
node scripts/build-extension.mjs --target "$TARGET" --out "$TMP"

# Independent allowlist used by the validation below.
RUNTIME_FILES=(
  manifest.json background.js cropper.html cropper.js decoder.js linkcheck.js
  payload.js camera.js history.js settings.js i18n.js styles.css index.html
  welcome.html welcome.js welcome-demo.png welcome.css platform.js platform-contract.js
)
LOCALES=(en ja zh_CN ru de uz hi id th fr es ar fa vi)

# Per-browser manifest + validation + allowlist
TARGET="$TARGET" STAGING="$TMP" RUNTIME="${RUNTIME_FILES[*]}" python3 - <<'PY'
import json, os, re

target = os.environ["TARGET"]
staging = os.environ["STAGING"]
mpath = os.path.join(staging, "manifest.json")
m = json.load(open(mpath, encoding="utf-8"))

if target == "firefox":
    # Firefox MV3 runs background code as an event page, not a service worker.
    m["background"] = {"scripts": ["background.js"]}
    # Chrome-only keys
    m.pop("offline_enabled", None)
    # Firefox has no per-extension file:// toggle; activeTab covers local files.
    hosts = [h for h in m.get("host_permissions", []) if not h.startswith("file:")]
    if hosts:
        m["host_permissions"] = hosts
    else:
        m.pop("host_permissions", None)
    m["browser_specific_settings"] = {
        "gecko": {
            # Permanent add-on ID — never change it after the first AMO upload.
            "id": "qrsnip@lazizbekdev.github.io",
            # 140 = current ESR; also the first version that understands
            # data_collection_permissions.
            "strict_min_version": "140.0",
            "data_collection_permissions": {"required": ["none"]},
        }
    }
    json.dump(m, open(mpath, "w", encoding="utf-8"), ensure_ascii=False, indent=2)

assert m["manifest_version"] == 3
assert re.fullmatch(r"\d+\.\d+\.\d+", m["version"]), m["version"]
assert m.get("default_locale") == "en"
for p in ["activeTab", "storage", "contextMenus", "scripting", "tabs"]:
    assert p in m["permissions"], f"missing {p}"
assert "<all_urls>" not in m.get("host_permissions", []), "<all_urls> should stay removed"
csp = m.get("content_security_policy", {}).get("extension_pages", "")
assert "wasm-unsafe-eval" in csp, "CSP must allow wasm-unsafe-eval"

if target == "chrome":
    assert m["background"] == {"service_worker": "background.js"}
    assert "file:///*" in m.get("host_permissions", []), "file:///* required for local PDFs"
    assert "browser_specific_settings" not in m
else:
    assert m["background"] == {"scripts": ["background.js"]}, m["background"]
    gecko = m["browser_specific_settings"]["gecko"]
    assert gecko["id"] and "@" in gecko["id"]
    assert gecko["data_collection_permissions"]["required"] == ["none"]
    assert "offline_enabled" not in m
    assert not any(h.startswith("file:") for h in m.get("host_permissions", []))

assert os.path.getsize(os.path.join(staging, "vendor/zxing_reader.wasm")) > 100_000

LOCALES = ("en", "ja", "zh_CN", "ru", "de", "uz", "hi", "id", "th", "fr", "es", "ar", "fa", "vi")
ALLOWED = set(os.environ["RUNTIME"].split()) | {
    "icons/icon16.png", "icons/icon48.png", "icons/icon128.png",
    "fonts/IBMPlexSans-Regular.woff2", "fonts/IBMPlexSans-Medium.woff2",
    "fonts/IBMPlexSans-SemiBold.woff2", "fonts/IBMPlexMono-Regular.woff2",
    "vendor/zxing-decoder.js", "vendor/zxing_reader.wasm",
} | {f"_locales/{l}/messages.json" for l in LOCALES} | {f"welcome-demo/{'zh' if l == 'zh_CN' else l}.png" for l in LOCALES}
FORBIDDEN_SUBSTR = (
    "store-assets", "screenshot", "promo", "node_modules", "src/", "scripts/",
    ".md", ".svg", "icon512", "logo-source", "package.json", ".git",
)

files = []
for root, dirs, names in os.walk(staging):
    for name in names:
        if name == ".DS_Store":
            continue
        files.append(os.path.relpath(os.path.join(root, name), staging).replace("\\", "/"))

unexpected = [f for f in files if f not in ALLOWED]
missing = sorted(ALLOWED - set(files))
assert not unexpected, f"staging has extra files: {unexpected}"
assert not missing, f"staging missing files: {missing}"
for f in files:
    for bad in FORBIDDEN_SUBSTR:
        assert bad not in f.lower(), f"forbidden path in staging: {f}"

# Every local file that a page, the manifest or the code points at must ship.
def read(name):
    return open(os.path.join(staging, name), encoding="utf-8").read()

refs = set(m["icons"].values()) | set(m["action"]["default_icon"].values())
refs |= set(m["background"].get("scripts", [m["background"].get("service_worker")]))
for f in files:
    if f.endswith(".html"):
        refs |= set(re.findall(r'<(?:script|img|link)[^>]*?(?:src|href)="([^"#?:]+)"', read(f)))
    elif f.endswith(".js") and not f.startswith("vendor/"):
        refs |= set(re.findall(r'getURL\(\s*"([^"]+)"', read(f)))
    elif f.endswith(".css"):
        refs |= set(re.findall(r'url\("([^":]+)"\)', read(f)))
broken = sorted(r for r in refs if r and r not in files)
assert not broken, f"referenced but not packaged: {broken}"

for loc in LOCALES:
    msg = json.load(open(os.path.join(staging, f"_locales/{loc}/messages.json"), encoding="utf-8"))
    assert len(msg["extDescription"]["message"]) <= 132, f"{loc} description too long"
    assert len(msg["extName"]["message"]) <= 75, f"{loc} name too long"

print(f"[{target}] manifest OK — {m['name']} {m['version']}")
print("background:", m["background"])
print("permissions:", m["permissions"], "| hosts:", m.get("host_permissions"))
if target == "firefox":
    print("gecko:", m["browser_specific_settings"]["gecko"])
print("runtime files:", len(files))
PY

rm -f "$OUT"
(cd "$TMP" && zip -r -q -X "$ROOT/$OUT" . -x "*.DS_Store")

python3 - "$OUT" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    names = [n for n in z.namelist() if not n.endswith("/")]
    # Both stores need manifest.json at the zip root, not inside a folder.
    assert "manifest.json" in names, "manifest.json must be at the zip root"
    assert any(n.startswith("_locales/") for n in names)
print("zip OK —", len(names), "files")
PY

# AMO requires the original sources whenever shipped code is generated by a
# bundler (shared/vendor/zxing-decoder.js is built by esbuild from shared/vendor-src/).
if [[ "$TARGET" == "firefox" ]]; then
  SRC_OUT="dist/SOURCE-CODE-for-AMO-reviewers.zip"
  SRC_TMP="dist/source-firefox"
  rm -rf "$SRC_TMP" "$SRC_OUT"
  mkdir -p "$SRC_TMP"
  # Tracked + new files, minus anything deleted or moved in the working tree.
  git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d '' f; do
    [[ -f "$f" ]] || continue
    case "$f" in extension/store/*|docs/*|download/*|site-src/*|desktop/*|*.md) continue ;; esac
    mkdir -p "$SRC_TMP/$(dirname "$f")"
    cp "$f" "$SRC_TMP/$f"
  done
  [[ -f package-lock.json ]] && cp package-lock.json "$SRC_TMP/"
  cat > "$SRC_TMP/BUILD.md" <<EOF
# QRSnip — build instructions for Firefox Add-ons reviewers

Only \`shared/vendor/zxing-decoder.js\` and \`shared/vendor/zxing_reader.wasm\` are generated;
every other file in the add-on is hand-written and shipped as-is.

Requirements: Node.js $(node -v) (any Node 20+ works), npm, zip, python3, bash.

\`\`\`
npm ci                     # installs zxing-wasm + esbuild (exact versions from package-lock.json)
npm run pack -- --firefox  # rebuilds shared/vendor/ and writes dist/qrsnip-firefox.zip
\`\`\`

- \`shared/vendor/zxing-decoder.js\` = esbuild bundle of \`shared/vendor-src/zxing-entry.js\` (see \`scripts/build-decoder.mjs\`), not minified.
- \`shared/vendor/zxing_reader.wasm\` = copied unchanged from \`node_modules/zxing-wasm/dist/reader/zxing_reader.wasm\`
  (open-source ZXing-C++ compiled to WebAssembly, https://github.com/Sec-ant/zxing-wasm).
EOF
  (cd "$SRC_TMP" && zip -r -q -X "$ROOT/$SRC_OUT" . -x "*.DS_Store")
  echo "Created: $ROOT/$SRC_OUT (NOT the add-on — upload only when AMO asks for source code)"
fi

echo "Created: $ROOT/$OUT  ← upload THIS file as the add-on"
