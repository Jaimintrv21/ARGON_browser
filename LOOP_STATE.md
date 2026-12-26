# LOOP_STATE — ARGON_browser issue tracker

| Issue | Branch | PR | Status | Evidence | Human check |
|-------|--------|----|--------|----------|-------------|
| #17 SEC-01 | fix/17-electron-upgrade | [PR #2](https://github.com/shreya-2543/ARGON_browser/pull/2) | VERIFIED | Electron 45.8.2; 34 tests pass; lint clean | pending |
| #18 SEC-02 | fix/18-drop-navigation-sec02 | [PR #3](https://github.com/shreya-2543/ARGON_browser/pull/3) | VERIFIED | 3-layer defence; 32 tests pass; lint clean | pending |
| #19 SEC-03 | fix/19-ipc-sender-verify-sec03 | [PR #4](https://github.com/shreya-2543/ARGON_browser/pull/4) | VERIFIED | 170 IPC handlers wrapped with secureHandle/secureOn; 19-point static test; all tests pass; lint clean | pending |
| #20 SEC-04 | fix/20-open-download-path-sec04 | [PR #5](https://github.com/shreya-2543/ARGON_browser/pull/5) | VERIFIED | openDownload/showDownload rewritten to ID lookup; DANGEROUS_EXTENSIONS + path containment + existsSync + dialog; 20-point static test; all tests pass; lint clean | pending |
| #21+#54 SEC-05+T-06 | fix/21-54-permission-grant-sec05 | [PR #6](https://github.com/shreya-2543/ARGON_browser/pull/6) | VERIFIED | Default-deny permission handler; PROMPT/AUTO_ALLOW/DEVICE sets; per-origin decisions; private tab exclusion; cross-origin iframe deny; dialog.showMessageBox prompt with origin; setPermissionCheckHandler in main.js; 16-point static test; all tests pass; lint clean | pending |
| #22+#23 SEC-06+SEC-07 | fix/22-23-extension-signature-sec06-sec07 | [PR #7](https://github.com/shreya-2543/ARGON_browser/pull/7) | VERIFIED | httpGetBuffer HTTPS-only + redirect allow-list + 64MB body cap; stageCrxFromStore verifyCrx3; stageLocalCrxFile unverified warning; extractCrxOrZip: entry cap 5000, total 200MB, per-file 50MB, maxOutputLength, ratio 100:1, path.resolve traversal, colon/reserved/trailing reject, symlink reject, fail-whole-install, bounds-check; 18/18 tests pass; lint clean | pending |
| #64 CLEAN-03 | fix/64-url-policy-clean03 | [PR #8](https://github.com/shreya-2543/ARGON_browser/pull/8) | VERIFIED | src/lib/url-policy.js (8 exports); 6 files migrated (handoff, mcp-server, passkeys, main, tracking-protection, extensions-manager); 35-point table-driven test; 102/102 tests pass; lint clean | pending |
| #25 SEC-09 | fix/25-url-scheme-allow-list-sec09 | [PR #9](https://github.com/shreya-2543/ARGON_browser/pull/9) | VERIFIED | classifyUrl() gates createTab, navigateTab, MCP handlers, Ctrl+U; 38/38 tests pass; full suite pass; lint clean | pending |
| #24 SEC-08 | fix/24-ssrf-live-folder-sec08 | [PR #10](https://github.com/shreya-2543/ARGON_browser/pull/10) | VERIFIED | isBlockedIP + DNS lookup + HTTPS-only + 1MB cap + redirect re-check; refreshLiveFolder HTTPS gate + item URL filter; MCP argon_download_url validateFetchUrl; 11/11 tests pass; full suite pass; lint clean | pending |
| #26 SEC-10 | fix/26-csp-privileged-ui-sec10 | [PR #11](https://github.com/shreya-2543/ARGON_browser/pull/11) | VERIFIED | CSP meta tag added; 3 inline scripts extracted to boot-theme/body/ambient.js; script-src 'self' blocks inline; innerHTML audit: all static; 13/13 tests pass; full suite pass; lint clean | pending |
| #27 SEC-11 | fix/27-electron-fuses-sec11 | [PR #12](https://github.com/shreya-2543/ARGON_browser/pull/12) | VERIFIED | afterPack.cjs: flipFuses V1; RunAsNode/NodeOptions/NodeCliInspect/GrantFileProtocol off; AsarIntegrity/OnlyLoadAsar on; @electron/fuses devDep; 12/12 tests pass; full suite pass; lint clean | pending |
| #28 SEC-12 | fix/28-remote-debugging-port-sec12 | [PR #13](https://github.com/shreya-2543/ARGON_browser/pull/13) | VERIFIED | Removed --remote-debugging-port=9222 switch + dead hasSwitch toast; 7/7 tests pass; full suite pass; lint clean | pending |
| #29 SEC-13 | fix/29-single-instance-lock-sec13 | [PR #14](https://github.com/shreya-2543/ARGON_browser/pull/14) | VERIFIED | requestSingleInstanceLock + quit if held + second-instance focus/restore + URL validation; 6/6 tests pass; full suite pass; lint clean | pending |

