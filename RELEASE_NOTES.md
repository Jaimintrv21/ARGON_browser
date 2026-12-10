# Argon Browser `v0.6.0`

## What's New
* **Built-in PDF Viewer + SAN AI Font Converter (`Ctrl+O`):** Open local or web PDFs natively with Zoom, Rotate 90°, Dark/Invert mode, Print, and a **SAN AI Font** typography reflow mode (Dark, Paper, Sepia) with one-click **Export SAN AI PDF**.
* **Redesigned Minimal Bottom Bar & Professional Player Card:** Replaced the clunky multi-row grid with a sleek monochrome 7-icon dock (`Shield · RAM · PDF · Tools · Split · Search · Settings`) and a clean hardware-inspired **Player** card with favicon art, domain subtitle, swipe left/right sound-tab switching, and dot indicators.
* **Dynamic Edge-to-Edge Fullscreen:** Both `F11` and HTML5 video fullscreen (`enter-html-full-screen`) dynamically hide all chrome and expand the page edge-to-edge.
* **Upgraded Multi-Layer Ad & Tracker Blocker:** 200+ ad/tracker/telemetry domains, subdomain prefix matching (`ads.`, `track.`, `analytics.`, `metrics.`, `pixel.`, `telemetry.`), YouTube video-ad endpoint blocking & 16x auto-skip, custom domain blocklist, WebRTC IP leak protection, and Clear Browsing Data.
* **Real Multi-Profile Import & Live Folder Sync:** Scans all Chromium profiles (`Default`, `Profile 1..N`) for Chrome, Edge, Brave, Arc, Vivaldi, and Opera; adds universal HTML Bookmarks Import/Export (for Firefox/Zen/Safari); and uses `fs.watch` live file watching for real-time Folder Sync.
* **Redesigned Categorized Shortcuts Page:** Clean 2-column keycap grid organized into Navigation, Tabs & Spaces, Page Tools & PDF, and Layout & Developer.
* **Power Tabs & Spaces:** Drag-and-drop tab reordering, right-click Space editing (Rename / Color / Emoji / Cookie Isolation), Duplicate Tab, Move Tab to Space, Sleep Tab Now, and Close Other Tabs.
* **GitHub Links in About:** Direct links to the repository, Releases, and Issues.

## Bug Fixes
* **Fixed Duplicate CSS & Extra Code:** Rewrote `chrome.css` cleanly from scratch with zero duplicated rules.
* **Fixed Reading Mode, Site Markdown & Hide Anything:** Now tracks `lastWebTabId` so page tools work reliably even when launched from Settings, plus proper Markdown formatting and an interactive Hide Anything banner.
* **Fixed Custom Minimal Scrollbar, Tactile Spring Press & Reduce Animations:** Page scrollbars now inject via `webContents.insertCSS` on `dom-ready`; tactile press uses a true spring curve (`cubic-bezier(0.34, 1.56, 0.64, 1)`); Reduce Animations disables all transitions cleanly.
* **Fixed Folded Sidebar & Hover Auto-Reveal:** Clean 56px rail with debounced `120ms / 260ms` hover auto-reveal (zero stutter).
* **Fixed Sidebar Bookmarks:** Selecting `Bookmarks: Sidebar` now renders a live bookmarks list directly inside the sidebar.
* **Cleaned New Tab Wall:** Removed the `yt, gh, w` hint line under the search bar.
