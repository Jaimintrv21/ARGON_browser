# Argon Browser `v0.9.0` — Programmer Alpha Test Protocol

## 1. Automated Verification
Run `npm test` (or double-click `test-alpha.bat`). All 14 automated checks must pass:
- File & asset completeness
- `package.json` & NSIS `.exe` build configuration
- `node --check` syntax validation on all 5 JS modules
- Full IPC channel parity (`preload-chrome.js` ↔ `main.js`)
- Security (`contextIsolation`, `sandbox`, zero Windows Registry writes)
- Low-RAM Chromium flags & background throttling
- Ad & Tracker Blocker + cosmetic CSS
- Official brand asset integrity (`assets/brand/*`, `assets/icon.ico`, color tokens, README links)
- Chrome Web Store ID/URL parser
- Critical DOM ID integrity

## 2. Manual Alpha QA Matrix (Windows 11)

| Area | Test Case | Expected Result | Status |
| --- | --- | --- | --- |
| **Isolation** | Open Chrome → `chrome://policy` after running Argon | Zero policies added; Chrome is untouched | [ ] |
| **Onboarding** | First launch | 5-step Argon-branded wizard appears with orbital logo & *Browse with clarity.* tagline including Shortcuts step | [ ] |
| **Surface Materials** | Settings → Appearance → toggle Liquid Glass / Frosted / Solid | Native Windows Mica / Acrylic / Solid updates live without lag | [ ] |
| **New Tab & Suggestions** | Open `Ctrl+T`, type `yt lofi` and a general query | Instant dark rounded card + live suggestions dropdown | [ ] |
| **Ad & Tracker Blocker** | Visit an ad-heavy news site or YouTube | Shield badge increments; ad containers hidden; Pause Site works | [ ] |
| **Player Swipe** | Play audio in 2 tabs, hover Player, swipe Left & Right | Left selects upper/previous sound tab; Right selects lower/next | [ ] |
| **Glance (Peek)** | `Shift+Click` any link on a page | Floating panel opens inside Argon; `Open as Tab` promotes it; `Esc` closes | [ ] |
| **Profile-wise Pins** | Right-click tab → Pin to Space vs Pin in Every Space | Space pin stays in that Space; Global pin persists across Spaces | [ ] |
| **Split View** | Press `Alt+S` | Two live Chromium panes render side-by-side | [ ] |
| **Chrome Web Store** | Settings → Extensions → Open Chrome Web Store → visit an extension | `Add to Argon` banner appears; clicking installs & loads extension | [ ] |
| **RAM Budget** | Open 5 tabs, check Settings → Performance & RAM, click Free RAM Now | Background tabs dim (sleep) and total working set drops | [ ] |
| **UI & Theme Fix** | Switch `Dark` / `Light` / `System`, shades (`Pure`/`Graphite`/`Silver`/`Warm`), and `Liquid Glass` / `Translucent` / `Solid Color` (pastel + wheel) | Themes apply cleanly with zero purple; Solid Color auto-adjusts text contrast; New Tab has no logo/tag | [ ] |
| **Redesigned Sidebar** | Test `Vertical Sidebar`, `Compact Rail` (`Ctrl+B`), `Top Tabs` (`Ctrl+Shift+S`), profile status note, and `Customize` dock modal | All 5 sections render cleanly; dock toggles persist; layout/style controls work live | [ ] |
| **Vertical Settings** | Open **Privacy & Security**, **Sync & Devices**, **Developer Tools** | All subsections stack vertically top-to-down with no horizontal pill tabs | [ ] |
| **Windows `.exe`** | Run `build-exe.bat` or tag `v0.9.0` on GitHub | `Argon-Setup-0.9.0.exe` shows new orbital icon (`assets/icon.ico`) and launches cleanly | [ ] |

## 3. Fix Pass v3 (v0.9.0) Verification Matrix (Windows 11)
| Loop | Test Case | Expected Result | Status |
| --- | --- | --- | --- |
| **Loop 1** | Open Settings nav & **About** | No `Design System` item; **About** shows version/MIT without color swatches or blank gap | [ ] |
| **Loop 2** | Select **Solid Color** (cream, black, pastel blue, custom HEX) & restart | Only the sidebar and its pills/cards change; window frame/content keep theme background; text auto-switches contrast; persists after restart | [ ] |
| **Loop 3** | Select **Liquid Glass** with `Test (RGB)`, `Bright`, `Dark`, and `Desktop` backdrops | Clearly blurred, tinted, specular top/left rim, light glass child plates, readable text | [ ] |
| **Loop 4** | Drag **Translucent** Transparency & Frost sliders at `0%`, `50%`, `100%` | Smooth live updates; alpha `0` at 100% transparency with blur active; persists after restart | [ ] |
| **Loop 5** | Open Chrome Web Store; install uBO Lite, Dark Reader, Bitwarden; test popup, options, disable, update check, remove, `.crx`, unpacked & Web App | `Add to Chrome` opens permission prompt; icons appear in dock row without replacing built-in 6 items; popups open cleanly; restarts persist state | [ ] |

## 4. Fix Pass v4 (v0.9.0) Packaged Windows 11 Verification Matrix
| Loop | Test Case | Expected Result | Status |
| --- | --- | --- | --- |
| **Loop 1** | Launch clean profile on `Ambient` backdrop; test Liquid Glass, Translucent `0/50/100%`, Solid Color | Colorful mesh visibly refracts through sidebar; Solid stays opaque flat on sidebar only; `tests/glass-pixel-test.js` passes | [ ] |
| **Loop 2** | Click VeePN, Bitwarden, KeePassXC, uBO Lite dock icons in Full Sidebar (left/right) & Compact Rail (100/125/150% DPI) | Popups anchor cleanly beside/above icon, fit content without cut-off/unneeded scrollbars, close on blur/Esc/tab switch; icons align in uniform 20px dock grid | [ ] |
| **Loop 3** | Delete profile folder, launch packaged build | Progress banner installs uBO Lite, Bitwarden, KeePassXC & VeePN automatically; removing one keeps it removed after restart; KeePassXC shows setup card if host missing | [ ] |
| **Loop 4** | Open local `file:///`, remote PDF URL, drag-drop PDF, and attachment PDF | Native Chromium PDF viewer opens inline with zoom/search/print/copy; attachment PDF shows `Open` banner | [ ] |
| **Loop 5** | Switch Icon Style (`Rounded`/`Outlined`/`Sharp`), weight, Fill; open Icon Picker | All Material Symbols load offline (`font-display: block`, zero CDN); searchable picker works | [ ] |
| **Loop 6** | Install `Argon-Setup-0.9.0.exe`, check taskbar, pinned taskbar, Alt+Tab, Start menu, Desktop, tray, installer & uninstaller | Crisp Argon icon appears in every Windows surface | [ ] |
| **Loop 7** | Full regression + console check + slider 60fps | Zero errors/warnings, no purple, no Design System page or About palette | [ ] |
