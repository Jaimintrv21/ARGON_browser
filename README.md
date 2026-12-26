<div align="center">

<img src="assets/readme/banner.svg" alt="ARGON - a pure monochrome Liquid Glass browser for Windows 11" width="100%" />

<br/>

[![Version](https://img.shields.io/github/v/release/Jaimintrv21/ARGON_browser?style=for-the-badge&label=release&color=000000&labelColor=1a1a1a)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Platform](https://img.shields.io/badge/Windows_11-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Electron](https://img.shields.io/badge/Electron-35-47848F?style=for-the-badge&logo=electron&logoColor=white)](#-architecture)
[![Node](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](#-run-from-source)
[![License](https://img.shields.io/badge/license-MIT-000000?style=for-the-badge&labelColor=1a1a1a)](#-license)
[![Support](https://img.shields.io/badge/Buy_Me_a_Coffee-support-000000?style=for-the-badge&logo=buymeacoffee&logoColor=white&labelColor=1a1a1a)](https://buymeacoffee.com/jaimintrv)
[![Stars](https://img.shields.io/github/stars/Jaimintrv21/ARGON_browser?style=for-the-badge&logo=github&color=000000&labelColor=1a1a1a)](https://github.com/Jaimintrv21/ARGON_browser/stargazers)

<br/>

**[⬇ Download](#-download)** &nbsp;&middot;&nbsp;
**[✨ Features](#-feature-tour)** &nbsp;&middot;&nbsp;
**[⌨ Shortcuts](#-keyboard-shortcuts)** &nbsp;&middot;&nbsp;
**[🧱 Architecture](#-architecture)** &nbsp;&middot;&nbsp;
**[🛠 Build it](#-run-from-source)** &nbsp;&middot;&nbsp;
**[🗺 Roadmap](#-status-and-roadmap)** &nbsp;&middot;&nbsp;
**[🐛 Issues](https://github.com/Jaimintrv21/ARGON_browser/issues)**

<br/>

<img src="assets/readme/marquee.svg" alt="Feature ticker: Liquid Glass, Spaces, Glance Peek, Split View, Command Bar, PDF and OCR, Passkeys, Ad and Tracker Shield, Chrome Web Store, tabs that sleep, Windows 11 native" width="100%" />

<br/><br/>

<img src="assets/readme/stats.svg" alt="Argon at a glance: 3 glass materials, 3 sidebar layouts, 4 built-in extensions, 21 test files" width="100%" />

</div>

<br/>

> **Most browsers got heavier. Argon got quieter.**
> No neon. No clutter. Just black, white and neutral grey, native Windows 11 materials, and a browser that treats your memory and your privacy as things to protect.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Why Argon?

| | |
|---|---|
| 🖤 **Pure monochrome** | Light, Dark or System, with four neutral shades: *Pure*, *Graphite*, *Silver*, *Warm*. The pages are the only colour on screen. |
| 🪟 **Liquid Glass** | Three surface materials: **Liquid Glass**, **Clean Translucent** and **Solid**. Pick the one your machine and your eyes like. |
| 🗂️ **Spaces** | Isolated Spaces run in their own Chromium session partition, so cookies and logins do not leak between work, personal and anything else. |
| 😴 **Tabs that sleep** | Background tabs can be paused and their renderer released, then wake when you return. New Tab and Settings are internal pages with no web renderer. |
| 🛡️ **Private by default** | Ad and tracker blocking, click-tracker stripping, HTTPS-first, Global Privacy Control, and opt-in for the risky stuff. |
| 🔐 **Passwords and passkeys** | Built-in Bitwarden and KeePassXC-Browser entries, plus a passkey and biometrics service. |

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ One browser, three layouts

<div align="center">
<img src="assets/readme/modes.svg" alt="Illustration of Argon's three layouts: expanded sidebar, compact icon rail and top tabs" width="100%" />
</div>

Switch at any time with <kbd>Ctrl</kbd> + <kbd>B</kbd> (fold the sidebar) or <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> (side tabs or top tabs). The drawing above is an illustration of the idea, not a screenshot.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Download

> **Windows 11**

1. Open the [**Releases**](https://github.com/Jaimintrv21/ARGON_browser/releases) page.
2. Download **`Argon-Setup-<version>.exe`** from the latest release (currently **0.9.6**).
3. Run it. Done.

> [!NOTE]
> Argon is in **active development**. Expect rough edges, and please [open an issue](https://github.com/Jaimintrv21/ARGON_browser/issues) when you find one. The installer is not code-signed yet, so Windows SmartScreen may ask you to confirm.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Feature tour

<details open>
<summary><b>🎨 &nbsp;Look and feel</b></summary>
<br/>

- **Pure Monochrome design.** Light, Dark and System themes plus four neutral shades.
- **Surface materials.** **Liquid Glass**, **Clean Translucent** or **Solid**.
- **Deep customization.** Corner radius, page-card padding, interface font (*System / Sans / Serif / Mono*), UI density (*Compact / Default / Comfy*), spring press feedback and Reduce Animations.
- **Your layout, your rules.** Vertical sidebar, compact icon rail with hover reveal, left or right docking, a resizable divider, or classic **Top Tabs**.
- **Profiles.** Photo or animated GIF avatars.
- **Minimal new tab.** Instant `argon://newtab` with a centered address bar, live suggestions, site shortcuts, `>` commands and selectable walls, plus a 3x3 dock.
- **First-run wizard.** A short setup for theme, layout, search, gestures and bookmark import.
- **Design system.** Shared tokens in [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) and a `npm run lint:tokens` check.

</details>

<details open>
<summary><b>🗂️ &nbsp;Tabs, Spaces and pins</b></summary>
<br/>

- **Spaces with true cookie isolation.** Each isolated Space runs in its own session partition (`persist:argon-space-<id>`).
- **Side-swipe switching.** Two-finger horizontal swipe across the sidebar changes Space.
- **Profile-wise and global pins.** Right-click a tab to *Pin to this Space* or *Keep in Every Space*.
- **Pin Folders, Live Folders and Tab Groups.** Collapsible folders, RSS/Atom-powered **Live Folders**, and named tab groups.
- **URL subtitle on tabs** with inline editing.
- **Swipeable Player footer.** Control every audio or video tab from the sidebar.
- **Micro-interactions.** Reading-progress wash on the active tab, numbered tab badges, `Ctrl+Z` to reopen a closed tab, swipe-back to close link-spawned tabs, and a History Picker on right-click Back.

</details>

<details open>
<summary><b>⚡ &nbsp;Browse faster</b></summary>
<br/>

- **Glance (Peek).** `Shift+Click` any link to preview it in a floating panel, then **Open as Tab** or dismiss with `Esc`.
- **Split View.** Two live panes side by side, with a split ratio remembered per Space.
- **Command Bar (`Ctrl+K`).** Search open tabs across all Spaces, jump to URLs, use shortcuts like `yt`, `gh`, `w`, `rd`, `amz`, or run `>` commands.
- **Reading Mode.** Clean article text, plus tidy rendering for raw `.md` files.
- **Page utilities.** **Hide Anything** per site (with Undo), **Darken Light Pages**, **Capture Page** to PNG, **Per-Site Zoom**, **Translate Page**, **Picture-in-Picture**, **Find on Page** and **DevTools**.

</details>

<details open>
<summary><b>📄 &nbsp;PDF tools</b></summary>
<br/>

- Built-in PDF modes with **OCR** (SanAI) and a **watermark check**, plus PDF to DOCX conversion handled by the `pdf-convert` service.

</details>

<details open>
<summary><b>🛡️ &nbsp;Privacy, passwords and extensions</b></summary>
<br/>

- **Ad and Tracker Blocker.** Network-level blocking across ad, tracker, telemetry and popunder networks, URL patterns and cosmetic hiding, with a live **Shield counter** and per-site pause. See the [roadmap](#-status-and-roadmap) for what is being strengthened on YouTube.
- **Privacy Shield.** Strips `utm_*`, `fbclid`, `gclid`, `mc_cid`, `igshid` and other click trackers. Enforces **Try HTTPS First**, sends Global Privacy Control (`Sec-GPC: 1`), blocks notification prompts, and offers ephemeral **Private Tabs**.
- **Built-in extensions.** uBlock Origin Lite, Bitwarden, KeePassXC-Browser and VeePN are offered as built-ins, with **signed built-in updates**.
- **Chrome Web Store extensions.** Browse the real store inside Argon, hit **Add to Argon**, install by URL or ID, or load unpacked extensions.
- **Passkeys and biometrics.** A WebAuthn passkey service and biometric unlock.
- **Encrypted sync.** An end-to-end encrypted sync service for your settings.

</details>

<details open>
<summary><b>🔁 &nbsp;Import, sync and automation</b></summary>
<br/>

- **One-click bookmark import** (read-only) from Chrome, Edge, Brave, Arc and Vivaldi.
- **Folder Sync** via a single `argon-sync.json`. Point it at Dropbox, OneDrive or any folder.
- **Local-only History** (`Ctrl+H`) and a **Downloads drawer** (`Ctrl+J`).
- **Device handoff**, **a local MCP server** and **Coding Agents remote debugging** are all **off by default** and opt-in from Settings. Turn them on only if you want them, and only on a machine you trust.

</details>

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Memory model

Argon does not hand-tune Chromium's process model. What it actually does is smaller and easier to verify:

<div align="center">
<img src="assets/readme/ram.svg" alt="Memory model: idle tabs are put to sleep and release their renderer, New Tab and Settings are internal pages with no web renderer, and you stay in control" width="100%" />
</div>

- **Sleeping tabs.** Background tabs are paused and their view is destroyed. A tab is skipped while it plays audio, uses Picture-in-Picture, has an active download or has a form you edited. Sites on your **Keep a Site Awake** list never sleep.
- **Free memory.** One command pauses every tab that is allowed to sleep, without closing them.
- **Lean Chromium settings.** A 64 MB disk cache, lazy image and frame loading, and BackForwardCache.
- **Live meter.** The memory figure is the working set across all Argon processes.

There are no published benchmarks yet. Measured per-tab budgets, and a harness to enforce them, are tracked in the roadmap below.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ⌨ Keyboard shortcuts

| Action | Shortcut |
|---|---|
| **Command Bar** | <kbd>Ctrl</kbd> + <kbd>K</kbd> |
| New Tab / Private Tab | <kbd>Ctrl</kbd> + <kbd>T</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> |
| Close Tab (or sleep a pin) | <kbd>Ctrl</kbd> + <kbd>W</kbd> |
| Reopen Closed Tab | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>T</kbd> or <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| **Glance** a link | <kbd>Shift</kbd> + Click *(configurable to* <kbd>Alt</kbd> + Click*)* |
| Toggle Split View | <kbd>Alt</kbd> + <kbd>S</kbd> or <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>N</kbd> |
| Fold / unfold sidebar | <kbd>Ctrl</kbd> + <kbd>B</kbd> |
| Side tabs / Top tabs | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> |
| Switch Space / Tab 1-9 | <kbd>Alt</kbd> + <kbd>1..9</kbd> / <kbd>Ctrl</kbd> + <kbd>1..9</kbd> |
| Reading Mode / Hide Anything | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>R</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>H</kbd> |
| Picture-in-Picture / Capture | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> |
| Find on Page / Bookmark | <kbd>Ctrl</kbd> + <kbd>F</kbd> / <kbd>Ctrl</kbd> + <kbd>D</kbd> |
| History / Downloads / Settings | <kbd>Ctrl</kbd> + <kbd>H</kbd> / <kbd>Ctrl</kbd> + <kbd>J</kbd> / <kbd>Ctrl</kbd> + <kbd>,</kbd> |
| Per-Site Zoom | <kbd>Ctrl</kbd> + <kbd>=</kbd> / <kbd>-</kbd> / <kbd>0</kbd> |
| DevTools | <kbd>F12</kbd> or <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>I</kbd> |

<img src="assets/readme/divider.svg" width="100%" alt="" />

## 🧱 Architecture

<div align="center">
<img src="assets/readme/architecture.svg" alt="Architecture: the Electron main process connects the browser UI window, one view per tab, and service modules" width="100%" />
</div>

Argon is a standalone browser built on **Electron 35** (Chromium). The browser chrome (sidebar, command bar, settings) is one renderer. Every tab is its own `WebContentsView`, laid out by the main process. Keeping them apart is what makes per-Space session partitions and per-site controls possible.

```text
ARGON_browser/
├── .github/workflows/     # release pipeline (Windows runner, tag-triggered)
├── assets/                # icons, fonts and the animated README art
├── docs/                  # screenshots and notes
├── scripts/               # fetch extensions, sync icons, token lint
├── src/
│   ├── main.js            # main process: state, tabs, Spaces, IPC
│   ├── chrome.html/.js/.css   # browser UI
│   ├── preload-*.js       # bridges between UI, pages and main
│   └── services/          # tracking protection, extensions, passkeys,
│                          # biometrics, e2ee-sync, handoff, mcp-server,
│                          # pdf-convert, password managers, updates
├── tests/                 # Node tests, run by tests/run.js
├── ALPHA_TEST_CHECKLIST.md
├── DESIGN_SYSTEM.md
├── RELEASE_NOTES.md
└── package.json
```

<img src="assets/readme/divider.svg" width="100%" alt="" />

## 🛠 Run from source

**Requirements:** Windows 11 and [Node.js 20+ (LTS)](https://nodejs.org).

<div align="center">
<img src="assets/readme/terminal.svg" alt="Animated terminal: git clone, npm install, npm test, npm start" width="86%" />
</div>

```bash
git clone https://github.com/Jaimintrv21/ARGON_browser.git
cd ARGON_browser

npm install          # install dependencies
npm start            # launch Argon
npm test             # run the test suite
npm run build:win    # build dist/Argon-Setup-<version>.exe
```

> 💡 **Prefer double-clicking?** Use `start.bat` to run, `test-alpha.bat` to test, or `build-exe.bat` to build the installer.

Other scripts: `npm run build:win:offline`, `npm run fetch:extensions`, `npm run lint:tokens`, `npm run sync:icons`.

### 🧪 Testing

Run `npm test` before tagging any release. For the full manual QA protocol (memory, Glance, the ad blocker, Player swipe, Chrome Web Store installs and Glass surfaces), see [`ALPHA_TEST_CHECKLIST.md`](ALPHA_TEST_CHECKLIST.md).

### 🚀 Automated releases

Pushing a tag that starts with `v` triggers `.github/workflows/release.yml`:

```mermaid
flowchart LR
    A["git tag v0.9.6<br/>git push --tags"] --> B["npm test"]
    B --> C["Build installer<br/>windows-latest"]
    C --> D["GitHub Release<br/>.exe attached"]
```

<img src="assets/readme/divider.svg" width="100%" alt="" />

## 🗺 Status and roadmap

Argon is moving fast, and the work is tracked in the open. The umbrella issue is [**#16**](https://github.com/Jaimintrv21/ARGON_browser/issues/16). Highlights:

| Area | Where it is tracked |
|---|---|
| Sidebar rework across the normal, compact and top layouts | [#38](https://github.com/Jaimintrv21/ARGON_browser/issues/38), [#40](https://github.com/Jaimintrv21/ARGON_browser/issues/40) |
| Round window controls at the top right | [#39](https://github.com/Jaimintrv21/ARGON_browser/issues/39) |
| Full Chrome Web Store extension support | [#41](https://github.com/Jaimintrv21/ARGON_browser/issues/41) |
| uBlock Origin, Bitwarden and KeePassXC built in | [#42](https://github.com/Jaimintrv21/ARGON_browser/issues/42) |
| Stricter ad blocking, including YouTube | [#43](https://github.com/Jaimintrv21/ARGON_browser/issues/43) |
| Persistent Google sign-in | [#44](https://github.com/Jaimintrv21/ARGON_browser/issues/44) |
| Full-screen onboarding | [#45](https://github.com/Jaimintrv21/ARGON_browser/issues/45) |
| Security hardening | [#17 to #37](https://github.com/Jaimintrv21/ARGON_browser/issues?q=is%3Aissue+label%3Asecurity) |
| Measured per-tab memory budgets | [#48 to #52](https://github.com/Jaimintrv21/ARGON_browser/issues?q=is%3Aissue+label%3Aperformance) |
| Windows CI and release checks | [#46](https://github.com/Jaimintrv21/ARGON_browser/issues/46), [#47](https://github.com/Jaimintrv21/ARGON_browser/issues/47) |

<img src="assets/readme/divider.svg" width="100%" alt="" />

## 🤝 Contributing

Argon is young and there is plenty to build. Pick something from the [open issues](https://github.com/Jaimintrv21/ARGON_browser/issues), or open your own.

1. Fork the repo and create a branch: `git checkout -b feature/your-idea`
2. Make your change and run `npm test`
3. Open a pull request

Found a security problem? Please report it privately as described in the [security policy](SECURITY.md) instead of posting details in a public issue.

## ☕ Support Argon

Argon is free and open source. If you find it useful, you can [buy me a coffee](https://buymeacoffee.com/jaimintrv) to support its development.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ⭐ Star history

<a href="https://star-history.com/#Jaimintrv21/ARGON_browser&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Jaimintrv21/ARGON_browser&type=Date&theme=dark" />
    <img alt="Star history chart" src="https://api.star-history.com/svg?repos=Jaimintrv21/ARGON_browser&type=Date" width="100%" />
  </picture>
</a>

## 📜 License

Released under the **MIT License**, as declared in `package.json`. Bundled icons are Material Symbols by Google, licensed under Apache 2.0. See [`ICONS-LICENSE.txt`](ICONS-LICENSE.txt).

<img src="assets/readme/divider.svg" width="100%" alt="" />

<div align="center">

**Built by [@Jaimintrv21](https://github.com/Jaimintrv21)**

*If Argon saves you RAM, drop a ⭐*

</div>
