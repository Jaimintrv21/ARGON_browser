# Argon 0.9.6 feedback

Baseline f6801f0 had 20 alpha passes and one missing README hero. F9 points it to the existing screenshot to restore regression checks.

|Item|Status|Files|Evidence|Attempts|Notes|
|---|---|---|---|---|---|
|F1|BLOCKED|src/main.js, tests/alpha-test.js, tests/feedback-extension-test.js|Simulated popup showed immediately. The 4 s timeout, retry and bad package checks passed.|1|Measure real warm popup latency in Electron.|
|F2|BLOCKED|src/chrome.js, src/main.js, src/preload-chrome.js, tests/alpha-test.js, tests/feedback-renderer.py|Chromium sent the selected ID and new name in separate tests.|1|Check clean-profile handoff and closing the source window on Windows.|
|F3|BLOCKED|src/chrome.css, src/chrome.js, src/main.js, src/preload-chrome.js, tests/alpha-test.js, tests/feedback-renderer.py|Simulated display movement changed tint. Tested fill, fit, center, tile and stretch geometry.|1|Check native wallpaper seams at both DPIs and multiple monitors.|
|F4|VERIFIED|src/chrome.js, tests/alpha-test.js, tests/v093-regression-test.js, tests/feedback-renderer.py|Legacy blur 35 rendered as 10px. Fixed transparency and readability, no slider function.|2|Check contrast with user wallpapers.|
|F5|BLOCKED|src/chrome.css, tests/alpha-test.js, tests/feedback-renderer.py|38 controls on each side at 1x and 1.5x in Chromium had 40px targets within 1px of center. Corrected tab selector and New Tab clipping during final review.|2|Native Windows pixel gaps and very short windows still need inspection.|
|F6|VERIFIED|src/chrome.css, src/chrome.js, src/main.js, tests/alpha-test.js, tests/feedback-renderer.py|Internal Settings monogram and 80/80/285px width sequence passed. Native width function and resizer guard checked in source.|1|Native drag remains untested.|
|F7|VERIFIED|src/chrome.js, src/main.js, tests/alpha-test.js, src/services/builtin-update.cjs, tests/feedback-extension-test.js|Mocked startup installed one newer signed package. Daily, offline, opt-out, wrong ID and tamper checks passed.|1|Check actual store responses and workspace reloads on Windows.|
|F8|VERIFIED|src/chrome.js, src/main.js, tests/alpha-test.js, tests/extension-sessions-test.js, tests/feedback-renderer.py|Empty dock migration, visible required items and three disabled checked boxes passed.|2|Test upgrades with customized profiles.|
|F9|BLOCKED|README.md, src/chrome.css, src/services/pdf-convert.cjs, tests/alpha-test.js, tests/feedback-renderer.py|Exclusive views passed. A generated two-page image PDF with repeated Cosmos(Sajal) @ Techbits triggered SCAN and yielded ARGON BROWSER TEST twice after OCR. Text fixture passed without OCR.|1|Missing original 139-page handwritten PDF. Small scans and recognition errors remain possible.|
|F10|VERIFIED|package*.json, src/{chrome,main,preload-chrome}.js, docs, RELEASE_NOTES.md, tests/alpha-test.js|Package, lock, preload and mocked About value agree on 0.9.6. No old preview label remains in the UI.|1|Check packaged Windows About page.|

### F9 separate PDF views and detect scans with watermarks
Flex styling beat hidden.
A watermark bypassed the empty-text scan check.

### F8 keep essential dock entries pinned
Empty saved lists hid every item.
Customization allowed removal of critical actions.

### F4 fix Translucent at full transparency and 10px blur
Legacy overrides changed blur and contrast.
Two views exposed the same outdated sliders.

### F6 synchronize compact labels and native sidebar bounds
Internal icons returned before letter handling.
Native view bounds ignored the tab style.

### F5 center rail controls and allow small windows to scroll
Card padding varied by section.
Horizontal groups overflowed the folded width.

### F1 parallelize extension registration and bound popup waits
Saved extensions loaded serially, although window startup was already asynchronous.
The old popup waited for measurement and did not time out on a perpetual spinner.

### F7 schedule signed built-in extension updates per profile
Manual version checks only modified display records.
Background installation needs a verified publisher and a permission check.

### F3 anchor wallpaper and sidebar tint to display coordinates
The full wallpaper was cropped per window by object-fit.
Move events did not update the desktop origin or tint.

### F2 choose or create a profile before onboarding preferences
The Personal context was created before setup.
Saving preferences before switching profiles would write to the wrong profile.

### F10 report the packaged 0.9.6 version and document feedback checks
The settings search and About screen had independent labels.
The preload now receives the version from Electron at window creation.

## Final verification

Every item started with a failing alpha assertion. Syntax and npm tests passed following implementation. The previous dock migration test expected zero entries and the old glass check required a slider. Both now exercise the changed requirements. The packaged Electron runtime was unavailable on this Linux host. Native acceptance remains BLOCKED wherever indicated above.

Two consecutive regression runs passed npm test (31 alpha checks and remaining suites), sidebar_url_test.py, renderer-smoke.py, feedback-renderer.py and the generated scan check. The Chromium checks use simulated IPC. Set CHROMIUM to the executable path and install Python Playwright to rerun them. Run npm test for the signed CRX3 fixture, timeout, retry and scheduling checks. The last commit includes corrections from the final screenshots and cross-checks.

