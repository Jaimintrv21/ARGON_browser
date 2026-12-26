# Sign-in with Google / Microsoft / Apple / GitHub — state of play

Issue #73. This records what has been changed, what has been measured, and what is still broken,
so nobody reads the code and assumes sign-in works end to end. **No real provider flow has been
run against this build.** Everything below marked "not verified" means exactly that.

## What changed in batch 10

| # | Cause in the issue | State | Evidence |
|---|---|---|---|
| 1 | Popups lose `window.opener` | **Not fixed. Decision needed.** | See "The popup" below |
| 2 | Third-party `Set-Cookie` stripped for providers | Fixed | `tests/sec-73-sso-policy.test.js` |
| 3 | `Sec-CH-UA` disagrees with the user agent | Fixed | same test, `clientHintsFor` |
| 4 | No FedCM | Not addressed | Needs an Electron capability check |
| 5 | No Storage Access handling | Not addressed | — |
| 6 | Blockers can hide sign-in endpoints | Fixed | `isBlockerExempt`, same test |
| 7 | Spaces have separate cookie jars, silently | Not addressed | Needs UI copy |

The cookie and header exceptions are deliberately per **endpoint**, never per host: a tracking
pixel served from `accounts.google.com` is still stripped. The list is in
[`src/lib/sso-policy.js`](../src/lib/sso-policy.js) — one line per provider, no wildcards, never a
host root — and `tests/sec-73-sso-policy.test.js` pins the lookalike and wrong-path cases.

## The popup — the owner has to decide this one

Cause 1 is the one users actually feel: the page spins for ever. `setWindowOpenHandler` denies
every window and opens a new tab, and a tab has no `window.opener`, so the provider's
`postMessage` goes nowhere.

Fixing it needs `action: "allow"`, and `tests/reg-56-invariants.test.js` requires every handler to
deny. That invariant is a deliberate security control: it is what stops a page from getting a
browser window outside Argon's tab model and its hardening.

So the decision function is written, hardened and tested — `ssoPolicy.authPopupDecision`, which
allows a window only for a reviewed sign-in endpoint, opened by a script with user activation,
with `sandbox`, `contextIsolation`, no node integration, no preload, and the opener's partition —
but it is **not wired into main.js**, and a test asserts it stays unwired. Turning it on means
relaxing that invariant, which is the repository owner's call.

To enable it: wire `authPopupDecision` into the handler in `src/main.js`, and update the
`reg-56` invariant in the same commit so it checks the hardening of the allowing path instead of
forbidding it outright.

## Third-party cookie setting

`thirdPartyCookieMode` now exists in Settings → Privacy & Security, defaulting to `signin`
(the issue's recommended default). `block-all` and `allow-all` are honoured. Confirm the default
is what you want before release.

## Not measured

- No real Google, Microsoft, Apple or GitHub sign-in has been attempted against this build.
- The manual matrix the issue asks for (6 real sites × 6 flows) needs a person with accounts.
- The Playwright fixtures the issue asks for need cross-origin **HTTPS** (`SameSite=None; Secure`
  will not set over plain `http://localhost`), so they need a local certificate; not built.
- Whether Electron 45 exposes FedCM at all is unchecked.

## Fill this in when the flows are tried

| Flow | Works | Needs retry | Fails | Notes |
|---|---|---|---|---|
| Google popup | | | | expected to fail until the popup decision is wired |
| Google One Tap (iframe) | | | | cookie fix should help; untested |
| Google redirect | | | | should already work |
| Microsoft popup | | | | |
| Apple popup | | | | |
| GitHub OAuth | | | | |