## Combined branch `integration/sec-01-to-13` (2026-12-26)

Upstream PR #75 merged only this tracker. The code for #17-#29 and #64 is in this branch, not yet in upstream `main`.

Fixed while combining (present in the single-issue PRs, fixed only here):

- PR #10: connecting with the address guard crashed on Node 20+ (`lookup` gets `{ all: true }`); extension downloads over 1 MB were rejected; `::ffff:7f00:1` passed the guard.
- PR #12: `package-lock.json` missing `@electron/fuses`, so `npm ci` failed.
- PR #14: second-instance handler used an undefined `win` and threw.
- PR #5: download open/show did not read the sender window's state.

"VERIFIED" above mostly means static source checks. Nothing has been run in a real Electron window on Windows.

| Issue | Branch | PR | Status | Evidence | Human check |
|-------|--------|----|--------|----------|-------------|
| #30 SEC-14 | fix/30-mcp-hardening-sec14 | [PR #15](https://github.com/shreya-2543/ARGON_browser/pull/15) | TESTED (no independent review) | behaviour test over loopback; full suite and token lint pass | create a client, try an expiry, occupy port 47831 |

## Issue loop (local, not pushed)

| Issue | Status | Branch | Commit |
|---|---|---|---|
| #33 | SKIPPED (parked: tests/alpha-test.js asserts plugins: true; needs owner OK) | loop/pending-33-plugins | 4300e24 |
| #34 | DONE-LOCAL (partial: moderates have no upstream fix) | loop/batch-1-20261226-1115 | 49ba05f |
| #35 | DONE-LOCAL | loop/batch-1-20261226-1115 | cc0ff12 |
| #36 | DONE-LOCAL | loop/batch-1-20261226-1115 | 5372e9a |
| #37 | DONE-LOCAL | loop/batch-1-20261226-1115 | 2f05b05 |
| #56 | DONE-LOCAL | loop/batch-2-20261226-1126 | 89555ad |
| #57 | DONE-LOCAL | loop/batch-2-20261226-1126 | daff053 |
| #60 | DONE-LOCAL | loop/batch-2-20261226-1126 | f80fb28 |
| #62 | DONE-LOCAL | loop/batch-2-20261226-1126 | 52ce92f |
| #38-#45, #47-#52, #55, #58, #59 | SKIPPED (too large for this run or blocked by an open dependency) | - | - |
| #46 | SKIPPED (needs GitHub runners) | - | - |
| #61 | DONE-LOCAL (partial: owner must enable private reporting) | loop/batch-3-20261226-1132 | 6641442 |
| #63 | DONE-LOCAL | loop/batch-3-20261226-1132 | 427fe7d |
| #65 | DONE-LOCAL (partial: fonts not subset, installer not rebuilt) | loop/batch-3-20261226-1132 | 167e595 |
| #66 | DONE-LOCAL | loop/batch-3-20261226-1132 | 29f8e11 |
| #67 | DONE-LOCAL (partial: Python tests not in CI) | loop/batch-4-20261226-1137 | ae2f914 |
| #68, #69, #71-#74 | SKIPPED (too large, or needs hosting, accounts or certificates) | - | - |

