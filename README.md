# Argon Browser `v0.6.0`

**Ultra-low-RAM, pure-monochrome standalone Chromium browser for Windows 11 with Apple-style Liquid Glass, multi-layer Ad & Tracker Blocker, built-in PDF Viewer with SAN AI Font converter, dynamic fullscreen, and real Import/Sync.**

> **Repository:** [github.com/Jaimintrv21/ARGON_browser](https://github.com/Jaimintrv21/ARGON_browser) · **Releases:** [Download `Argon-Setup-0.6.0.exe`](https://github.com/Jaimintrv21/ARGON_browser/releases) · **Zero Registry Edits & Zero Telemetry**

---

## Current UI (`v0.6.0`)

### Liquid Glass Sidebar, Minimal Player & Clean New Tab
![Argon Browser v0.6.0 Main UI](docs/screenshots/argon-v0.6.0-main.png)

### Built-in PDF Viewer with SAN AI Font Converter (`Ctrl+O`)
![Argon Browser v0.6.0 PDF Viewer SAN AI Font](docs/screenshots/argon-v0.6.0-pdf-sanai.png)

### Dynamic Centered Settings & Categorized Shortcuts Grid (`Ctrl+,`)
![Argon Browser v0.6.0 Settings & Shortcuts](docs/screenshots/argon-v0.6.0-settings-shortcuts.png)

---

## Download (Windows 11)

Grab the latest Windows installer (**`Argon-Setup-0.6.0.exe`**) from [GitHub Releases](https://github.com/Jaimintrv21/ARGON_browser/releases).

---

## Highlights & Features

### Appearance & Surface Materials
* **Apple-Style Liquid Glass & Clean Translucent:** 4 distinct surface materials (*Liquid Glass*, *Translucent*, *Frosted*, *Solid*) powered by Windows 11 Acrylic/Mica with pure monochrome black, white, and grey styling.
* **GIF & Image New Tab Walls + Auto-Theme:** Supports `.png`, `.jpg`, `.webp`, and animated `.gif` wallpapers, automatic Dark/Light theme and readable search-bar tint extraction, and a manual **Search Bar Color Wheel**.
* **Working Micro-Interactions:** Custom minimal scrollbars in both Argon UI and webpages (`webContents.insertCSS`), crisp tactile spring press feedback, and strict **Reduce Animations**.

### Layout, Tabs, Spaces & Player
* **Clean 56px Folded Rail & Debounced Hover Auto-Reveal:** Fold with `Ctrl+B` or switch to horizontal **Top Tabs** (`Ctrl+Shift+S`).
* **Minimal 7-Icon Bottom Utility Bar:** `Shield · RAM · PDF · Tools · Split · Search · Settings` — uncluttered and legible over any wallpaper.
* **Professional Minimal Player Card:** Displays tab favicon, track title, domain/status subtitle, `Prev | Play/Pause | Next`, dot indicators, and swipe left/right switching across multiple sound tabs.
* **Power Tabs & Spaces:** Drag-and-drop tab reordering, right-click Space editing (Rename, Color Wheel, Emoji, Isolated Cookies), Profile-wise & Global Pinning with unread badges, Pin Folders, Live RSS/Atom Folders, Collapsible Tab Groups, Duplicate Tab, Move Tab to Space, Sleep Tab Now, and live **Sidebar Bookmarks**.

### Built-in PDF Viewer, Page Tools & Fullscreen
* **PDF Viewer + SAN AI Font Converter (`Ctrl+O`):** Native PDF viewing with Zoom, Rotate 90°, Dark/Invert mode, Print, plus **SAN AI Font** clean typography reflow (Dark / Paper / Sepia) and one-click **Export SAN AI PDF**.
* **Dynamic Edge-to-Edge Fullscreen:** Both `F11` and HTML5 video fullscreen automatically hide all chrome and expand edge-to-edge.
* **Fixed Page Tools:** **Reading Mode & Site Markdown** (`Alt+R`), **Hide Anything** permanently per site (`Ctrl+Shift+H` + Undo), **Darken Light Pages**, **Capture Screenshot** (`Ctrl+Shift+C`), **In-Window Glance Peek** (`Shift+Click`), **Split View** (`Alt+S`), **Translate Page**, **Picture-in-Picture** (`Ctrl+Shift+P`), **Find on Page** (`Ctrl+F`), and **Web Inspector** (`F12`).

### Multi-Layer Ad Blocker, Low RAM & Real Import/Sync
* **Multi-Layer Ad & Tracker Blocker:** 200+ ad/tracker networks, subdomain prefix blocking (`ads.`, `analytics.`, `telemetry.`, `pixel.`, `track.`), YouTube ad-endpoint blocking + 16x auto-skip/mute, cosmetic CSS hiding, Custom Blocked Domains, WebRTC IP leak protection, one-click **uBlock Origin Lite**, and **Clear Browsing Data**.
* **Ultra-Low RAM Engine:** Max 4 renderer processes, `192 MB` V8 heap limit, `64 MB` disk cache, lazy-loaded webpage images & iframes, **Kill Webpage Animations**, idle tab sleeping, live RAM meter, and one-click **Free RAM Now**.
* **Real Multi-Profile Import & Live Folder Sync:** Scans `Default` and `Profile 1..N` across Chrome, Edge, Brave, Arc, Vivaldi, and Opera; universal HTML Bookmarks Import/Export; and real-time `fs.watch` Folder Sync (`argon-sync.json`).

---

## Run, Build `.exe`, or Push to GitHub

```powershell
# Run locally
npm install
npm start

# Run automated alpha tests
npm test

# Build Windows .exe installer locally (dist/Argon-Setup-0.6.0.exe)
npm run build:win
```

Or double-click **`publish-to-github.bat`** to run tests, build **`dist\Argon-Setup-0.6.0.exe`**, push all code + updated `README.md` + new screenshots to GitHub, and publish the `v0.6.0` `.exe` Release.
