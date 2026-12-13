<div align="center">

<img src="assets/banner.svg" alt="Argon Browser" width="100%"/>

<br/>

**Browse with clarity.** — Ultra-low-RAM Chromium browser for Windows 11.
Neutral Blue-Gray &amp; Apple-Inspired Liquid Glass · 3-Tier Design System · 5-Section Sidebar · Passkeys · E2EE Sync · Controlled MCP Server · Cross-Device Handoff.

<br/>

[![Version](https://img.shields.io/badge/version-0.9.0-FFFFFF?style=for-the-badge&labelColor=0B0B0F)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Platform](https://img.shields.io/badge/Windows%2011-0078D4?style=for-the-badge&logo=windows11&logoColor=white&labelColor=0B0B0F)](#-download)
[![Electron](https://img.shields.io/badge/Electron%2035-47848F?style=for-the-badge&logo=electron&logoColor=white&labelColor=0B0B0F)](https://www.electronjs.org/)
[![License](https://img.shields.io/badge/license-MIT-E5E7EB?style=for-the-badge&labelColor=0B0B0F)](package.json)
[![Telemetry](https://img.shields.io/badge/telemetry-none-22c55e?style=for-the-badge&labelColor=0B0B0F)](#-privacy)

<br/>

[**⬇ Download**](https://github.com/Jaimintrv21/ARGON_browser/releases) &nbsp;·&nbsp;
[**✨ Features**](#-features) &nbsp;·&nbsp;
[**⌨ Shortcuts**](#-keyboard-shortcuts) &nbsp;·&nbsp;
[**🛠 Build**](#-build-from-source) &nbsp;·&nbsp;
[**🐞 Issues**](https://github.com/Jaimintrv21/ARGON_browser/issues)

</div>

<img src="assets/divider.svg" width="100%" alt=""/>

## 🖼 See it in action

<div align="center">

<img src="docs/screenshots/argon-v0.6.0-main.png" alt="Argon main UI: Liquid Glass sidebar, Spaces, player card and clean new tab" width="92%"/>

<sub><b>Liquid Glass sidebar</b> · Spaces · pinned tiles · minimal player card · clean new tab <i>(captured on v0.6.0; refreshed v0.9.0 captures pending Windows 11 QA)</i></sub>

<br/><br/>

<table>
<tr>
<td align="center" width="50%">
<img src="docs/screenshots/argon-v0.6.0-pdf-sanai.png" alt="Built-in PDF viewer with SAN AI Font reflow"/>
<br/><sub><b>PDF viewer + SAN AI Font</b> &nbsp;<kbd>Ctrl</kbd>+<kbd>O</kbd></sub>
</td>
<td align="center" width="50%">
<img src="docs/screenshots/argon-v0.6.0-settings-shortcuts.png" alt="Centered settings and categorized shortcuts grid"/>
<br/><sub><b>Settings &amp; shortcuts grid</b> &nbsp;<kbd>Ctrl</kbd>+<kbd>,</kbd></sub>
</td>
</tr>
</table>

</div>

<img src="assets/divider.svg" width="100%" alt=""/>

## 🎨 Brand Identity (Monochrome Default)

<div align="center">
<img src="assets/argon-horizontal-mono.svg" alt="Argon Browser horizontal lockup" width="460"/>
<br/><sub><b>ARGON · Browse with clarity.</b> &nbsp;·&nbsp; <a href="DESIGN_SYSTEM.md">Design System v2 Docs</a> &nbsp;·&nbsp; <a href="src/design-system/tokens.css"><code>tokens.css</code></a></sub>
</div>

<br/>

| Token | Name | Hex | Role |
| --- | --- | --- | --- |
| `--argon-black` | Deep Black | `#0B0B0F` | Primary dark surface & icon background |
| `--argon-gray` | Gray | `#E5E7EB` | Light-mode borders & subtle chrome lines |
| `--argon-light-gray` | Off White | `#F8FAFC` | Light-mode canvas & dark-mode primary text |

* **Typography:** `Sora` for headings, `Inter` / system sans-serif for UI and body text.
* **Usage rules:** Keep clear space around the orbital A mark at least equal to the height of its inner browser dots; use the symbol alone for app icons/favicons and lockups for docs/web; preferred backgrounds are `#FFFFFF` or `#0B0B0F`; avoid stretching, rotating, drop shadows, or altering orbital proportions.
* **Complete kit:** Full SVG/PNG lockups, icons, favicons, tokens, and guidelines live under [`assets/brand/`](assets/brand/).

<img src="assets/divider.svg" width="100%" alt=""/>

## 🧠 Why Argon?

Most browsers trade your RAM and your privacy for convenience. Argon is built the other way around.

| | Typical browser | **Argon** |
|---|---|---|
| **Memory** | Unbounded renderers and heap | Hard caps: **4 renderers · 192 MB V8 heap · 64 MB disk cache** |
| **Look** | Chrome-y toolbar clutter | Neutral system blue-gray (`#475E75` / `#8CA5BD`), 3-tier Design System tokens, Liquid Glass / Translucent / Solid Color |
| **Ads & trackers** | Needs extensions | **Multi-layer blocker built in** |
| **PDFs** | Basic viewer | Zoom, rotate, invert, print, **SAN AI Font reflow** |
| **Telemetry** | Usually on | **None. No registry edits either.** |

<div align="center">
<img src="assets/ram.svg" alt="Argon resource limits" width="720"/>
<br/><sub>The resource caps Argon sets at launch (see <code>src/main.js</code>). Bars are illustrative; the three values use different units.</sub>
</div>

<img src="assets/divider.svg" width="100%" alt=""/>

## ✨ Features

### 🎨 Appearance

- **Sidebar &amp; Surface Styles:** Choose **Liquid Glass** (`rgba(255,255,255,0.09)` + `blur(10px)`), **Translucent** (maximum frosted glass blur `48px`), or **Solid Color** (pastel swatches + color wheel) across **Vertical Sidebar**, **Compact Rail**, and **Top Tabs**.
- **New Tab walls:** `.png`, `.jpg`, `.webp` and animated `.gif` wallpapers, with automatic Dark/Light theme and search-bar tint extraction, plus a manual **Search Bar Color Wheel**.
- **Tactile micro-interactions:** minimal custom scrollbars in the UI and on web pages, spring-curve press feedback, and a strict **Reduce Animations** switch.

### 🗂 Layout, tabs & spaces

- **56 px folded rail** with debounced hover auto-reveal. Fold with <kbd>Ctrl</kbd>+<kbd>B</kbd> or switch to **Top Tabs** with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>.
- **Seven-icon dock:** `Shield · RAM · PDF · Tools · Split · Search · Settings`.
- **Minimal player card:** favicon, track title, domain/status, `Prev | Play/Pause | Next`, dot indicators, and swipe left/right across multiple sound tabs.
- **Spaces:** rename, recolor, pick an emoji, and isolate cookies per Space.
- **Power tabs:** drag-and-drop reordering, profile-wise and global pinning with unread badges, pin folders, live **RSS/Atom folders**, collapsible tab groups, duplicate, move to Space, **Sleep Tab Now**, and close others.
- **Sidebar bookmarks** that stay live as you browse.

### 📄 PDF viewer & page tools

- **PDF viewer** (<kbd>Ctrl</kbd>+<kbd>O</kbd>): zoom, rotate 90°, dark/invert mode and print.
- **SAN AI Font reflow:** clean typography in *Dark*, *Paper* or *Sepia*, with one-click **Export SAN AI PDF**.
- **Edge-to-edge fullscreen:** <kbd>F11</kbd> and HTML5 video fullscreen both hide all chrome.

<details>
<summary><b>🧰 Full page-tools list</b> (click to expand)</summary>

<br/>

| Tool | Shortcut |
|---|---|
| Reading Mode & Site Markdown | <kbd>Alt</kbd>+<kbd>R</kbd> |
| Hide Anything (permanent per site, with Undo) | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> |
| Capture Screenshot | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> |
| In-Window Glance Peek | <kbd>Shift</kbd>+click a link |
| Split View | <kbd>Alt</kbd>+<kbd>S</kbd> |
| Picture-in-Picture | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> |
| Find on Page | <kbd>Ctrl</kbd>+<kbd>F</kbd> |
| Web Inspector | <kbd>F12</kbd> |
| Darken Light Pages · Translate Page | via the Tools menu |

</details>

### 🛡 Ad & tracker blocker

- **200+ ad, tracker and telemetry networks** blocked.
- **Subdomain prefix matching** for `ads.`, `analytics.`, `metrics.`, `pixel.`, `track.` and `telemetry.`.
- **YouTube:** ad endpoints blocked, plus 16x auto-skip and mute.
- **Cosmetic CSS hiding**, a **custom blocked-domains** list, and **WebRTC IP leak protection**.
- One-click **uBlock Origin Lite** and **Clear Browsing Data**.

### ⚡ Ultra-low RAM engine

- Max **4 renderer processes**, a **192 MB** V8 heap limit and a **64 MB** disk cache.
- Lazy-loaded images and iframes, **Kill Webpage Animations**, and idle tab sleeping.
- A **live RAM meter** and one-click **Free RAM Now**.

### 🔄 Import & sync

- **Multi-profile import:** scans `Default` and `Profile 1..N` for Chrome, Edge, Brave, Arc, Vivaldi and Opera.
- **Universal HTML bookmarks** import/export, which covers Firefox, Zen and Safari.
- **Live folder sync:** real-time `fs.watch` on `argon-sync.json`, so any folder (Dropbox, OneDrive, Syncthing) becomes your sync backend.

<img src="assets/divider.svg" width="100%" alt=""/>

### 🔐 Phase 3 Security, Sync & AI (`v0.9.0`)

- **Passkeys (`WebAuthn`):** Native Chromium WebAuthn with FIDO2 HID (`0xF1D0`) & USB key permission scoping.
- **Password Managers:** Official **Bitwarden** and **KeePassXC** integration with read-only native host manifest inspection (zero unsolicited Windows Registry edits).
- **Local OS / Biometric Auth:** Windows Hello (`UserConsentVerifier`), Linux `pkexec` detection, and `scrypt` fallback passphrase gating sensitive operations.
- **Advanced Tracking Protection:** `Standard` / `Strict` / `Custom` presets, per-site overrides, cross-site 3rd-party cookie stripping, conservative fingerprinting hardening, custom domain filter lists, and Shield blocked-resource reason logs.
- **End-to-End Encrypted Sync:** `AES-256-GCM` + `HKDF-SHA256` + `Ed25519` signed envelopes sealed via `safeStorage` before touching Syncthing/cloud folders, plus conflict resolution, key rotation, and device revocation.
- **Controlled Coding Agent MCP Server:** Loopback-only (`127.0.0.1`) JSON-RPC 2.0 MCP server with SHA-256 Bearer auth, 10 read-only-default scopes, 11 tools, redacted audit logs, and an active-agent indicator banner.
- **Cross-Device Handoff:** `X25519` + `Ed25519` + `AES-256-GCM` Argon Handoff Protocol, opt-in LAN discovery, optional `kdeconnect-cli` support, and approval-queued incoming tabs.

<img src="assets/divider.svg" width="100%" alt=""/>

## ⌨ Keyboard shortcuts

| Navigation | Tabs & Spaces | Tools & PDF | Layout |
|---|---|---|---|
| <kbd>Ctrl</kbd>+<kbd>K</kbd> / <kbd>L</kbd> Command bar | <kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>N</kbd> New tab | <kbd>Ctrl</kbd>+<kbd>O</kbd> PDF viewer | <kbd>Ctrl</kbd>+<kbd>B</kbd> Fold sidebar |
| <kbd>Alt</kbd>+<kbd>←</kbd> Back | <kbd>Ctrl</kbd>+<kbd>D</kbd> Bookmark page | <kbd>Alt</kbd>+<kbd>R</kbd> Reading mode | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> Top tabs |
| <kbd>Alt</kbd>+<kbd>→</kbd> Forward | | <kbd>Alt</kbd>+<kbd>S</kbd> Split view | <kbd>F11</kbd> Fullscreen |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> Reload | | <kbd>Ctrl</kbd>+<kbd>F</kbd> Find | <kbd>F12</kbd> Inspector |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> Settings | | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> PiP | |

> The full, always-current list lives in **Settings → Shortcuts** (<kbd>Ctrl</kbd>+<kbd>,</kbd>).

<img src="assets/divider.svg" width="100%" alt=""/>

## ⬇ Download

<div align="center">

### [**Get `Argon-Setup-0.9.0.exe` →**](https://github.com/Jaimintrv21/ARGON_browser/releases)

Windows 11 · NSIS installer · no registry edits

</div>

## 🛠 Build from source

Requires [Node.js](https://nodejs.org/) 20 or newer.

```powershell
git clone https://github.com/Jaimintrv21/ARGON_browser.git
cd ARGON_browser

npm install        # install Electron + electron-builder
npm start          # run Argon locally
npm run lint:tokens # verify zero hardcoded colors & zero purple
npm test            # run token lint + all 7 test suites
npm run build:win  # build dist/Argon-Setup-0.9.0.exe
```

**Prefer double-clicking?** `start.bat` runs the app, `test-alpha.bat` runs the tests, `build-exe.bat` builds the installer, and `publish-to-github.bat` runs tests, builds the `.exe`, pushes the code and publishes the release.

**Releases are automated:** pushing a `v*` tag triggers the [GitHub Actions workflow](.github/workflows/release.yml), which installs dependencies, runs the alpha tests and builds the Windows installer.

## 🏗 Architecture

Argon is an Electron app with a split between the browser chrome and the pages it hosts.

```mermaid
flowchart LR
    subgraph Main["Main process · src/main.js"]
        M1[Window & surface materials]
        M2[Tab / Space / session manager]
        M3[Ad & tracker blocker]
        M4[RAM limits & tab sleeping]
        M5[Import · Sync · PDF]
    end
    subgraph Chrome["Chrome UI · src/chrome.*"]
        C1[Sidebar · dock · player]
        C2[Command bar · settings]
    end
    subgraph Pages["Web pages"]
        P1[Page content]
        P2[preload-page.js<br/>scrollbars · page tools]
    end
    Chrome <-- "preload-chrome.js<br/>IPC bridge" --> Main
    Main <--> Pages
    P2 --- P1
```

<details>
<summary><b>📁 Project structure</b></summary>

```text
ARGON_browser/
├── src/
│   ├── main.js              # main process: windows, tabs, blocker, RAM, sync
│   ├── chrome.html          # browser UI markup
│   ├── chrome.css           # Liquid Glass styling
│   ├── chrome.js            # UI logic: sidebar, palette, settings
│   ├── icons.js             # monochrome icon set
│   ├── preload-chrome.js    # IPC bridge for the UI
│   └── preload-page.js      # injected into web pages
├── assets/                  # logo, icon and README graphics
├── docs/screenshots/        # UI screenshots
├── tests/alpha-test.js      # automated alpha tests
├── .github/workflows/       # CI release pipeline
├── RELEASE_NOTES.md
└── ALPHA_TEST_CHECKLIST.md
```

</details>

## 🔒 Privacy

- **No telemetry.** Argon does not phone home.
- **No registry edits.** Install and uninstall leave Windows alone.
- **Per-Space cookie isolation** keeps sessions separate.
- **WebRTC IP leak protection** and a multi-layer tracker blocker are on by default.

## 🗺 Release notes

See [`RELEASE_NOTES.md`](RELEASE_NOTES.md) for what's new in `v0.9.0`, and [`ALPHA_TEST_CHECKLIST.md`](ALPHA_TEST_CHECKLIST.md) if you want to help test.

## 🤝 Contributing

Bug reports and ideas are welcome. Open an [issue](https://github.com/Jaimintrv21/ARGON_browser/issues), or fork the repo, make your change, run `npm test`, and open a pull request.

## 📜 License

Argon is released under the **MIT License**. Bundled icons are covered by [`ICONS-LICENSE.txt`](ICONS-LICENSE.txt) (Apache 2.0).

<br/>

<div align="center">
<img src="assets/divider.svg" width="100%" alt=""/>
<sub>Built by <a href="https://github.com/Jaimintrv21">@Jaimintrv21</a> · If Argon saves you RAM, drop a ⭐</sub>
</div>