## Batch 5 — jaimin-argon-import (pushed 74ca54f..a90e347)
| Issue | Result | Evidence |
| --- | --- | --- |
| #34 SEC-18 build advisories | FIXED | `npm audit --package-lock-only` 7 moderate -> 0; `tests/sec-18-build-deps.test.js`. Corrects batch 1: the blanket `tar ^8.2.1` override had broken node-gyp 12's piped `extract()`; node-gyp is now 13.2.0. Installer not rebuilt. |
| #38 Sidebar single source of truth | FIXED | `tests/ui-38-sidebar-layout.test.js`. Hover reveal still moves the page view; a true overlay needs its own native view. |
| #39 Window controls | FIXED | `tests/ui-39-window-controls.test.js`. Also reserves TITLE_STRIP_H, closing the 10px overlap. |
| #40 Compact rail | PARTIAL | `tests/ui-40-compact-rail.test.js`. Done: 44px targets, visible nav cluster, scroll confined to tabs+dock, flyout labels, roving tabindex. Open: workspace/bookmark/pin/profile flyouts, tab-tile badges, 3 materials x 2 themes screenshots (issue assigns those to Windows CI or a human). |

Gates on every commit: `npm test` 51/51 files, `npm run lint:tokens` 0 violations.
Author should close after merge: #34, #38, #39. Keep open: #40.
Remaining open issues: #41, #42, #43, #44, #45, #46, #47, #48, #49, #50, #51, #52, #55,
#58, #59, #61, #65, #67, #68, #69, #71, #72, #73, #74.

## Batch 6 — loop/batch-6 (stacked on loop/batch-5)
| Issue | Result | Evidence |
| --- | --- | --- |
| #41 Extension platform | PARTIAL | electron-chrome-extensions 4.10.0 attached per session, Argon tab model wired, runtime permission requests put to the user, preinstall runs two at a time with a per-extension ready/failed state. Open: chrome.contextMenus not shown in Argon's own menu. `tests/ext-41-extension-host.test.js` |
| #42 Built-in bundle + KeePassXC | PARTIAL | Versions and SHA-256 pinned from GitHub release digests; build fails on mismatch or an unpinned entry. Native-messaging policy, framing and cleanup done. Open: src may not call spawn under the child-process invariant, so the proxy is supplied by the caller; chrome.runtime.connectNative not wired (needs a real Electron run to prove the mechanism). `tests/ext-42-*.test.js` |
| #43 Strict ad blocking | PARTIAL | Google country domains are one vendor again, so sign-in keeps its cookies; YouTube player-response pruning policy written and tested; the real videoplayback stream is pinned as never matching an ad pattern. Open: @ghostery/adblocker-electron not installed, filter lists not wired, scriptlets not injected. `tests/ads-43-youtube.test.js` |
| #44 Google account | PARTIAL | PKCE, loopback-only auth URL with identity scopes and no secret, cookie-persistence and sign-out plans, refresh-token store that refuses without OS encryption, per-profile isolation. Open: no UI, no loopback listener, no token exchange, no live sign-in. `tests/google-44-account.test.js` |

Gates on every commit: `npm test` 56/56 files, `npm run lint:tokens` 0 violations.
Note: the node-gyp 13 override from batch 5 wants Node >=24.15.0; this machine runs
24.13.0, so npm prints EBADENGINE for it. Warning only, but worth recording.
All four issues stay open.

## Batch 7 — loop/batch-7 (stacked on loop/batch-6)
| Issue | Result | Evidence |
| --- | --- | --- |
| #48 RAM harness and baseline | PARTIAL | getRamUsageMB now reports private bytes per process type, not summed working sets, which overstated RAM by 2.1-2.8x. scripts/mem-bench.js measured S0 128 MB, S1 351 MB, S2 257 MB, S6 625-646 MB flat across ten rounds (no leak), ~20 MB retained after 200 open/closes; recorded in docs/perf/baseline-v0.9.6.md. Open: S3, S4, S5, S7 need the app's sleep tick, extension host and spaces. `tests/perf-48-mem-bench.test.js` |
| #46 CI that runs the real app | DONE (locally verified) | .github/workflows/ci.yml on windows-latest + ubuntu-latest: token lint, support window, unit tests, fuses, renderer smoke, real-app integration, memory bench with artifact, npm audit at moderate. No job continues on error. tests/integration/launch.js drives the real app; run here on Windows, all checks passed. Not verified: the workflow has not yet run on GitHub. `tests/ci-46-workflow.test.js` |
| #49 BFCache and plugins | PARTIAL, R4 REFUTED | R4 was already fixed by #33/SEC-17 (plugins off, PDF probe done); a second guard added. R3 measured three runs each: BFCache on 286/282/282 MB, off 275/272/282 MB - ranges overlap, so it stays on, and an Instant back toggle is offered instead. `tests/perf-49-bfcache.test.js` |
| #45 Onboarding stage | PARTIAL | Full-window opaque black stage above everything, six steps, live layout preview, real extension install state, 600 ms fade with a reduced-motion cut and a fallback timer, Esc swallowed in the capture phase, focus trapped. Verified in the real app: open, full-window, rgb(0, 0, 0), opacity 1, above the chrome. Open: per-step screenshot matrix, profile name/avatar editor. `tests/onboarding.test.js` |

