# Argon Browser `v0.4.0-alpha.1`

**A fast, pure-monochrome, low-RAM standalone Chromium browser for Windows 11.**

Argon strips away browser bloat and neon UI clutter, pairing a black, white, and neutral-grey **Liquid Glass** interface with native Windows 11 Mica/Acrylic surfaces, per-Space cookie isolation, a built-in Ad & Tracker Blocker, Chrome Web Store extension support, and aggressive memory management.

> **Completely Isolated:** Argon stores all data in `%APPDATA%\argon-browser` and never touches the Windows Registry or modifies Chrome, Edge, Brave, or Firefox.

---

## Download (Windows 11)

Grab the latest Windows installer (**`Argon-Setup-0.4.0-alpha.1.exe`**) from the [GitHub Releases](https://github.com/Jaimintrv21/ARGON_browser/releases) page.

---

## Complete Feature List

### Appearance, Surface Materials & Chrome
* **Pure Monochrome Design:** Black, white, and neutral grey palette with Light, Dark, and System themes plus 4 neutral shades (*Pure*, *Graphite*, *Silver*, *Warm*).
* **Working Surface Materials:** Switch between **Liquid Glass** (Windows 11 Mica + specular active-tab glass pill), **Frosted** (Windows Acrylic), and **Solid**.
* **Deep Visual Customization:** Adjustable corner radius (`0px`–`18px`), page card padding (*Edge*, *Tight*, *Default*, *Wide*), interface font (*System*, *Sans*, *Serif*, *Mono*), UI density (*Compact*, *Default*, *Comfy*), tactile spring press feedback, and Reduce Animations.
* **Flexible Tab Layouts:** Vertical sidebar, folded icon rail (`Ctrl+B`) with optional hover auto-reveal, left/right sidebar docking, resizable sidebar divider, or horizontal **Top Tabs** (`Ctrl+Shift+S`).
* **Windows 11 Native Controls & First-Run Onboarding:** Windows-style minimize/maximize/close buttons and a 5-step Onboarding Wizard covering theme, layout, search, shortcuts/gestures, and bookmark import.
* **Minimal New Tab & Custom Wall:** Instant `argon://newtab` with centered `Enter a web address` bar, live search suggestions, site shortcuts, `>` commands, and customizable walls (*Minimal*, *Gradient*, *Dot Grid*, *Solid Color*, or *Custom Image*).

### Tabs, Pins, Spaces & Media Player
* **Spaces with True Cookie Isolation:** Organize work, personal, and research into separate Spaces. Isolated Spaces run in dedicated Chromium session partitions (`persist:argon-space-<id>`) so accounts never bleed across Spaces.
* **Side-Swipe Space Switching:** Two-finger horizontal swipe across the sidebar switches Spaces.
* **Profile-Wise & Global Pinning:** Right-click any tab to **Pin to this Space (Profile)** or **Keep in Every Space (Global)**, with automatic unread count badges on pinned tiles.
* **Pin Folders, Live Folders & Tab Groups:** Group pins into collapsible folders, subscribe to RSS/Atom feeds in **Live Folders**, and organize open tabs into named, collapsible **Tab Groups**.
* **Swipeable Player Footer:** Control multiple audio/video tabs from the sidebar footer—hover over **Player** and swipe **left** for the upper/previous sound tab or **right** for the lower/next sound tab (with play/pause, `1/N` counter, and click-to-jump).
* **Micro-Interactions:** Live reading-progress wash on the active tab, numeric tab badges (`Ctrl+1`–`9`), `Ctrl+Z` / `Ctrl+Shift+T` reopen closed tab, swipe-back to close link-spawned tabs, and right-click Back for a History Picker.

### Browsing, Split View, Glance & Page Tools
* **In-Window Glance (Peek):** `Shift+Click` (or `Alt+Click`) any link to preview it in a centered floating panel directly over the page with Back/Forward/Reload, **Open as Tab**, and `Esc`/click-outside to dismiss.
* **Split View (`Alt+S` / `Ctrl+Alt+N`):** View two live Chromium panes side-by-side with per-Space persistent split ratios.
* **Command Bar (`Ctrl+K`):** Search open tabs across all Spaces, navigate URLs, get live search suggestions, trigger site shortcuts (`yt`, `gh`, `w`, `rd`, `amz`), or run `>` commands.
* **Reading Mode & Site Markdown (`Ctrl+Shift+R`):** Extracts clean article text or renders raw `.md` files cleanly.
* **Page Utilities:** **Hide Anything** permanently per site (`Ctrl+Shift+H` + Undo), **Darken Light Pages**, **Capture Page** PNG (`Ctrl+Shift+C` to `Pictures/Argon Captures`), **Per-Site Zoom** (`Ctrl++`/`-`/`0`), **Translate Page** (+ always-translate per site), **Picture-in-Picture** (`Ctrl+Shift+P`), **Find on Page** (`Ctrl+F`), and **Chromium DevTools** (`F12`).

### Privacy, Built-in Ad Blocker, Extensions & Low RAM
* **Built-in Ad & Tracker Blocker:** Pre-load network blocking across 120+ ad, tracker, telemetry, and popunder networks + URL patterns + cosmetic CSS ad hiding (including YouTube ad banners), with a live Shield counter and per-site pause.
* **Privacy Shield:** Strips `utm_*`, `fbclid`, `gclid`, `mc_cid`, `igshid`, and other click trackers before page load, enforces **Try HTTPS First**, sends Global Privacy Control (`Sec-GPC: 1`), blocks notification prompts, and supports ephemeral **Private Tabs** (`Ctrl+Shift+N`).
* **Chrome Web Store Extensions:** Browse the official Chrome Web Store inside Argon (with an automatic **Add to Argon** banner on extension pages), install by URL/ID, or load unpacked local extensions.
* **Ultra-Low RAM Engine:** Runs with `--process-per-site`, `--renderer-process-limit=6`, `256 MB` V8 heap cap, background throttling, lazy background tab allocation, **Aggressive Low-RAM Mode**, **Keep a Site Awake** whitelist, auto-archive timer, live RAM meter, and one-click **Free RAM Now**.
* **Import, Sync & Automation:** Read-only one-click bookmark import from Chrome, Edge, Brave, Arc, and Vivaldi; **Folder Sync** (`argon-sync.json` via Dropbox, OneDrive, or any folder); local-only History (`Ctrl+H`); Downloads drawer (`Ctrl+J`); and optional **Coding Agents** remote debugging (`port 9222`).

---

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Command Bar | `Ctrl + K` |
| New Tab / Private Tab | `Ctrl + T` / `Ctrl + Shift + N` |
| Close Tab (or Sleep Pin) | `Ctrl + W` |
| Reopen Closed Tab | `Ctrl + Shift + T` or `Ctrl + Z` |
| Peek at Link (Glance) | `Shift + Click` (configurable to `Alt + Click`) |
| Toggle Split View | `Alt + S` or `Ctrl + Alt + N` |
| Fold / Unfold Sidebar | `Ctrl + B` |
| Switch Side / Top Tabs | `Ctrl + Shift + S` |
| Switch Space / Tab 1–9 | `Alt + 1..9` / `Ctrl + 1..9` |
| Reading Mode / Hide Anything | `Ctrl + Shift + R` / `Ctrl + Shift + H` |
| Picture-in-Picture / Capture | `Ctrl + Shift + P` / `Ctrl + Shift + C` |
| Find on Page / Bookmark | `Ctrl + F` / `Ctrl + D` |
| History / Downloads / Settings | `Ctrl + H` / `Ctrl + J` / `Ctrl + ,` |
| Per-Site Zoom | `Ctrl + =` / `Ctrl + -` / `Ctrl + 0` |
| Web Inspector (DevTools) | `F12` or `Ctrl + Shift + I` |

---

## Run from Source & Build `.exe`

Requires **Node.js 20+ (LTS)** on Windows 11.

```powershell
# 1. Install dependencies & run Argon
npm install
npm start

# 2. Run Programmer Alpha Test suite
npm test

# 3. Build Windows .exe installer locally (outputs dist/Argon-Setup-0.4.0-alpha.1.exe)
npm run build:win
```

Or double-click **`start.bat`**, **`test-alpha.bat`**, or **`build-exe.bat`**.

---

## Programmer Alpha Test

Run the automated alpha verification suite before tagging a release:

```powershell
npm test
```

See [`ALPHA_TEST_CHECKLIST.md`](ALPHA_TEST_CHECKLIST.md) for the full programmer QA test protocol (automated checks + manual functional verification across RAM, Glance, Ad Blocker, Player swipe, Chrome Web Store install, and Glass surfaces).

---

## Automated GitHub Releases

This repository includes `.github/workflows/release.yml`. Pushing any version tag starting with `v` (for example `v0.4.0-alpha.1`) automatically:
1. Runs `npm test` (Programmer Alpha Test suite).
2. Builds **`Argon-Setup-<version>.exe`** on GitHub's `windows-latest` runner.
3. Publishes a GitHub Release with the `.exe` attached.

---

## License

MIT License. Icons: Material Symbols by Google (Apache 2.0, see `ICONS-LICENSE.txt`).
