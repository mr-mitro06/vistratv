# VISTRA TV

**Your World. Your Television.**

VISTRA TV is a local-first and self-hostable Live Television platform built with React, TypeScript, Vite, Tailwind CSS, Framer Motion, HLS.js, and Express.js. It delivers a monochrome macOS 26 / iOS 26 Liquid Glass interface for Windows TV kiosk setups, laptops, and mobile browsers.

## Features

- **14,000+ Live Channels**: Aggregates public broadcast metadata and streams from **iptv-org** (`freetvgarden.com`), **AirwaveTV** public FAST/Free-TV feeds (Free-TV, Roku, LG Channels, Vizio, Xumo, DistroTV, Xiaomi, Fire TV, Tablo, KlowdTV, Cineverse, FreeCastHub), plus **tv-logos** fallback PNGs and custom user M3U/JSON APIs.
- **Monochrome Liquid Glass UI**: Switchable *Obsidian Frosted Glass*, *Titanium Silver Mist*, and *Carbon OLED Theater* themes across Dual Split Hero cards, category preview thumbnails, and virtualized channel grids.
- **Full-Featured HLS Video Player**: Interactive Signal Tuning buffering overlay, In-Player Live Channel Guide drawer (`G`), Source Switcher, ABR Video Quality selector, Auto-Hide HUD controls (`H`), Picture-in-Picture, **Network Booster**, and **2 Mbps Low Internet Mode**.
- **Phone-to-Windows-TV Wi-Fi Remote**: Pair any phone on the same Wi-Fi via QR code or room code for live touch trackpad scrolling, D-Pad navigation, volume/source/mode controls, and channel casting.
- **Personalization & Safety**: Local Favourites, Recently Watched history, dead-stream filtering, SSRF URL validation on server fetches, and a responsive `404` fallback page.

## Data Notice

VISTRA TV does not host, store, or redistribute video streams. Channel metadata and public stream references are retrieved dynamically from upstream community directories (`iptv-org`, `AirwaveTV` public FAST playlists, `tv-logos`) and user-configured playlists; playback connects directly to original broadcaster CDNs.

## Prerequisites

- **Node.js 20+** (tested with Node v24)
- **Windows 10 / 11** with Microsoft Edge or Google Chrome (for kiosk launcher)

## Quick Start (Windows)

```bash
git clone https://github.com/mr-mitro06/vistratv.git
cd vistratv
```

Double-click **`start.bat`** (or run `start.bat` from terminal):
1. Installs dependencies (`npm install`) if `node_modules/` is missing.
2. Builds production client and server bundles (`dist/`) if missing.
3. Starts the Express server on `http://localhost:4173` cleanly without duplicate instances.
4. Launches Microsoft Edge (or Chrome fallback) in fullscreen kiosk mode using an isolated `.browser-profile` directory.

Run **`stop.bat`** to shut down the VISTRA TV server and its dedicated kiosk browser window without closing unrelated browser sessions.

## Cross-Platform & Self-Hosting

The server binds to `HOST` (`0.0.0.0` default) and `PORT` (`4173` default):

```bash
npm install
npm run build
npm start
```

- **Same Wi-Fi Phone Remote**: Click **TV Remote** in the top bar and scan the QR code from your phone on the same network (allow TCP port `4173` in Windows Firewall if blocked on local Wi-Fi).

## GitHub Pages Hosting (Static Mode)

The workflow at `.github/workflows/pages.yml` builds and publishes VISTRA TV automatically as a static site for GitHub Pages:

1. Open your GitHub repository **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Push to `main` (or run the **Deploy to GitHub Pages** workflow manually) and open `https://mr-mitro06.github.io/vistratv/`.

In static GitHub Pages mode, VISTRA TV loads public `iptv-org` and `AirwaveTV` catalogs directly in the browser (cached locally in IndexedDB). Same-Wi-Fi Phone TV Remote pairing requires running the local Node server (`start.bat` or `npm start`).

## Scripts

```bash
npm run dev        # Run backend (4174) + Vite dev server (4173)
npm run build      # Build frontend (dist/client) and server (dist/server)
npm run typecheck  # Type-check frontend and server TypeScript
npm test           # Run backend unit tests
```

## Keyboard & TV Remote Shortcuts

- **Arrow Keys / Enter**: Navigate cards & watch channel
- **`/`**: Open Search
- **`Space`**: Play / Pause (Player)
- **Arrow Up / Down**: Volume Up / Down (Player)
- **Arrow Left / Right**: Previous / Next Channel (Player)
- **`G`**: Toggle Live Channel Guide drawer (Player)
- **`F`**: Toggle Fullscreen (Player)
- **`H`**: Hide / Show Player UI
- **`M`**: Mute / Unmute (Player)
- **`Esc` / `Backspace`**: Close drawer / Go back / Exit player