Gates on every commit: `npm test` 59/59 files, `npm run lint:tokens` 0 violations.
Also run: `npm run test:integration` against the real app on Windows 11, all checks passed.
All four issues stay open.

## Batch 8 - loop/batch-8 (stacked on loop/batch-7)
| Issue | Result | Evidence |
| --- | --- | --- |
| #55 Onboarding works offline | DONE | Static scan: every src/href in chrome.html is relative, no remote url()/@import in any stylesheet, Inter and Material Symbols are self-hosted woff2 that exist on disk, and the onboarding code contains no fetch/XHR/WebSocket/EventSource/sendBeacon or absolute URL. The real app is also launched with network blocked and the stage checked. The test was mutation-checked three ways (remote font, remote img, fetch call) and caught all three. `tests/sec-55-onboarding-local-only.test.js` |
| #59 Atomic state writes | DONE | writeJsonAtomic writes a .tmp, fsyncs, keeps the last good file as .bak, then renames; the backup is only refreshed when the current file parses. readJsonWithBackup falls back to the .bak and never deletes a file it cannot parse. All three write sites and loadPersisted use it. Empty catches in the named paths went from 11 to 3; the three left only matched on their names and now say why. logError redacts tokens, keys, passwords, cookies, bearer values and home paths. Real app leaves complete JSON and no .tmp. `tests/sec-59-atomic-state.test.js` |
| #58 Encrypted sync by default | DONE | Plain folder sync now needs allowUnencryptedSync === true (default false, boolean only), so a sync folder alone writes no readable file. sanitizePlainPayload drops customCss, history, downloads, passkeys and anything in settings named like a token or key. Found while testing: syncMeta carried localMskWrapped and localPrivateKeyWrapped into the cloud folder, which the issue does not mention; now excluded. migratePlainSyncFiles asks before acting and removes nothing until an encrypted file exists. `tests/sec-58-sync-encryption.test.js` |
| #51 Preload cost and restore invariants | PARTIAL | R6: the per-page config is computed once per host behind a 64-entry LRU cache, invalidated on every setting, preset, hidden-selector and per-site privacy change. R8: proven, not just asserted - the real tail of createTab run 30 times with inactive tabs creates no renderer and the active tab is the only one. R12: a guard that main.js never appends process-per-site, renderer-process-limit, single-process or anything disabling site isolation. `tests/perf-51-restore-and-preload.test.js` |
| #52 Sleep policy and pressure | PARTIAL | R9: pressure is now free system RAM or Argon's own private bytes over a configurable budget (memoryBudgetMB, default 1500, 0 = off), with reasons. R7: the sleep default was 5 minutes, which paused tabs in use; now 15, in one shared policy. R11 and R10 were already done, which the test found rather than assumed, and are now pinned behaviourally: the per-tab tracker log caps at 25, a buffered fetch aborts at 64 MB mid-stream, history caps at 600, the closed-tab stack at 30, broadcastState coalesces on 40 ms, and no heavy module is required at module scope. `tests/perf-52-memory-pressure.test.js` |
| #50 Extensions per session | PARTIAL | R5: extensions are no longer loaded into isolated spaces that have no tab open; the first tab in such a space loads them, once, and a failed load is retried rather than remembered. MV3 event-page behaviour is left alone and guarded. Not done and stated in docs/perf/baseline-v0.9.6.md: uBO's default is unchanged because nothing here downloads or loads the pinned package, so its cost has never been measured, and R13's shared ad-block engine assumes an engine Argon does not have. `tests/perf-50-extension-sessions.test.js` |

