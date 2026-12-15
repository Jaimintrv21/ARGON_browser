<div align="center">

<img src="assets/readme/banner.svg" alt="ARGON - the browser that gets out of your way" width="100%" />

<br/>

<a href="https://github.com/Jaimintrv21/ARGON_browser"><img src="https://readme-typing-svg.demolab.com?font=Cascadia+Code&weight=600&size=22&duration=3200&pause=900&color=E4E4E7&center=true&vCenter=true&width=720&lines=Pure+monochrome.+Zero+bloat.;Liquid+Glass+on+Windows+11.;Spaces+with+true+cookie+isolation.;Built-in+ad+and+tracker+blocker.;Ultra-low+RAM+Chromium." alt="Typing animation of Argon's headline features" /></a>

<br/><br/>

[![Version](https://img.shields.io/badge/version-0.4.0--alpha.1-000000?style=for-the-badge&labelColor=1a1a1a)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Platform](https://img.shields.io/badge/Windows_11-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Chromium](https://img.shields.io/badge/Chromium-powered-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](#-under-the-hood)
[![Node](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](#-run-from-source)
[![Stars](https://img.shields.io/github/stars/Jaimintrv21/ARGON_browser?style=for-the-badge&logo=github&color=000000&labelColor=1a1a1a)](https://github.com/Jaimintrv21/ARGON_browser/stargazers)

<br/>

**[⬇ Download](https://github.com/Jaimintrv21/ARGON_browser/releases)** &nbsp;&middot;&nbsp;
**[🌐 Website](https://argonbrowser.vercel.app/)** &nbsp;&middot;&nbsp;
**[⌨ Shortcuts](#-keyboard-shortcuts)** &nbsp;&middot;&nbsp;
**[🛠 Build it](#-run-from-source)** &nbsp;&middot;&nbsp;
**[🐛 Issues](https://github.com/Jaimintrv21/ARGON_browser/issues)**

<br/>

<img src="assets/readme/marquee.svg" alt="Feature ticker: Liquid Glass, Spaces, Ad Blocker, Split View, Glance Peek, Command Bar, Low-RAM Engine, Chrome Extensions" width="100%" />

<br/>

<img src="docs/screenshots/argon-v0.6.0-main.png" alt="Argon Browser: monochrome Liquid Glass UI with vertical tabs and the minimal new tab" width="92%" />

</div>

<br/>

> **Most browsers got heavier. Argon got quieter.**
> No neon. No clutter. No RAM buffet. Just black, white and neutral grey, native Windows 11 materials, and a browser that respects your memory.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Why Argon?

<table>
<tr>
<td width="33%" valign="top">

### 🖤 Pure monochrome
Black, white and neutral grey. Light, Dark and System themes. Nothing fights your content.

</td>
<td width="33%" valign="top">

### 🪟 Liquid Glass
Native Windows 11 **Mica** and **Acrylic**, with a specular active-tab glass pill.

</td>
<td width="33%" valign="top">

### 🧠 Low RAM
Process limits, a capped V8 heap, background throttling and one-click **Free RAM Now**.

</td>
</tr>
<tr>
<td valign="top">

### 🛡️ Private by default
Ad and tracker blocker, tracking-parameter stripping, HTTPS-first and Global Privacy Control.

</td>
<td valign="top">

### 🗂️ Spaces
Work, personal, research. Every Space has truly isolated cookies, so accounts never bleed together.

</td>
<td valign="top">

### 🔒 Self-contained
Data lives in `%APPDATA%\argon-browser`. No registry writes. Your other browsers are never touched.

</td>
</tr>
</table>

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Download

> **Windows 11**

1. Open the [**Releases**](https://github.com/Jaimintrv21/ARGON_browser/releases) page.
2. Download **`Argon-Setup-0.4.0-alpha.1.exe`**.
3. Run it. Done.

> [!NOTE]
> Argon is in **alpha**. Expect rough edges, and please [open an issue](https://github.com/Jaimintrv21/ARGON_browser/issues) when you find one.

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ Feature tour

<details open>
<summary><b>🎨 &nbsp;Look and feel</b></summary>
<br/>

- **Pure Monochrome design.** Light, Dark and System themes plus four neutral shades: *Pure*, *Graphite*, *Silver*, *Warm*.
- **Surface materials.** **Liquid Glass** (Mica), **Frosted** (Acrylic) or **Solid**.
- **Deep customization.** Corner radius from `0` to `18px`, page-card padding, interface font (*System / Sans / Serif / Mono*), UI density (*Compact / Default / Comfy*), spring press feedback and Reduce Animations.
- **Your layout, your rules.** Vertical sidebar, folded icon rail with hover reveal, left or right docking, a resizable divider, or classic **Top Tabs**.
- **Minimal new tab.** Instant `argon://newtab` with a centered address bar, live suggestions, site shortcuts, `>` commands and walls: *Minimal*, *Gradient*, *Dot Grid*, *Solid Color* or *Custom Image*.
- **First-run wizard.** Five quick steps covering theme, layout, search, gestures and bookmark import.

</details>

<details open>
<summary><b>🗂️ &nbsp;Tabs, Spaces and pins</b></summary>
<br/>

- **Spaces with true cookie isolation.** Each isolated Space runs in its own Chromium session partition (`persist:argon-space-<id>`).
- **Side-swipe switching.** Two-finger horizontal swipe across the sidebar changes Space.
- **Profile-wise and global pins.** Right-click a tab to *Pin to this Space* or *Keep in Every Space*, with unread badges on pinned tiles.
- **Pin Folders, Live Folders and Tab Groups.** Collapsible folders, RSS/Atom-powered **Live Folders**, and named tab groups.
- **Swipeable Player footer.** Control every audio or video tab from the sidebar: swipe left or right between sound tabs, with play/pause and a `1/N` counter.
- **Micro-interactions.** Reading-progress wash on the active tab, numbered tab badges, `Ctrl+Z` to reopen a closed tab, swipe-back to close link-spawned tabs, and a History Picker on right-click Back.

</details>

<details open>
<summary><b>⚡ &nbsp;Browse faster</b></summary>
<br/>

- **Glance (Peek).** `Shift+Click` any link to preview it in a floating panel right over the page, then **Open as Tab** or dismiss with `Esc`.
- **Split View.** Two live Chromium panes side by side, with a split ratio remembered per Space.
- **Command Bar (`Ctrl+K`).** Search open tabs across all Spaces, jump to URLs, get live suggestions, use shortcuts like `yt`, `gh`, `w`, `rd`, `amz`, or run `>` commands.
- **Reading Mode.** Clean article text, plus tidy rendering for raw `.md` files.
- **Page utilities.** **Hide Anything** per site (with Undo), **Darken Light Pages**, **Capture Page** to PNG, **Per-Site Zoom**, **Translate Page**, **Picture-in-Picture**, **Find on Page** and **DevTools**.

</details>

<details open>
<summary><b>🛡️ &nbsp;Privacy and extensions</b></summary>
<br/>

- **Built-in Ad and Tracker Blocker.** Network-level blocking across 120+ ad, tracker, telemetry and popunder networks, URL patterns, and cosmetic hiding (including YouTube ad banners), with a live **Shield counter** and per-site pause.
- **Privacy Shield.** Strips `utm_*`, `fbclid`, `gclid`, `mc_cid`, `igshid` and other click trackers before the page loads. Enforces **Try HTTPS First**, sends Global Privacy Control (`Sec-GPC: 1`), blocks notification prompts, and offers ephemeral **Private Tabs**.
- **Chrome Web Store extensions.** Browse the real store inside Argon, hit the **Add to Argon** banner, install by URL or ID, or load unpacked extensions.

</details>

<details open>
<summary><b>🔁 &nbsp;Import, sync and automation</b></summary>
<br/>

- **One-click bookmark import** (read-only) from Chrome, Edge, Brave, Arc and Vivaldi.
- **Folder Sync** via a single `argon-sync.json`. Point it at Dropbox, OneDrive or any folder.
- **Local-only History** (`Ctrl+H`) and a **Downloads drawer** (`Ctrl+J`).
- **Coding Agents.** Optional remote debugging on port `9222`.

</details>

<img src="assets/readme/divider.svg" width="100%" alt="" />

## ✦ The RAM engine

Argon launches Chromium with a memory-first configuration, then keeps going: lazy background-tab allocation, **Aggressive Low-RAM Mode**, a **Keep a Site Awake** whitelist, an auto-archive timer and a live RAM meter.

<div align="center">
<img src="assets/readme/ram.svg" alt="Animated illustration of Argon's memory limits: a 256 MB V8 heap cap and a limit of 6 renderer processes" width="86%" />
</div>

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
npm test             # run the Programmer Alpha Test suite
npm run build:win    # build dist/Argon-Setup-0.4.0-alpha.1.exe
```

> 💡 **Prefer double-clicking?** Use `start.bat` to run, `test-alpha.bat` to test, or `build-exe.bat` to build the installer.

### 🧪 Testing

Run the automated alpha suite before tagging any release with `npm test`. For the full QA protocol (RAM, Glance, the ad blocker, Player swipe, Chrome Web Store installs and Glass surfaces), see [`ALPHA_TEST_CHECKLIST.md`](ALPHA_TEST_CHECKLIST.md).

### 🚀 Automated releases

Pushing a tag that starts with `v` triggers `.github/workflows/release.yml`:

```mermaid
flowchart LR
    A["git tag v0.4.0-alpha.1<br/>git push --tags"] --> B["npm test<br/>Alpha suite"]
    B --> C["Build installer<br/>windows-latest"]
    C --> D["GitHub Release<br/>.exe attached"]
```

<img src="assets/readme/divider.svg" width="100%" alt="" />

## 🧬 Under the hood

Argon is a standalone **Chromium** browser built on Electron and packaged for Windows. It separates the browser chrome (sidebar, command bar, settings) from the pages it hosts, which is what makes per-Space session partitions and per-site controls possible.

```text
ARGON_browser/
├── .github/workflows/     # CI: test, build and release pipeline
├── assets/                # icons and static assets
├── docs/screenshots/      # screenshots used in this README
├── src/                   # browser source
├── tests/                 # Programmer Alpha Test suite
├── ALPHA_TEST_CHECKLIST.md
├── ICONS-LICENSE.txt
├── package.json
├── start.bat              # run the app
├── test-alpha.bat         # run the tests
└── build-exe.bat          # build the Windows installer
```

## 🤝 Contributing

Argon is young and there is plenty to build. Open ideas in [Issues](https://github.com/Jaimintrv21/ARGON_browser/issues):

- 📥 Dedicated download manager
- 🔎 Searchable browsing history
- ♻️ Recently-closed tab restoration
- 🔍 Custom search engines and suggestions
- 🔐 HTTPS-first navigation and private browsing improvements

1. Fork the repo and create a branch: `git checkout -b feature/your-idea`
2. Make your change and run `npm test`
3. Open a pull request

## ⭐ Star history

<a href="https://star-history.com/#Jaimintrv21/ARGON_browser&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Jaimintrv21/ARGON_browser&type=Date&theme=dark" />
    <img alt="Star history chart" src="https://api.star-history.com/svg?repos=Jaimintrv21/ARGON_browser&type=Date" width="100%" />
  </picture>
</a>

## 📜 License

Released under the **MIT License**. Bundled icons are Material Symbols by Google, licensed under Apache 2.0. See [`ICONS-LICENSE.txt`](ICONS-LICENSE.txt).

<img src="assets/readme/divider.svg" width="100%" alt="" />

<div align="center">

**Built by [@Jaimintrv21](https://github.com/Jaimintrv21)**

*If Argon saves you RAM, drop a ⭐*

</div>
