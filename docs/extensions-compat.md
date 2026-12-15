# Extension compatibility in the v0.9.6 feedback branch

Saved extensions load concurrently. Automatic checks run after initial setup and daily for enabled built-ins only. Publisher ID and signature verification are required. Expanded permissions require review. Test service workers and popups on Windows before shipping.

Electron implements a subset of Chrome APIs. A successful load does not demonstrate that a service worker, popup or content script works. Review permissions before installing.

| Surface | Status |
| --- | --- |
| Store URLs and IDs, CRX and ZIP files | Argon stages a package for review. A simulated store page change selects the new ID. Real downloads are unverified. |
| Unpacked folder | Requires Developer Tools in About. File URL access is disabled by default. |
| Manifest V2 and V3 | Argon reads both. Background pages and worker wake-up need live tests. |
| Shared and isolated storage | Per-profile persistent sessions. The session selection test uses simulated sessions. |
| Private tabs | In-memory storage stays private. No persistent fallback or popup. |
| action popup | Uses the active page session. First-click behaviour needs testing. |
| tabs, activeTab, scripting, commands, context menus | Partial or unverified. Check the active page, injected script and permission scope separately. |
| declarativeNetRequest, native messaging, identity, proxy | Do not rely on these without a feature test. |
| Chrome account, native Store installer | No Chrome account integration. Argon handles installation. |

The dock targets uBlock Origin Lite (MV3) and Bitwarden using the existing store IDs. Installed icons come from each package. No new extension binaries are distributed. Offline installation is unverified. Argon keeps its built-in protection enabled because registration alone cannot confirm filtering. If both filters operate, review site exceptions under Privacy & Security.

## Windows test queue

Installation, popup and core features are **NOT VERIFIED** for every item below.

| Extension | Check after restart |
| --- | --- |
| uBlock Origin Lite | Block a known fixture request and compare built-in filter counts |
| Bitwarden | Unlock a test vault and fill a local dummy form |
| Dark Reader | Change page colours |
| Privacy Badger | Check tracker list |
| LanguageTool | Check text in a sample editor |
| React DevTools | Inspect a local component |
| Wappalyzer | Identify a framework |
| SponsorBlock | Show a segment |
| Return YouTube Dislike | Render counts |
| Violentmonkey | Run a local example script |
| Google Translate | Translate selected text |
| Honey | Check a supported product page without purchasing |

Reference: [Electron extension API](https://www.electronjs.org/docs/latest/api/extensions).

The build-time fetch helper retrieved uBlock Origin Lite, Bitwarden and KeePassXC-Browser. The unpacked x64 directory contained all three manifests. Runtime installation, login, blocking and extension scripts remain unverified. Use npm run build:win:offline for the checked offline build.
