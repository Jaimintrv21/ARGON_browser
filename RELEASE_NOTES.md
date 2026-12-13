# Argon Browser `v0.9.0` — Fix Pass v4 (Loops 1–7)

## What's Fixed in `v0.9.0`
* **Loop 1 — Real Liquid Glass & Translucent via Default Ambient Backdrop:**
  * Changed default **Glass Backdrop Source** to **`Ambient`** (soft multi-color mesh gradient behind sidebar and rounded page frame — blue/teal/green/soft rose-magenta, theme-aware). Added `Wallpaper`, `Custom Color`, `Image`, `Desktop (OS blur)`, `Test (RGB)`, `Bright`, and `Dark` options.
  * Tuned Liquid Glass fill (`0.07` dark / `0.12` light alpha), `blur(28px) saturate(190%)`, specular rim, inner glow, diffuse outer shadow, and light glass plates on inner pills/tab count badge.
  * Added objective pixel-compositing verification (`tests/glass-pixel-test.js`).
* **Loop 2 — Anchored Auto-Sized Popups & Unified Extensions Dock Grid:**
  * Extension popups now anchor directly to the clicked dock icon (`contentBounds` + `workArea` DIP coordinates, Full Sidebar above icon, Compact Rail beside icon, Top Tabs below icon, left/right sidebar aware), auto-size to real DOM content (up to `800×600` before showing), and close on `blur`, `Escape`, tab switch, move, resize, or hide. Validates popup file existence and session load status so no error page opens.
  * Removed cramped `#extInstalledRow`; pinned extensions share the exact same `.foot-dock` grid (`20px` DPR-matched icons, aligned cells, letter-avatar fallback, `More` overflow menu).
* **Loop 3 — Pre-Installed Extensions on First Launch:**
  * Automatically installs, enables, and pins verified IDs on clean profiles with a non-blocking progress banner (`#extInitBanner`): **uBlock Origin Lite** (`ddkjiahejlhfcafbddmgiahcphecmpfh`, GPL-3.0, bundleable), **Bitwarden** (`nngceckbapebfimnlniiiahkandclblb`, GPL-3.0, bundleable), **KeePassXC-Browser** (`oboonakemofpalcgghocfoadofidjkkk`, GPL-3.0, bundleable), and **Free VPN for Chrome - VPN Proxy VeePN** (`majdfhpaihoncoakbjgbdhglocklcgno`, proprietary — downloaded from Chrome Web Store on first run with `3s/10s/30s/60s` backoff retry).
  * `preinstalledRemoved` ensures removed extensions stay removed across restarts.
  * Password Managers now show **Installed** with `Enable/Disable/Details` buttons and a one-step KeePassXC Desktop Browser Integration setup card.
* **Loop 4 — Native Chromium PDF Viewer Tabs:**
  * Enabled `plugins: true` on `WebContentsView` + `glanceView`; `.pdf` URLs, local files, and dragged-and-dropped PDFs (`webUtils.getPathForFile`) now open inline inside full Chromium PDF Viewer tabs (zoom, search, thumbnails, rotate, print, download, copy, dark background before load).
  * `Content-Disposition: attachment` PDFs surface an **Open** banner (`#pdfDlBanner`). Optional SAN AI Font reflow remains accessible via `argon:openPdfSanAi`.
* **Loop 5 — Self-Hosted Google Material Symbols (`material-symbols`, Apache-2.0):**
  * Self-hosted variable fonts (`Rounded`, `Outlined`, `Sharp`, `font-display: block`, zero CDN) synced via `scripts/sync-material-symbols.js` with exact inline Material Symbols SVG fallbacks offline.
  * Added **Settings → Appearance** controls (`Icon style`, `Icon weight 200–600`, `Filled icons`), replaced window-control text symbols with Material Symbols, and added a searchable `#iconPickerBack` modal for workspace tags and profiles.
* **Loop 6 — App Icon (Windows Hybrid ICO + AppUserModelId + ASAR Unpack + Tray):**
  * Generated `assets/icon-1024.png`, `assets/icon.png` (`512×512`), and hybrid `assets/icon.ico` / `assets/favicon.ico` (`16/24/32/48` 32-bit BMP-DIB + `64/128/256` PNG).
  * Added `app.setAppUserModelId("com.argon.browser")`, ASAR-safe `resolveAppIconPath()`, `win.setIcon()`, `ensureSystemTray()`, `build.asarUnpack`, and `build.nsis` icon & shortcut settings.
* **Loop 7 — Copy Cleanup:**
  * Removed leftover `"Uses the Design System radius scale"` description in **Settings → Appearance** (now `"Rounded outer frame corners (0, 6, 10, 14, 20px)"`).