Gates on every commit: `npm test` 65/65 files, `npm run lint:tokens` 0 violations.
Also run: `npm run test:integration` against the real app on Windows 11, 14 checks passed,
and `scripts/mem-bench.js --only S0,S2` - S0 129 MB private / 271 MB working set / 4 processes,
S2 251 / 659 / 9, against batch 7's 128 / 271 and 257 / 669, so nothing moved outside noise.
The EBADENGINE warning from batch 5 still applies: node-gyp 13 wants Node >=24.15.0 and this
machine runs 24.13.0. Warning only.
All six issues stay open.

## Batch 9 - loop/batch-9 (stacked on loop/batch-8)
| Issue | Result | Evidence |
| --- | --- | --- |
| #61 Security policy | PARTIAL (owner step left) | SECURITY.md and the README link were already there, but GitHub's API reports private vulnerability reporting as enabled:false, so the form the policy sends people to does not work and the likely next step is the public issue it asks them to avoid. Enabling it is the owner's repo setting; I did not touch it. SECURITY.md now tells a reporter what to do when the form is unavailable, without inventing a contact address. The test pins the four sections, a supported version matching package.json, an advisory link for this repo, a relative README link that resolves, and no unconfirmed email. `tests/sec-61-security-policy.test.js` |
| #67 Test inventory | DONE | Two Python tests nothing ran are now in CI; both were kept rather than merged away, because sidebar_url_test.py drives a real Chromium and covers IME composition, selection ranges and Gujarati input that its JS twin's fake DOM cannot. Renamed by feature: sidebar-url-browser.py and chrome-layout-browser.py, the last release-named file. It also pinned the version as "0.9.6" twice; it now reads package.json. Count before: 66 JS + 3 Python (1 in CI). After: 67 JS + 3 Python, all in CI. Nothing deleted. Not verified here: the two newly wired tests need python-playwright, which this machine lacks. `tests/clean-67-test-inventory.test.js` |
| #65 Installer assets | PARTIAL | build.files was already an allow-list, so the 1.43 MB of brand kit and README art was not reaching users; what was missing was anything stopping the glob coming back. 56 docs-only files moved to docs/brand/ and docs/readme/, README's 18 image paths rewritten, assets/ down to 8 files. The test expands build.files against the tree and fails on anything off the allow-list, refuses an assets/** glob, and ties each font file to a @font-face in both directions. Not done: subsetting the icon fonts, which is 12.44 MB of the 12.69 MB packed and needs fonttools, which is not installed. Dropping a style would break the Icon style setting and fetching glyphs would contradict #55's offline guarantee. `tests/clean-65-installer-assets.test.js` |
| #68 Module split | PARTIAL (step 1 of 6) | src/main/tab-lifecycle.js and src/main/paths.js take the sleep/auto-close decisions and the SEC-04 downloads path check out of main.js. Worth more than the lines: two tests used to slice these functions out of main.js with a regex and now require the module. The ratchet gates the combined total of main.js and chrome.js, which may never rise. Combined 9,749 -> 9,707; target is 1,500 each, so this is a small step and the issue's remaining five are each their own change. `tests/clean-68-module-split.test.js` |
| #69 Admin panel | PARTIAL (Part 1 only) | src/services/telemetry.js builds heartbeat, diagnostics and report payloads as allow-lists and decides whether sending is permitted; it contains no http client, and with no host configured there is no endpoint, so a build without the owner's decision cannot reach anything. Default off, boolean only, preview is the same function that builds the real payload, reports capped at 100 KB with truncation flagged, 5/hour, 5 s timeout, backoff capped at a day. Not done: crashReporter (needs the URL that does not exist), blocked-install state, onboarding question, and all of Parts 2 and 3, which need a server and the owner's hosting decision. `tests/sec-69-telemetry-optin.test.js` |
| #71 Rust ad-block engine | PARTIAL (Phase 0 measurement only) | The fixed corpus (1,000 deterministic request URLs) and scripts/adblock-bench.js exist so every engine is judged on identical input. It found the current blocker missing 2mdn.net and everesttech.net, 18 of 350 expected blocks; both are now in blocklists.js. My first corpus was wrong - tracking-shaped paths on first-party hosts labelled allow produced 140 false positives that were my labels' fault - hence the separate "either" category. Current engine: 0.03 ms load, 3.2 us p50, 12.7 us p99, 100% of expected blocks, 0 false positives. Not measured: adblock-rust (no Rust toolchain), @ghostery/adblocker (not installed), uBO Lite (nothing downloads it). No decision made and the built-in uBO entry is untouched. `tests/perf-71-adblock-corpus.test.js`, `docs/perf/adblock-spike.md` |

