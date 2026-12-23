# QRSnip — QR code & barcode scanner for your screen

**Free, open-source QR code and barcode scanner for Windows, macOS, Chrome and Firefox.**
Scan any code on your screen without a phone: press a shortcut, draw around the code, get the result.
Everything is decoded on your device — nothing is uploaded, there are no accounts and no analytics.

**[Download for Windows and Mac → lazizbekdev.github.io/QRSnip/download/](https://lazizbekdev.github.io/QRSnip/download/)** (14 languages)

| | |
|---|---|
| **Desktop app** (Windows 10/11, macOS 12+) | Scans anything on your screen: any app, any window, any monitor. Menu-bar / tray app with a global shortcut (default `Alt+Q`, `⌥Q` on Mac). |
| **Browser extension** | [Chrome Web Store](https://chromewebstore.google.com/detail/pjecadbnlcipeofmeammkpchfgeagmmg) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/qrsnip-qr-code-barcode-scanner/) — scans the current tab. |

## Features

- Scan QR codes and common barcodes from the screen, from images you drop or paste, and from your webcam
- Auto-scan highlights every code on the screen; or draw a selection around the one you want
- Link safety check: see the real domain and get warned about phishing tricks — fully offline
- Smart actions: open links, copy Wi‑Fi passwords, save contacts, add calendar events, read payment QR codes and product barcodes
- Local scan history you can clear any time
- 14 languages, including right-to-left Arabic and Persian

## Privacy

Screenshots, camera frames and decoded data never leave your device. See the [privacy policy](https://lazizbekdev.github.io/QRSnip/).

## Build from source

```bash
npm install
npm run build:extension      # browser extension → dist/staging-chrome
cd desktop && npm install && npm run dev   # desktop app (needs Rust)
```

Project layout, conventions and the roadmap are in [CLAUDE.md](CLAUDE.md), [HANDOFF.md](HANDOFF.md) and [plans.md](plans.md).

## Author

Made by [Lazizbek](https://github.com/LazizbekDev). If QRSnip is useful to you, you can [buy me a coffee](https://www.buymeacoffee.com/lazizcore).
