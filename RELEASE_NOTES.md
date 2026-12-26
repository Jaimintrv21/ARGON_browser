# Argon Browser `v0.9.7` — the hardening release

Twenty-two issues closed since `v0.9.6`, plus #72, #73 and #74 landing with it: security fixes, a
real memory baseline, extensions that actually install, and a repository that can now prove its
own claims. This is the first build to publish checksums.

> **Windows will warn you about this installer.** It is not code-signed yet — SmartScreen will say
> "unknown publisher". That is expected, not a sign of tampering. Verify the SHA-256 below, and read
> [`docs/windows-trust.md`](docs/windows-trust.md) for where signing stands.

## Download

| File | Size | SHA-256 |
| --- | --- | --- |
| **`Argon-Setup-0.9.7.exe`** | 212 MB | published in `SHA256SUMS.txt` |
| `SHA256SUMS.txt` | — | hashes for every asset above |

To check your download before installing it, in PowerShell:

```powershell
Get-FileHash .\Argon-Setup-0.9.7.exe -Algorithm SHA256
```

Compare the result with the line for `Argon-Setup-0.9.7.exe` in the `SHA256SUMS.txt` attached to
this release. A match means the file reached you intact. It is **not** a signature and says
nothing about who built it. (electron-builder output is not byte-identical between machines, so
only the `SHA256SUMS.txt` published *with* this release is authoritative — a hash from someone
else's local build will differ.)

---

## Security and privacy

- **Sign-in with Google, Microsoft, Apple and GitHub now gets its cookies.** Cross-site
  `Set-Cookie` was stripped on every subrequest, so a provider iframe could never establish a
  session. The exception is per *endpoint*, not per host: `accounts.google.com/o/oauth2/*` works,
  a tracking pixel on the same host is still blocked. Lookalike domains and odd ports are refused.
  New **Third-party cookies** setting with three modes, defaulting to sign-in providers only. (#73)
- **Identity headers agree with the user agent.** The Chrome-style `Sec-CH-UA` brand headers are
  derived from the user agent instead of being sent only to the Web Store, which is a known trigger
  for Google's "this browser may not be secure" page. High-entropy hints stay stripped. (#73)
- **Folder sync no longer writes secrets in the clear.** Bookmarks, spaces and settings were
  written as plain JSON into whatever cloud folder you pointed it at. Plain writes are now opt-in,
  sensitive keys never go in a plain payload, and existing plaintext files are migrated. (#58)
- **State files are written atomically.** A crash mid-write could leave a truncated settings or
  bookmarks file. Writes now go through a temp file, fsync and rename, with a backup that is only
  refreshed when the current file parses — so a corrupt file is never silently replaced by an empty
  one. Swallowed errors are now logged. (#59)
- **A security policy exists.** `SECURITY.md` tells you how to report a vulnerability privately
  instead of opening a public issue. (#61)
- **Encoded PowerShell is gone.** The Windows Hello check used to run a base64-encoded script,
  which is a classic antivirus heuristic for a new unsigned app. It is plain text now, still with
  no shell and no string concatenation. (#74)
- **Onboarding is local-only** — no remote content and no network calls during setup. (#55)
- **Build-tool advisories cleared.** (#34)

## Memory

Argon is for people who keep too many tabs open, so this got measured rather than guessed.

- **A real measurement harness.** `npm run mem:bench` reports private bytes across eight
  scenarios, with a recorded baseline in `docs/perf/`. Every memory claim below comes from it. (#48)
- **Sleeping tabs respond to actual pressure.** Idle tabs unload on a schedule, and the interval
  tightens when the system is genuinely short of memory rather than on a fixed timer. (#52)
- **Extensions load only where they are needed.** Spaces with no tabs no longer get an extension
  session at all, and loading is lazy per Space. (#50)
- **Cheaper page preload** and per-host page config caching, so opening the tenth tab costs less
  than the first. (#51)
- **Back/forward cache and per-tab plugins** measured and tuned; an "Instant back" toggle. (#49)

Measured on Windows 11: a cold start is **129 MB private / 271 MB working set across 4 processes**;
five tabs plus extensions is **251 / 659 across 9**, falling back to 135 MB after closing them.

## Extensions

- **Chrome Web Store extensions install and run reliably**, with the real `chrome.*` APIs available
  to extension pages instead of a partial shim. Popup failures offer a retry. (#41)
- **Ad blocking has one owner.** The built-in blocker was measured against a fixed 1,000-request
  corpus (`npm run bench:adblock`): 0.03 ms to load, 3.2 µs median per request, 100% of expected
  blocks caught and no false positives. The benchmark found two ad hosts missing — `2mdn.net` and
  `everesttech.net` — which are now blocked. (#50, #71)

## Interface

- **The 72px compact rail is usable.** Buttons are centred, the rail scrolls on short displays, and
  it no longer breaks at small window sizes. (#40)
- **One source of truth for the sidebar**, so mode and width behave the same in all three
  variants instead of drifting apart. (#38)
- **Round window controls** in a reserved title strip, as one component. (#39)
- **Onboarding is a full-window stage** that fades into the real UI. (#45)

## Under the hood

- **CI runs the real app on Windows** — tests, dependency audit, Electron fuses and the memory
  bench, not just unit tests in isolation. (#46)
- **main.js and chrome.js are being split up.** Both were 4.6k-line files; tab lifecycle, paths and
  custom CSS are now modules, and a ratchet test stops the combined total from growing again. (#68)
- **Three duplicate URL validators became one.** (#64)
- **The installer stopped shipping art it never loads.** 1.4 MB of brand and readme assets moved to
  `docs/`, and a test now refuses a wildcard glob over `assets/`. (#65)
- **Every test runs in `npm test`,** including the three Python renderer tests that were never
  wired in, and none of them hardcode a version any more. (#67)
- **Repeatable releases.** The release workflow uses `npm ci` instead of `npm install`, and
  publishes `SHA256SUMS.txt`. (#74)
- **A `LICENSE` file** for the MIT licence the manifest always declared, plus publisher and
  copyright metadata in the executable. (#74)

## Design work, not yet code

Two large pieces were designed and written down rather than half-built:

- **Password manager** (#72): threat model and encrypted-file format are in `docs/vault/`, with
  KDF parameters, nonce handling and per-record encryption specified. **No vault is implemented**
  — the crypto core belongs in Rust and needs an independent security review first. Bitwarden and
  KeePassXC-Browser remain the recommended option and stay bundled.
- **Usage statistics** (#69): the payload builder exists and is allow-list only, defaults to off,
  and contains no HTTP client at all, so a build with no configured host cannot phone home.
  There is no server and no data is collected.

## Known limitations

Stated plainly, because a release note that only lists wins is not worth reading:

- **The installer is unsigned.** SmartScreen will warn. Signing needs a certificate that belongs to
  a person or organisation; the options are costed out in `docs/windows-trust.md`.
- **No antivirus claim is made.** Heuristics and reputation are not ours to assert. If you hit a
  false positive, `docs/windows-trust.md` has the reporting steps.
- **Sign-in popups still do not complete.** The cookie and header fixes above help iframe and
  redirect flows, but a provider popup still loses `window.opener`, so some sites will keep
  spinning. The fix is written and hardened but switched off, because enabling it relaxes a
  security control that blocks pages from opening browser windows. See `docs/sso-matrix.md`.
- **No real provider sign-in has been tested** against this build.
- **FedCM and Storage Access** are not implemented.
- **Per-Space cookie jars mean a Google account signed in to one Space is not signed in to
  another.** That is correct isolation, but Argon does not tell you.
- **Windows only.** There is no macOS or Linux build.
- The Rust ad-block engine, the vault and the stats backend are **not** in this build.

## Verified for this release

- `npm test` — 74 of 74 test files pass
- `npm run lint:tokens` — 0 violations
- `npm run test:integration` — 14 checks against the real app on Windows 11
- `npm run mem:bench` — no regression against the 0.9.6 baseline

---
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