Gates on every commit: `npm test` 71/71 files, `npm run lint:tokens` 0 violations.
Also run: `npm run test:integration` against the real app on Windows 11, 14 checks passed.
All six issues stay open.

## Batch 10 — #73, #74, #72 (branch `loop/batch-10`)

| Issue | Result | Evidence |
| --- | --- | --- |
| #73 Sign in with Google | PARTIAL (3 of 4 causes) | `src/lib/sso-policy.js` makes the cookie and identity-header exception per **endpoint**, never per host, so a tracking pixel on accounts.google.com is still stripped and so is any provider host off its sign-in path; lookalike hosts, plain http and odd ports refused; Okta/Auth0 matched by tenant suffix plus a sign-in path. Wired into onHeadersReceived (incoming Set-Cookie), onBeforeSendHeaders (outgoing Cookie under the strict preset, plus the three low-entropy Sec-CH-UA headers put back AFTER the high-entropy strip) and onBeforeRequest (the blocker must not swallow sign-in endpoints). `thirdPartyCookieMode` added, default `signin`. **The popup is NOT fixed, on purpose:** keeping `window.opener` needs `action: "allow"` and `tests/reg-56-invariants.test.js` requires every handler to deny. `authPopupDecision` is written, hardened and tested but left unwired, and a test asserts it stays unwired so nobody turns it on without updating that invariant in the same change. No real provider flow has been run against this build. `tests/sec-73-sso-policy.test.js`, `docs/sso-matrix.md` |
| #74 SmartScreen warnings | PARTIAL (everything but signing) | `-EncodedCommand` removed from biometrics.js — base64 PowerShell from a new unsigned app is a known heuristic and the script is a fixed availability check with nothing secret in it; now plain `-Command` through execFile's argument array, verified against real Windows 11 (`available: true`, detail "Available"). LICENSE added for the MIT licence package.json already declared; `author` and `build.copyright` set so the exe has a publisher instead of blanks. Release workflow: `npm install` → `npm ci`, and SHA256SUMS.txt written and uploaded. A gate fails if a packer or obfuscator ever appears. **Not done:** signing itself (needs a certificate or signing account belonging to a person), the real publisher name (placeholder "ARGON Browser contributors" must match the certificate), who holds the secrets, the loose .node files outside the asar, and VirusTotal (publishing a build to a third party). No claim is made about whether Windows will flag a build. `tests/rel-74-smartscreen.test.js`, `docs/windows-trust.md` |
| #72 Native password manager | PARTIAL (Phase 0 design only) | Threat model and file format written, which the issue itself puts before any code. Parameters recorded rather than primitives named: Argon2id m=64MiB t=3 p=1 with stored parameters checked against a minimum on read, XChaCha20-Poly1305 with random 24-byte nonces (chosen because the threat model includes many synced copies of one file), per-record encryption with the version in the associated data so a downgrade fails authentication, and entry metadata encrypted too. **No vault was written in JavaScript**, deliberately: that would be an unreviewed crypto implementation handling real passwords, ahead of the review gate the issue exists to enforce. A test fails if a file named for the vault appears, or if any file outside the three that already encrypt (e2ee-sync, handoff, the biometrics passphrase fallback) reaches for a cipher or KDF. **Blocked:** no Rust toolchain in this repo (Phase 1) and Phase 5 needs an independent security review by a person. Bitwarden and KeePassXC stay in the built-in list, pinned by a test. `tests/sec-72-vault-design.test.js`, `docs/vault/THREAT_MODEL.md`, `docs/vault/FORMAT.md` |

Also in this batch (#68): `validateCustomCss` and `getCombinedCustomCssForHost` moved to
`src/main/custom-css.js`, and its test now requires the module instead of slicing the functions
out of main.js and running them in a vm. main.js 5138 → 5114, combined 9707 → 9683; both per-file
caps lowered to the new counts.

Gates on every commit: `npm test` 74/74 files, `npm run lint:tokens` 0 violations.
Also run: `npm run test:integration` against the real app on Windows 11, 14 checks passed.
All three issues stay open.
