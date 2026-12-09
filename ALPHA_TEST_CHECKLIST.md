# Argon Browser `v0.4.0-alpha.1` — Programmer Alpha Test Protocol

## 1. Automated Verification
Run `npm test` (or double-click `test-alpha.bat`). All 14 automated checks must pass:
- File & asset completeness
- `package.json` & NSIS `.exe` build configuration
- `node --check` syntax validation on all 5 JS modules
- Full IPC channel parity (`preload-chrome.js` ↔ `main.js`)
- Security (`contextIsolation`, `sandbox`, zero Windows Registry writes)
- Low-RAM Chromium flags & background throttling
- Ad & Tracker Blocker + cosmetic CSS
- Monochrome CSS enforcement
- Chrome Web Store ID/URL parser
- Critical DOM ID integrity

## 2. Manual Alpha QA Matrix (Windows 11)

| Area | Test Case | Expected Result | Status |
| --- | --- | --- | --- |
| **Isolation** | Open Chrome → `chrome://policy` after running Argon | Zero policies added; Chrome is untouched | [ ] |
| **Onboarding** | First launch | 5-step monochrome wizard appears including Shortcuts step | [ ] |
| **Surface Materials** | Settings → Appearance → toggle Liquid Glass / Frosted / Solid | Native Windows Mica / Acrylic / Solid updates live without lag | [ ] |
| **New Tab & Suggestions** | Open `Ctrl+T`, type `yt lofi` and a general query | Instant dark rounded card + live suggestions dropdown | [ ] |
| **Ad & Tracker Blocker** | Visit an ad-heavy news site or YouTube | Shield badge increments; ad containers hidden; Pause Site works | [ ] |
| **Player Swipe** | Play audio in 2 tabs, hover Player, swipe Left & Right | Left selects upper/previous sound tab; Right selects lower/next | [ ] |
| **Glance (Peek)** | `Shift+Click` any link on a page | Floating panel opens inside Argon; `Open as Tab` promotes it; `Esc` closes | [ ] |
| **Profile-wise Pins** | Right-click tab → Pin to Space vs Pin in Every Space | Space pin stays in that Space; Global pin persists across Spaces | [ ] |
| **Split View** | Press `Alt+S` | Two live Chromium panes render side-by-side | [ ] |
| **Chrome Web Store** | Settings → Extensions → Open Chrome Web Store → visit an extension | `Add to Argon` banner appears; clicking installs & loads extension | [ ] |
| **RAM Budget** | Open 5 tabs, check Settings → Performance & RAM, click Free RAM Now | Background tabs dim (sleep) and total working set drops | [ ] |
| **Windows `.exe`** | Run `build-exe.bat` or tag `v0.4.0-alpha.1` on GitHub | `Argon-Setup-0.4.0-alpha.1.exe` installs and launches cleanly | [ ] |
