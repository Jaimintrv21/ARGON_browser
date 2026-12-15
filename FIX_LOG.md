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
