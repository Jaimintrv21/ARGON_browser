# Argon 0.9.6 feedback

Baseline f6801f0 had 20 alpha passes and one missing README hero. F9 points it to the existing screenshot to restore regression checks.

|Item|Status|Files|Evidence|Attempts|Notes|
|---|---|---|---|---|---|
|F1|BLOCKED|FIX_LOG.md, src/main.js, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Real extension warm start and first paint timings require Electron.|
|F2|BLOCKED|FIX_LOG.md, src/chrome.js, src/main.js, src/preload-chrome.js, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Simulated bridge only. Verify real window handoff after a fresh install.|
|F3|BLOCKED|FIX_LOG.md, src/chrome.css, src/chrome.js, src/main.js, src/preload-chrome.js, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Uses the existing Windows wallpaper source. Native multi-display and 150% alignment pending.|
|F4|BLOCKED|FIX_LOG.md, src/chrome.js, tests/alpha-test.js, tests/v093-regression-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Old saved keys retained but ignored.|
|F5|BLOCKED|FIX_LOG.md, src/chrome.css, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Windows display scaling pending.|
|F6|BLOCKED|FIX_LOG.md, src/chrome.css, src/chrome.js, src/main.js, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Check compact bounds against actual window.|
|F7|BLOCKED|FIX_LOG.md, src/chrome.js, src/main.js, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Real store and offline Windows startup pending. New permissions require manual review.|
|F8|BLOCKED|FIX_LOG.md, src/chrome.js, src/main.js, tests/alpha-test.js, tests/extension-sessions-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Verify empty profile and disabled inputs in renderer.|
|F9|BLOCKED|README.md, src/chrome.css, src/services/pdf-convert.cjs, tests/alpha-test.js|Red alpha assertion, syntax and npm test passed after fix|1|Original handwritten file unavailable. OCR quality and native shortcuts pending.|
|F10|TODO|—|—|0|—|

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
