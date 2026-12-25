# LOOP_STATE — ARGON_browser issue tracker

| Issue | Branch | PR | Status | Evidence | Human check |
|-------|--------|----|--------|----------|-------------|
| #17 SEC-01 | fix/17-electron-upgrade | [PR #2](https://github.com/shreya-2543/ARGON_browser/pull/2) | VERIFIED | Electron 45.8.2; 34 tests pass; lint clean | pending |
| #18 SEC-02 | fix/18-drop-navigation-sec02 | [PR #3](https://github.com/shreya-2543/ARGON_browser/pull/3) | VERIFIED | 3-layer defence; 32 tests pass; lint clean | pending |
| #19 SEC-03 | fix/19-ipc-sender-verify-sec03 | [PR #4](https://github.com/shreya-2543/ARGON_browser/pull/4) | VERIFIED | 170 IPC handlers wrapped with secureHandle/secureOn; 19-point static test; all tests pass; lint clean | pending |
| #20 SEC-04 | fix/20-open-download-path-sec04 | [PR #5](https://github.com/shreya-2543/ARGON_browser/pull/5) | VERIFIED | openDownload/showDownload rewritten to ID lookup; DANGEROUS_EXTENSIONS + path containment + existsSync + dialog; 20-point static test; all tests pass; lint clean | pending |
| #21+#54 SEC-05+T-06 | fix/21-54-permission-grant-sec05 | [PR #6](https://github.com/shreya-2543/ARGON_browser/pull/6) | VERIFIED | Default-deny permission handler; PROMPT/AUTO_ALLOW/DEVICE sets; per-origin decisions; private tab exclusion; cross-origin iframe deny; dialog.showMessageBox prompt with origin; setPermissionCheckHandler in main.js; 16-point static test; all tests pass; lint clean | pending |
| #22+#23 SEC-06+SEC-07 | fix/22-23-extension-signature-sec06-sec07 | [PR #7](https://github.com/shreya-2543/ARGON_browser/pull/7) | VERIFIED | httpGetBuffer HTTPS-only + redirect allow-list + 64MB body cap; stageCrxFromStore verifyCrx3; stageLocalCrxFile unverified warning; extractCrxOrZip: entry cap 5000, total 200MB, per-file 50MB, maxOutputLength, ratio 100:1, path.resolve traversal, colon/reserved/trailing reject, symlink reject, fail-whole-install, bounds-check; 18/18 tests pass; lint clean | pending |