Interpretations used profile selection before setup, display-relative wallpaper positioning, built-in updates only and package version 0.9.6. The unrequested Settings hover label and dim navigation state were recorded without changing their behavior. Review these separately. No release or Windows installer was produced for 0.9.6.

## Issue loop
- #34 SEC-18 (partial): `overrides` pins tar to 8.x, clearing the high advisory. Evidence: tests/sec-18-build-deps.test.js; tar round trip. Moderate electron-builder advisories have no upstream fix; packaging not re-run.
- #35 SEC-19: openPdfPath and friends open only local files with a .pdf name and %PDF- header, or http(s). Also restores local PDF tabs, which SEC-09 had blocked. Evidence: tests/sec-19-open-pdf-path.test.js.
- #37 SEC-21: a tab is marked as using media only when the request is granted. Evidence: tests/sec-21-media-flag.test.js. The flag still clears only on navigation.
- #36 SEC-20: hide rules and page config use the sender frame's host; selectors are checked before being stored or applied. Evidence: tests/sec-20-hide-selector.test.js.
- #57 SEC-22: Folder Sync files are size-capped and schema-checked; one bad field rejects the file. Evidence: tests/sec-22-sync-merge.test.js. The files are still not authenticated.
- #56 REG: tests/reg-56-invariants.test.js has one named check per register item. The npm audit check reports NOT CHECKED when the registry is unreachable.
- #60 SEC-25: MCP page tools run in an isolated world, fill only plain text fields that do not look sensitive, and ask before acting on pages with a password field. Evidence: tests/sec-25-mcp-page-tools.test.js; Electron 45.6.2 probe against a page that patches querySelector.
- #62 CLEAN-01: deleted five functions nothing called. Evidence: tests/clean-01-dead-code.test.js, scripts/find-dead-code.js. Three unused helpers remain in design-system/components.js.
- #61 SEC-26 (partial): added SECURITY.md and linked it from the README. The owner must still enable private vulnerability reporting in repository settings.
- #63 CLEAN-02: blocking data moved to services/blocklists.js; tracking-protection.js owns matching. Evidence: tests/clean-02-blocklists.test.js, checked against the old lists before the move.
- #65 CLEAN-04 (partial): installer packs an allow-list of assets, 0.65 MB of source files fewer. Evidence: tests/clean-04-installer-assets.test.js. Fonts are not subset and the installer was not rebuilt.
- #66 CLEAN-05: archived old notes, removed publish scripts, mac/linux targets and v0.6.0 screenshots. Evidence: tests/clean-05-stale-files.test.js. build:win not re-run.
- #67 CLEAN-06 (partial): tests/run.js runs every *.test.js (40 before, 47 after), tests renamed by feature, sec-06/07 extractor bug fixed. The three Python tests still need Playwright and a CI job.
- #33 SEC-17: removed `plugins: true` from tab and glance views; the old alpha assertion now checks the PDF loader instead (owner approved). Evidence: tests/sec-17-plugins.test.js; Electron 45.6.2 probe rendered a PDF identically with plugins off.
- #34 SEC-18: scoped overrides clear all 7 remaining advisories (audit 0). minimatch 9/10 -> 11 and semver 7.7.4 -> 7.8.6 only on the edges that asked for them; node-gyp -> 13.2.0, the first release written against tar 8. Evidence: tests/sec-18-build-deps.test.js. Installer not rebuilt.
- #38 Sidebar: mode and width now come from src/lib/sidebar-layout.js alone; main broadcasts sidebarMode/sidebarWidth/sidebarBounds and the renderer only reflects them. 40 copy-pasted compact selectors collapsed to body[data-sidebar-mode=compact]. Rail is one width (72px) instead of 64/80, which also removes the 6px phantom resizer gap in letter/favicon mode. Hover reveal still moves the page view: a true overlay needs its own native view. Evidence: tests/ui-38-sidebar-layout.test.js.
- #39 Window controls: one .traffic-lights component in the shared 28px title strip, top right in every layout, with ids wMin/wMax/wClose kept; the top-bar and sidebar copies are gone. main.js now reserves TITLE_STRIP_H above the page view, which also closes the 10px overlap where the native view covered the old strip. Colours are tokens, not literals. Evidence: tests/ui-39-window-controls.test.js.
- #40 Compact rail (partial): 44px hit targets in the 72px rail, back/forward/reload always visible, flyout labels on the nav cluster on hover and keyboard focus, only the tab list and the capped extension dock scroll, and roving-tabindex arrow-key navigation over every rail control. Still open: workspace, bookmark, pin-folder and profile flyouts, tab-tile badges, and the 3 materials x 2 themes screenshots the issue assigns to Windows CI or a human checklist. Evidence: tests/ui-40-compact-rail.test.js.
- #41 Extension platform (partial): electron-chrome-extensions 4.10.0 attached to every session that loads an extension, with Argon's tab model wired to createTab/selectTab/removeTab/assignTabDetails and runtime chrome.permissions.request put to the user in a real dialog; preinstall now runs two at a time with a per-extension ready/failed state in the broadcast state. Still open: chrome.contextMenus items are collected but not shown in Argon's own menu, and native messaging is #42. No Electron run. Evidence: tests/ext-41-extension-host.test.js.
