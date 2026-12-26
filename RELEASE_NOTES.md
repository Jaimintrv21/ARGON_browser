# 0.9.6 — feedback build, Windows verification pending

- F1. Saved extensions load concurrently. Popup failures offer a retry.
- F2. Choose or create a profile before setting preferences.
- F3. Align the sidebar wallpaper to the active display and sample the tint.
- F4. Fix Translucent at 100% transparency and 10px blur with readability protection.
- F5. Center compact rail buttons and allow scrolling on short displays.
- F6. Use a narrower sidebar for icons or monograms. Retain the full width preference.
- F7. Check for signed built-in updates on startup and daily, with an opt-out.
- F8. Keep Settings, uBlock and Bitwarden pinned.
- F9. Separate PDF modes and check sparse image pages for repeated watermarks before OCR.

# Argon Browser `v0.9.4` — Glass Defaults, Rounded Side Panel, 3x3 Dock & Tab URL Bar

## What's Changed in `v0.9.4`
1. **Customization & Glass Defaults:**
   * Removed the **Glass Backdrop Source** selector; glass modes always use the PC wallpaper (`ambientBackdrop: "pc-wallpaper"`).
   * Removed **Background Blur** and **Edge Refraction** controls from **Settings** and **Customize Dock**, fixing Liquid Glass blur at `0px` and refraction at `100%` (with automatic fallback to no refraction when unsupported or dark).
   * Set **Clean Translucent** defaults to `100%` transparency and `10px` frost/blur radius (`25` on the `0–100` frost scale, mapping to `0–40px`), keeping the readability guard enabled.
   * Added one-time settings migration (`v094GlassDefaultsMigrated`), updated defaults, onboarding, and **Reset to Default**, and kept the three modes (**Liquid Glass**, **Clean Translucent**, **Solid Color**).
2. **Side Panel Outer Corners:**
   * Added `border-radius: 24px` outer corners to `.chrome` on both left and right sidebar positions with transparent outer corners so no square background shows behind them.
3. **Side Panel Dock (`3x3` Grid):**
   * Set `.foot-dock` to a fixed `3x3` grid (`repeat(3, 1fr)`, up to `9` buttons including pinned extensions, with the `9th` slot becoming `"More"` when overflowing), while keeping the collapsed icon rail as a single column (`1fr`).
4. **Active Tab URL Subtitle & Inline Editor:**
   * Rendered the active tab's URL under its title truncated with an ellipsis (`text-overflow: ellipsis`), updating across navigations including in-page navigations, with double-click editing (`Enter` navigates, `Escape` or `blur` cancels).
5. **Favicon, `.exe` Icon & Split View Fixes:**
   * Cleared stale favicons on cross-origin navigation and ensured a fallback globe renders whenever a site favicon is absent or fails to load.
   * Verified `build.win.icon`, `256x256` entry in `assets/icon.ico`, `BrowserWindow` icon, and NSIS installer/shortcut config.
   * Updated `toggleSplit()` so triggering Split View when an internal tab (`argon://newtab` / `argon://settings`) is active activates/creates a web tab before opening the split peer.

---

# Argon Browser `v0.9.3` — Bug Fixes & Onyx Glass Tokens

## What's Fixed in `v0.9.3`
* **Bug 1 (`src/main.js`):** Moved `systemWallpaper`, `preinstallStatus` (from `currentPreinstallStatus`), and `lastPdfDownload` out of `buildPersistPayload()` and into `publicState()`.
* **Bug 2 (`src/design-system/tokens.css`, `src/chrome.css`, `src/chrome.html`, `src/chrome.js`):**
  * Bound `--glass-*` tokens with exact supplied **Onyx** values for Dark + Liquid Glass (`blur: 26px`, `sat: 140%`, `tint: #0a0c14`, `opacity: 0.55`, `radius: 24px`, `highlight: 0.24`, `border: 0.14`, `shadow: 0.36`, `text: #ffffff`, `sheen: 0.55`).
  * Left **Clear** (Light + Liquid Glass) and **Frosted** (Clean Translucent) bound to existing v0.9.2 tokens (preset values not supplied — listed as open).
  * Converted blur sliders to real pixels (`0–40px`), clamped Edge Refraction to `0–100%` and hid it where `backdrop-filter: url(#liquid-glass)` is unsupported, added `-webkit-backdrop-filter` and `@supports` / `prefers-reduced-transparency` / `prefers-contrast: more` fallbacks, synced `data-sidebar-style`, and standardized the three sidebar mode labels to `Liquid Glass`, `Clean Translucent`, and `Solid Color`.
