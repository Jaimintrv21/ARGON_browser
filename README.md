<div align="center">

<img src="docs/readme/banner.svg" alt="ARGON - a pure monochrome Liquid Glass browser for Windows 11" width="100%" />

<br/>

[![Version](https://img.shields.io/github/v/release/Jaimintrv21/ARGON_browser?style=for-the-badge&label=release&color=000000&labelColor=1a1a1a)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Platform](https://img.shields.io/badge/Windows_11-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/Jaimintrv21/ARGON_browser/releases)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=for-the-badge&logo=electron&logoColor=white)](#-architecture)
[![Node](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](#-run-from-source)
[![License](https://img.shields.io/badge/license-MIT-000000?style=for-the-badge&labelColor=1a1a1a)](#-license)
[![Support](https://img.shields.io/badge/Buy_Me_a_Coffee-support-000000?style=for-the-badge&logo=buymeacoffee&logoColor=white&labelColor=1a1a1a)](https://buymeacoffee.com/jaimintrv)
[![Stars](https://img.shields.io/github/stars/Jaimintrv21/ARGON_browser?style=for-the-badge&logo=github&color=000000&labelColor=1a1a1a)](https://github.com/Jaimintrv21/ARGON_browser/stargazers)

<br/>

**[⬇ Download](#-download)** &nbsp;&middot;&nbsp;
**[🛡 Blocking](#-ad-blocking-that-is-part-of-the-browser)** &nbsp;&middot;&nbsp;
**[✨ Features](#-feature-tour)** &nbsp;&middot;&nbsp;
**[⚖ Compare](#-argon-next-to-a-typical-browser)** &nbsp;&middot;&nbsp;
**[⌨ Shortcuts](#-keyboard-shortcuts)** &nbsp;&middot;&nbsp;
**[🧱 Architecture](#-architecture)** &nbsp;&middot;&nbsp;
**[🛠 Build it](#-run-from-source)** &nbsp;&middot;&nbsp;
**[🗺 Roadmap](#-status-and-roadmap)** &nbsp;&middot;&nbsp;
**[🐛 Issues](https://github.com/Jaimintrv21/ARGON_browser/issues)**

<br/>

<img src="docs/readme/marquee.svg" alt="Feature ticker: Liquid Glass, Spaces, Glance Peek, Split View, Command Bar, PDF and OCR, Passkeys, native ad and tracker blocking, tabs that sleep, Windows 11 native" width="100%" />

<br/><br/>

<img src="docs/readme/stats.svg" alt="Argon at a glance: 3 glass materials, 3 sidebar layouts, 0 bundled extensions, 85 test files" width="100%" />

</div>

<br/>

> ## Your tabs can sleep. Your ads never load.
>
> Argon is a low-RAM Chromium browser for Windows 11. Ad and tracker blocking runs on
> **Brave's adblock-rust**, compiled into the browser — not an extension you have to install,
> and not something that can be switched off by a Web Store policy change.
> No neon, no toolbar clutter — black, white and neutral grey, and native Windows 11 materials.
>
> **Nothing is installed on your behalf.** Argon ships with zero bundled extensions and
> downloads nothing on first launch. What you install is what you get.
>
> **A cold start is 129 MB of private memory across 4 processes.** Five live sites is 251 MB,
> and it falls back to 135 MB when you close them. Those are measured numbers, not estimates —
> `npm run mem:bench` reproduces them and [`docs/perf/`](docs/perf/) records the runs.

<div align="center">

**[argonbrowser.vercel.app](https://argonbrowser.vercel.app)** — try the interactive demo in your browser first.

</div>

<img src="docs/readme/divider.svg" width="100%" alt="" />

## ✦ Why Argon?

| | |
|---|---|
| 🖤 **Pure monochrome** | Light, Dark or System, with four neutral shades: *Pure*, *Graphite*, *Silver*, *Warm*. The pages are the only colour on screen. |
| 🪟 **Liquid Glass** | Three surface materials: **Liquid Glass**, **Clean Translucent** and **Solid**. Pick the one your machine and your eyes like. |
| 🗂️ **Spaces** | Isolated Spaces run in their own Chromium session partition, so cookies and logins do not leak between work, personal and anything else. |
| 😴 **Tabs that sleep** | Background tabs can be paused and their renderer released, then wake when you return. New Tab and Settings are internal pages with no web renderer. |
| 🛡️ **Private by default** | Ad and tracker blocking, click-tracker stripping, HTTPS-first, Global Privacy Control, and opt-in for the risky stuff. |
| 🔐 **Passwords and passkeys** | A passkey and biometrics service, with Windows Hello. Password managers are yours to install — Argon bundles none. |

<img src="docs/readme/divider.svg" width="100%" alt="" />

## ✦ One browser, three layouts

<div align="center">
<img src="docs/readme/modes.svg" alt="Illustration of Argon's three layouts: expanded sidebar, compact icon rail and top tabs" width="100%" />
</div>

Switch at any time with <kbd>Ctrl</kbd> + <kbd>B</kbd> (fold the sidebar) or <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> (side tabs or top tabs). The drawing above is an illustration of the idea, not a screenshot.

<img src="docs/readme/divider.svg" width="100%" alt="" />

## ✦ Download

> **Windows 11**

1. Open the [**Releases**](https://github.com/Jaimintrv21/ARGON_browser/releases) page.
2. Download **`Argon-Setup-0.9.7.exe`** (214 MB) from the latest release.
3. Run it. Done.

**Check what you downloaded.** Every release ships a `SHA256SUMS.txt`:

```powershell
Get-FileHash .\Argon-Setup-0.9.7.exe -Algorithm SHA256
```

Compare it with the line for that file in `SHA256SUMS.txt`. A match means the file reached you
intact; it is not a signature and says nothing about who built it.

> [!IMPORTANT]
> **Windows will warn you.** The installer is not code-signed yet, so SmartScreen says "unknown
> publisher". That is expected. Signing needs a certificate that belongs to a person or an
> organisation — the options and where this stands are in
> [`docs/windows-trust.md`](docs/windows-trust.md). No claim is made that antivirus software will
> never flag a build; if you hit a false positive, that document has the reporting steps.

> [!NOTE]
> Argon is in **active development** — version 0.9.7, Windows 11 only. Expect rough edges, and
> please [open an issue](https://github.com/Jaimintrv21/ARGON_browser/issues) when you find one.

<img src="docs/readme/divider.svg" width="100%" alt="" />

## 🛡 Ad blocking that is part of the browser

Most browsers hand this job to an extension. Argon compiles
**[Brave's adblock-rust](https://github.com/brave/adblock-rust)** in and runs it in the main
process, through the `adblock-rs` bindings as a Node-API addon.

| | |
| --- | --- |
| **Engine** | Brave's adblock-rust, the same matcher Brave Browser ships |
| **Where it runs** | In the browser, on every request, before anything reaches the page |
| **Rules** | EasyList + EasyPrivacy, ~143,000 rules, shipped inside the installer |
| **Filter syntax** | Real Adblock Plus rules — anchors, exceptions, per-resource-type rules |
| **Extensions needed** | None |
| **Can a store policy disable it?** | No. There is no extension to disable |

**The rules ship with it.** An engine with nothing to match on blocks nothing, so the installer
carries EasyList and EasyPrivacy rather than fetching them on first launch. On a sample of 503
ad and tracker hosts drawn from the lists themselves, the shipped rules block all 503 where the
hand-written hostname list caught 2 — `npm test tests/adblock-filter-lists.test.js` prints that
comparison, and refuses to report it if the hostname baseline is empty. It also fails if the
engine blocks a plain request to `wikipedia.org`, `github.com`, `example.com` or
`cloudflare.com`. `npm run update:filters` refreshes the snapshot.

**It cannot block less than the browser did before.** The built-in hostname lists still run
first and keep the last word on everything they already catch; the engine is asked only about
requests they let through, where it adds what hostname comparison cannot do. Adopting it was
only ever allowed to add coverage.

**It cannot take the browser down with it.** The engine is a compiled addon, so on a platform
it was not built for, `require()` fails. Argon treats that as "no answer" and falls back to the
hostname lists rather than throwing on every request — a browser that blocks less beats a
browser that cannot load a page. `src/services/adblock-engine.js` is the only file that knows
the addon exists, and a test keeps it that way.

> [!NOTE]
> Building from source needs a Rust toolchain, because `adblock-rs` compiles adblock-rust from
> source on install. [rustup.rs](https://rustup.rs) on Windows also needs the Visual Studio C++
> build tools. The published `.exe` needs none of this — it is already compiled.

<img src="docs/readme/divider.svg" width="100%" alt="" />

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
- **No bundled extensions.** Argon installs nothing on your behalf and downloads nothing on first launch. Install what you want from the Chrome Web Store, by ID, or from a local `.crx`, and updates stay signed.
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

<img src="docs/readme/divider.svg" width="100%" alt="" />

## ✦ Memory model

Argon does not hand-tune Chromium's process model. What it actually does is smaller and easier to verify:

<div align="center">
<img src="docs/readme/ram.svg" alt="Memory model: idle tabs are put to sleep and release their renderer, New Tab and Settings are internal pages with no web renderer, and you stay in control" width="100%" />
</div>

- **Sleeping tabs.** Background tabs are paused and their view is destroyed. A tab is skipped while it plays audio, uses Picture-in-Picture, has an active download or has a form you edited. Sites on your **Keep a Site Awake** list never sleep.
- **Pressure, not just a timer.** The sleep interval tightens when the system is genuinely short of memory, instead of firing on a fixed schedule regardless.
- **Extensions load only where needed.** A Space with no tabs gets no extension session at all, and loading is lazy per Space.
- **Free memory.** One command pauses every tab that is allowed to sleep, without closing them.
- **Lean Chromium settings.** A 64 MB disk cache, lazy image and frame loading, and BackForwardCache.
- **Live meter.** The memory figure is the working set across all Argon processes.

### Measured, on Windows 11

`npm run mem:bench` reports private bytes across eight scenarios. The runs behind these figures are
recorded in [`docs/perf/`](docs/perf/):

| Scenario | Private | Working set | Processes |
|---|---|---|---|
| Cold start, no tabs | **129 MB** | 271 MB | 4 |
| Five tabs + extensions | **251 MB** | 659 MB | 9 |
| After closing those tabs | **135 MB** | — | — |

The ad blocker was measured too, against a fixed 1,000-request corpus (`npm run bench:adblock`):
**0.03 ms to load, 3.2 µs median per request, 100% of expected blocks caught, 0 false positives.**
That benchmark is also how two missing ad hosts (`2mdn.net`, `everesttech.net`) were found and
added.

These are numbers from one machine, not a guarantee about yours. Both commands run locally, so you
can check them.

<img src="docs/readme/divider.svg" width="100%" alt="" />

## ✦ Argon next to a typical browser

Point by point, with the caveats included rather than left out.

| | Argon | A typical Chromium browser |
|---|---|---|
| **Memory** | 129 MB private at a cold start; idle tabs sleep and give back their renderer | Renderers and heap grow until you intervene |
| **Look** | Sidebar first, monochrome, native Windows 11 materials | Toolbar clutter, vendor colour |
| **Ads and trackers** | Built in, measured: 100% of a 1,000-request corpus, 0 false positives | Needs an extension |
| **PDFs** | Viewer with reflow, dark/paper/sepia grounds, OCR and export | Basic viewer |
| **Telemetry** | **None collected.** No server exists and the stats module ships with no HTTP client at all, defaulting to off | Usually on by default |
| **Registry** | Reads your wallpaper setting; **never writes** | Often writes |
| **Open source** | MIT, every line on GitHub | Usually partly closed |
| **Code signing** | ⚠️ **Not signed yet** — SmartScreen will warn | Signed |
| **Platforms** | ⚠️ **Windows 11 only** | Windows, macOS, Linux |
| **Maturity** | ⚠️ 0.9.7, pre-1.0, expect rough edges | Years of release history |

The last three rows are the honest cost of the first seven. If you need a signed installer, a Mac
build, or something that has been in the field for a decade, Argon is not that yet.

<img src="docs/readme/divider.svg" width="100%" alt="" />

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

<img src="docs/readme/divider.svg" width="100%" alt="" />

## 🧱 Architecture

<div align="center">
<img src="docs/readme/architecture.svg" alt="Architecture: the Electron main process connects the browser UI window, one view per tab, and service modules" width="100%" />
</div>

Argon is a standalone browser built on **Electron 45** (Chromium). The browser chrome (sidebar, command bar, settings) is one renderer. Every tab is its own `WebContentsView`, laid out by the main process. Keeping them apart is what makes per-Space session partitions and per-site controls possible.

```text
ARGON_browser/
├── .github/workflows/     # release pipeline (Windows runner, tag-triggered)
├── assets/                # only what the app loads: icons and the icon font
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

<img src="docs/readme/divider.svg" width="100%" alt="" />

## 🛠 Run from source

**Requirements:** Windows 11 and [Node.js 20+ (LTS)](https://nodejs.org).

<div align="center">
<img src="docs/readme/terminal.svg" alt="Animated terminal: git clone, npm install, npm test, npm start" width="86%" />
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

Other scripts: `npm run update:filters`, `npm run lint:tokens`, `npm run sync:icons`, `npm run smoke:packaged`.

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

<img src="docs/readme/divider.svg" width="100%" alt="" />

## 🗺 Status and roadmap

Argon is moving fast, and the work is tracked in the open. The umbrella issue is [**#16**](https://github.com/Jaimintrv21/ARGON_browser/issues/16).

**Landed since 0.9.6** — 22 issues, each with tests:

| Area | Issues |
|---|---|
| Sidebar rework, compact 72px rail, round window controls | [#38](https://github.com/Jaimintrv21/ARGON_browser/issues/38), [#39](https://github.com/Jaimintrv21/ARGON_browser/issues/39), [#40](https://github.com/Jaimintrv21/ARGON_browser/issues/40) |
| Chrome Web Store extensions install and run reliably | [#41](https://github.com/Jaimintrv21/ARGON_browser/issues/41) |
| Full-screen onboarding, local-only | [#45](https://github.com/Jaimintrv21/ARGON_browser/issues/45), [#55](https://github.com/Jaimintrv21/ARGON_browser/issues/55) |
| CI that runs the real app on Windows | [#46](https://github.com/Jaimintrv21/ARGON_browser/issues/46) |
| Memory: harness, baseline, sleep policy, lazy extensions | [#48](https://github.com/Jaimintrv21/ARGON_browser/issues/48)–[#52](https://github.com/Jaimintrv21/ARGON_browser/issues/52) |
| Security: plaintext sync, atomic writes, security policy | [#58](https://github.com/Jaimintrv21/ARGON_browser/issues/58), [#59](https://github.com/Jaimintrv21/ARGON_browser/issues/59), [#61](https://github.com/Jaimintrv21/ARGON_browser/issues/61) |
| Cleanup: duplicate validators, installer assets, test inventory, module split | [#64](https://github.com/Jaimintrv21/ARGON_browser/issues/64), [#65](https://github.com/Jaimintrv21/ARGON_browser/issues/65), [#67](https://github.com/Jaimintrv21/ARGON_browser/issues/67), [#68](https://github.com/Jaimintrv21/ARGON_browser/issues/68) |

**In progress, and honest about it:**

| Area | State | Issue |
|---|---|---|
| Sign in with Google and friends | Cookies and identity headers fixed; **popups still do not complete** | [#73](https://github.com/Jaimintrv21/ARGON_browser/issues/73) |
| Code signing, SmartScreen | Malware-shaped behaviour removed, checksums published; **signing needs a certificate** | [#74](https://github.com/Jaimintrv21/ARGON_browser/issues/74) |
| Argon's own password manager | Threat model and file format written; **no vault implemented** | [#72](https://github.com/Jaimintrv21/ARGON_browser/issues/72) |
| Rust ad-block engine | Current blocker benchmarked; **no Rust engine built** | [#71](https://github.com/Jaimintrv21/ARGON_browser/issues/71) |
| Opt-in usage stats | Payload builder only, default off, **no server, no HTTP client** | [#69](https://github.com/Jaimintrv21/ARGON_browser/issues/69) |

**Not in this build:** macOS and Linux, FedCM, Storage Access, the Rust engine, the vault.

<img src="docs/readme/divider.svg" width="100%" alt="" />

## 🤝 Contributing

Argon is young and there is plenty to build. Pick something from the [open issues](https://github.com/Jaimintrv21/ARGON_browser/issues), or open your own.

1. Fork the repo and create a branch: `git checkout -b feature/your-idea`
2. Make your change and run `npm test`
3. Open a pull request

Found a security problem? Please report it privately as described in the [security policy](SECURITY.md) instead of posting details in a public issue.

## ☕ Support Argon

Argon is free and open source. If you find it useful, you can [buy me a coffee](https://buymeacoffee.com/jaimintrv) to support its development.

<img src="docs/readme/divider.svg" width="100%" alt="" />

## ⭐ Star history

<a href="https://star-history.com/#Jaimintrv21/ARGON_browser&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Jaimintrv21/ARGON_browser&type=Date&theme=dark" />
    <img alt="Star history chart" src="https://api.star-history.com/svg?repos=Jaimintrv21/ARGON_browser&type=Date" width="100%" />
  </picture>
</a>

## 📜 License

Released under the **MIT License** — see [`LICENSE`](LICENSE). Bundled icons are Material Symbols by Google, licensed under Apache 2.0; see [`ICONS-LICENSE.txt`](ICONS-LICENSE.txt).

<img src="docs/readme/divider.svg" width="100%" alt="" />

<div align="center">

**Built by [@Jaimintrv21](https://github.com/Jaimintrv21) , [@Yatharth-Patel2005](https://github.com/Yatharth-Patel2005) , [@shreya-2543](https://github.com/shreya-2543)**

*If Argon saves you RAM, drop a ⭐*

</div>
