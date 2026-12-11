# Argon Browser `v0.6.4` — Phase 2: Productivity & Customization

## What's New in `v0.6.4`
* **Issue 1 — Vertical Tabs & Advanced Sidebar Management:**
  * Unified Vertical Sidebar (`layout: "sidebar"`), Compact 56px Rail (`layout: "icons"`), and Horizontal Top Tabs (`layout: "top"`) under a single shared tab/pin/group state.
  * Added Pinned Tabs (`#topPins`), collapsible Tab Groups, unread badges, and drag-and-drop tab reordering to Top Tabs mode (`Ctrl+Shift+S`).
  * Added an active Space indicator pill in the 56px folded rail (`Ctrl+B`) and dynamic sidebar width clamping on smaller windows (`computeEffectiveSidebarWidth`).
* **Issue 2 — Custom CSS Per Website:**
  * Built-in per-domain Custom CSS Editor (`Page Tools → Custom CSS for this Site...`) with multi-rule support, live preview, balanced-brace/comment syntax validation, Enable/Disable toggles, Reset, and CSP-safe injection via `webContents.insertCSS()`.
* **Issue 3 — Keep Websites Awake (Never Sleep):**
  * Added per-tab **Keep this Tab Awake (Never Sleep)** alongside per-site **Always Keep `<host>` Awake**, clickable `.awake-badge` tab indicators, Picture-in-Picture active protection, and a dedicated exceptions manager in **Settings → Performance & RAM**.
* **Issue 4 — Automatic Tab Closing & Inactivity Rules:**
  * Configurable inactivity durations (`30m`, `1h`, `3h`, `6h`, `12h`, `24h`, or custom minutes), live eligible tab counter, one-click **Close Inactive Tabs Now**, OS sleep/wake grace window, persistent `closedStack` across restarts (`Ctrl+Shift+T`), and strict safety exclusions (Pinned, Never Sleep, Audio, PiP, Split View, Active Downloads).
* **Issue 5 — Independent Browser Profiles:**
  * Full multi-profile isolation (`userData/profiles/<id>/`) with profile-scoped Chromium partitions, separate cookies, history, bookmarks, extensions, Custom CSS, settings, simultaneous profile windows (`Ctrl+Shift+M`), and optional startup profile picker.
* **Issue 6 — Unified Address Bar & Command Bar (`Ctrl+K` / `>`):**
  * Consolidated `Ctrl+K` and New Tab `>` commands into one context-aware `COMMAND_REGISTRY` across 30+ browser actions with category badges, shortcut hints, and custom command aliases in **Settings → Shortcuts**.
