For 0.9.6 checks see [FIX_LOG.md](../FIX_LOG.md). The following results describe the previous build.

# Argon 0.9.5-dev.1 verification

**Development preview. Keep v0.9.4 installed for everyday browsing.** The branch starts from the v0.9.4 code and includes the earlier sidebar editor commits. It does not publish a release.

## What changed

| Item | Finding and change | Evidence and limits |
| --- | --- | --- |
| P0 | The original suite stopped on an obsolete frost value. Three test files assumed old glass controls or an older onboarding API. | Independent runs isolated those failures. The previous sidebar branch is the comparison point for the [timing sample](perf/baseline-v0.9.4.md). Windows process totals are NOT VERIFIED. |
| P1 | A reused store button retained an old ID. The click handler now reads the current listing and the main process checks it again. | src/preload-page.js 310–311 and tests/extension-sessions-test.js. A simulated route change passed. [Compatibility and real store test queue](extensions-compat.md). |
| P2 | The loader used a shared session and silently ignored failures. It now checks persistent workspace sessions, reports failures, and uses the active page session for popups. | src/main.js 2712, 2821 and 3006. Session selection and duplicate registration were simulated. Live action buttons, injected scripts, worker wake-up and profile switching are NOT VERIFIED. Electron 35.7.5 documents the temporary-session limit in electron.d.ts 12288–12291. Private sessions stay temporary. |
| P3 | The old PDF parser looked for text patterns in raw bytes. PDF.js now reads pages in a worker. The PDF tools command opens local files. Use Ctrl+Shift+E there for Word export. | src/services/pdf-convert.cjs 53 and src/chrome.js 2158. See the document checks below and [notices](../THIRD_PARTY_NOTICES.md). |
| P4 | Tab refreshes rebuilt the sidebar and rewrote styles even for progress updates. Unchanged lists and theme settings are now reused. Progress changes update the bar. Persistent sidebar SVG filters were removed. | src/chrome.js 802 and 957, src/chrome.css. Reduced motion follows system preferences. Full state broadcasts, some full list rebuilds and width animations remain. No universal frame-rate claim. |
| P5 | Shorter setting labels replace jargon. Old names remain search aliases. | src/chrome.js 2277 and 2318. tests/settings-copy-test.js covers the static settings table. All dynamic errors, onboarding, menus and tooltips have not been audited. |
| P6 | Developer controls were accessible through several paths. About now controls the inspector, command registry, shortcut list and local automation. Turning it off requests server shutdown and closes inspectors. | src/main.js 2558 and 4031. tests/developer-gate-test.js and renderer smoke. Remote debugging needs a restart if already active. Actual port closure, multi-profile behaviour and Windows shortcuts are NOT VERIFIED. |
| P7 | Theme and appearance had separate navigation entries. Appearance now renders both sets of controls using existing keys. | src/chrome.js 2560 and 3426. Search accepts the previous term. A real upgrade with saved settings is NOT VERIFIED. |
| P8 | Retired buttons remained in multiple layouts. Dock preferences now map shield/adblock to ublock and passwords to bitwarden and discard vpn. The top bar also loses the old password shortcut. | src/main.js 1545 and src/chrome.js 368. Install prompts and installed extension icons share the same shortcuts. Built-in filtering remains enabled because actual extension blocking is unverified. |
| P9 | Replacing the active row destroyed the input and the old gesture required a double click. Single click now selects the address. Ctrl+L, Alt+D and F6 edit the current tab. Ctrl+K retains search. | src/chrome.js 957 and 4004. Real Chromium DOM with a simulated bridge tested Enter, Escape, blur, changed row order, Gujarati text and a synthetic composing event. OS clipboard, physical IME and native shortcut delivery are NOT VERIFIED. |
| P10 | Forced heap and process limits applied to every site. Chromium now chooses limits. Memory settings show active, background and paused states. Low free memory shortens the existing idle timeout. | src/main.js 2258 and 3382. Edited forms, active downloads, media permission requests, audio and picture-in-picture inhibit automatic pausing. Forms stay live instead of storing their contents. Scroll and zoom restoration is best effort. This is not native freezing. Live call detection, isolated crash testing and Windows memory targets are NOT VERIFIED. |
| P11 | A second review caught a leftover top-bar button, repeated session loads and more than one converter tab sharing a file. | Removed the button, added an Electron 35 lookup and backup on extension replacement, and reused one converter tab per profile. Run a Windows upgrade before release. |

## Document checks

Ten generated fixtures produced DOCX files that LibreOfficeDev 26.8 opened and rendered back to PDF. The cases were plain text, columns, repeated table rows, an inline picture, a scan, password protection, 201 pages, a form, an embedded typeface and a link. The long result retained 201 pages. English OCR returned “ARGON BROWSER TEST”. The password test returned PASSWORD without credentials and converted with the test password. Invalid data and a sparse 101 MB fixture triggered errors.

These checks cover readability and structure. Two-column layouts can be mistaken for tables. Artwork is preserved as a page reference image alongside editable text. Form fields are not interactive in Word. Links are appended to the page. The reflowed PDF uses Inter Latin Regular, with system fallback for other scripts. No separate SAN AI typeface was supplied. Microsoft Word, actual PDF font embedding, Hindi and Gujarati OCR accuracy, native save dialogs, cancellation on Windows and ten real customer files are NOT VERIFIED. Limits are 100 MB, 500 pages, four million extracted characters and 64 MB of reference images.

## Reproduce the checks

Use Node 22 or 24. Run npm ci followed by npm test. The suite includes token checks, 21 alpha checks, design, extensions, glass, contribution, cosmetic, onboarding, phase 2, phase 3, v0.9.3, v0.9.4 and six new standalone scripts. All completed locally. The Linux clean install skipped downloading the Electron application binary. The final suite was rerun against the updated source in that clean dependency tree.

For optional browser checks install Python Playwright and Chromium. Set CHROMIUM to the browser path if needed. Run python tests/sidebar_url_test.py and python tests/renderer-smoke.py. Set ARGON_FRAMES=1 to sample frame intervals. The bridge is simulated. No personal profiles are required.

## Release checks still required

Run npm run build:win on Windows. For an offline build, npm run build:win:offline fetches and validates the three configured extension folders before packaging. Check the licences and corresponding source for the exact builds before redistribution. No extension binaries were committed. The standard Linux cross-build and an unsigned NSIS retry stopped because Wine was unavailable. Do not distribute a partial installer.

Test an upgrade on disposable Windows profiles with pins, extensions and isolated workspaces. Check the full alpha checklist, Windows screen scaling, real extension actions, microphone use, memory pressure, the developer switch after restart, the PDF toolbar and Word. No installer upgrade, release tag, production deployment or upstream merge was performed.

The unpacked x64 Windows directory build completed on Linux with executable resource editing disabled. The test staged the matching Windows canvas package from npm and verified the native module and three offline manifests inside the output. This does not prove that Windows launches the build. The offline fetch check retrieved uBlock Origin Lite 2026.1214.1444, Bitwarden 2026.11.1 and KeePassXC-Browser 1.10.4.1. The final headless run rendered 18 layout, theme and material combinations. The settings gate and pinned, private and split address checks passed with simulated IPC.