* **Bug 5 (`src/chrome.js`, `src/main.js`):** Deduplicated `dockItems` and installed extensions by `id`/`storeId`, labeled VeePN `"VeePN"` instead of `"VPN"`, and unlocked the **Customize Dock** checkbox so users can hide it while keeping it reachable from **Settings → Layout → Customize Dock & Sidebar Style**.
* **Bug 6 (`src/main.js`, `src/chrome.js`):** Replaced `Number(S.cardPadding) ?? 8` (and `cornerRadius` in `applySettings()`) with `Number.isFinite(...)` clamping so `NaN` falls back cleanly to `8` / `14`, and applied `setBorderRadius()` on native `WebContentsView`s (`0` in fullscreen).
* **Bug 7 (`src/chrome.js`, `src/chrome.css`):** Throttled sidebar resizing with `requestAnimationFrame`, set `data-resizing="true"` to disable width transitions during drag, and detached native `WebContentsView`s via `setOverlayOpen(true)` on drag start and restored them via `setOverlayOpen(false)` on `mouseup` and `window` `blur`.
* **Bug 8 (`src/main.js`, `src/chrome.js`, `src/chrome.html`):** Cleared stale favicons on cross-origin `did-navigate`, guaranteed the active unpinned tab stays included in `spaceTabs`, and simplified the `TABS` header (removed `#tabCountBadge` and `#tabsAddBtn`; `#newTabRow` remains below the list).
* **Bug 9 (`src/main.js`, `src/services/tracking-protection.js`, `src/chrome.js`):** Removed `jnn-pa.googleapis.com` from `AD_TRACKER_HOSTS`, added `isSameVendorEcosystem()` (keeping cookies for Google/YouTube sibling domains while explicitly excluding ad/tracker hosts like `doubleclick.net`, `googlesyndication.com`, `adservice.google.com`, `imasdk.googleapis.com`, and `ads.*` prefixes), and renamed the Shield modal pause action to one-click **Allow this site**.

---

# Argon Browser `v0.9.2` — Seamless Frame, 0% Blur Liquid Glass / 30% Translucent & Photo/GIF Profiles

## What's Fixed in `v0.9.2`
1. **Seamless Browser Frame & Sidebar Borders (`src/chrome.css`, `src/design-system/tokens.css`, `src/main.js`):**
   * Wrapped `.app-root` in a unified rounded outer browser frame (`border-radius: 14px`, `1px solid var(--frame-border)`, `overflow: hidden`; drops cleanly when maximized or fullscreen via `isMaximized` state).
   * Removed the awkward standalone `10px` black gap strip above `.shell` (`topBarH = 0` in sidebar mode) so the sidebar and page frame sit flush at the exact same top & bottom baseline while preserving dragging across `.win-bar`, empty sidebar gaps, `.tabs-head`, `.ext-dock-label`, and Compact Rail grip.
   * Softened harsh bright white sub-card borders inside `.chrome` (`--sidebar-card-border` subtle hairline, reduced `::before` specular opacity to `0.42`) so the sidebar reads as one cohesive part of the browser.
   * Upgraded `.foot-dock` to a compact `4`-column uniform grid (`min-height: 40px`, `20px` icons) so built-in + installed extensions stay compact without crowding `TABS`.
   * Fixed horizontal clipping inside **Settings → Customization → Glass Backdrop Source** (wrapping `.ds-seg` + concise labels `PC Wall`, `OS Blur`, `Ambient`, `New Tab`, `Color`, `Image`, `Test RGB`, `Bright`, `Dark`) and eliminated overlapping hover tooltips on full-width tab rows.
2. **Real Liquid Glass (`0%` Blur) & Translucent (`30%` Blur) Over Your PC Wallpaper (`src/main.js`, `src/chrome.html`, `src/chrome.css`, `src/chrome.js`):**
   * Replaced giant CSS `background-image: url("data:...")` and opaque `#0C0E11` fallback fill with a real `<img id="ambientWallImg">` inside transparent `#ambientBackdrop`, backed by `nativeImage.resize({ width: 1920 }).toJPEG(88)` for fast, reliable Windows `TranscodedWallpaper` decoding (with automatic `onerror` fallback to live OS Acrylic).
   * Removed `<feGaussianBlur stdDeviation="0.4"/>` from `#liquid-glass` and defaulted **`lgBlur: 0%` (`0px`)** and **`lgLensStrength: 0%`** (experimental toggle avoids Windows Acrylic GPU blackouts), delivering crisp crystal-clear **Liquid Glass**.
   * Set **Translucent** defaults to **`translucentFrost: 30%` (`12px` gentle frost blur, 0–40px range)** and **`translucentTransparency: 65%` (`alpha 0.35`)**.
   * Added vivid non-purple preview colors on **Settings → Sidebar Style** cards so `Liquid Glass`, `Translucent`, and `Solid Color` clearly contrast.
3. **Profile Photo / Animated GIF Avatars & Inline Profiles Switcher (`src/main.js`, `src/preload-chrome.js`, `src/chrome.html`, `src/chrome.js`):**
   * Added `argon:pickProfileAvatar` (`PNG`, `JPG`, `JPEG`, `WebP`, animated `GIF`, `SVG`, max 5 MB) with live circular preview & `Remove` button in **Create / Edit Profile** (`#profileBack`).
   * Replaced the `"Ready to browse"` status-note row inside Section 2 with **`#profileListRow`**: shows a clean **`+ Create profile`** button for new users (single default profile), or **all profiles** as clickable avatar + name pills (click to switch, right-click to edit photo/GIF, open in new window, or delete, plus `+` button).
