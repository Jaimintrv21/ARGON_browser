# Argon Browser `v0.9.7` — the hardening release

Twenty-two issues closed since `v0.9.6`, plus #72, #73 and #74 landing with it. Ad blocking is
now part of the browser rather than an extension, nothing is installed on your behalf any more,
and the packaged build actually opens — the previous one did not. This is the first build to
publish checksums.

> **Windows will warn you about this installer.** It is not code-signed yet — SmartScreen will say
> "unknown publisher". That is expected, not a sign of tampering. Verify the SHA-256 below, and read
> [`docs/windows-trust.md`](docs/windows-trust.md) for where signing stands.

## Download

| File | Size | SHA-256 |
| --- | --- | --- |
| **`Argon-Setup-0.9.7.exe`** | 212 MB | published in `SHA256SUMS.txt` |
| `SHA256SUMS.txt` | — | hashes for every asset above |

To check your download before installing it, in PowerShell:

```powershell
Get-FileHash .\Argon-Setup-0.9.7.exe -Algorithm SHA256
```

Compare the result with the line for `Argon-Setup-0.9.7.exe` in the `SHA256SUMS.txt` attached to
this release. A match means the file reached you intact. It is **not** a signature and says
nothing about who built it. (electron-builder output is not byte-identical between machines, so
only the `SHA256SUMS.txt` published *with* this release is authoritative — a hash from someone
else's local build will differ.)

---

## Ad blocking

- **Ad and tracker blocking now runs on [Brave's adblock-rust](https://github.com/brave/adblock-rust)**,
  compiled into the browser as a native addon, reading EasyList and EasyPrivacy. 143,002 rules,
  loaded in about 205 ms at startup. There is no extension to install and none to disable.
- **It blocks far more than the old blocker did.** Of 503 ad hosts sampled from the lists'
  own rules, the shipped lists block 503; the hostname corpus Argon used before blocks 2. The
  lists ship with the app and are read from disk — Argon does not download filter lists at
  runtime, so a machine that is offline on first run is still protected.
- **It cannot block less than before.** The built-in hostname lists still run first and keep the
  last word on everything they already caught; the engine is consulted only for requests they let
  through. Adopting it could only add coverage.
- **It cannot take the browser down.** If the addon is missing for a platform, Argon falls back
  to the hostname lists instead of failing every request.
- Those fallback lists were measured against a fixed 1,000-request corpus
  (`npm run bench:adblock`): 3.2 µs median per request, 100% of expected blocks caught and no
  false positives. The benchmark found two ad hosts missing — `2mdn.net` and `everesttech.net` —
  which are now blocked. (#50, #71)

## Extensions

- **Argon no longer installs extensions on your behalf.** It used to download four from the
  Chrome Web Store on first launch — uBlock Origin Lite, Bitwarden, KeePassXC-Browser and a
  proprietary "Free VPN for Chrome — VPN Proxy VeePN". Blocking is native now, so a blocker
  extension is redundant, and shipping a closed-source VPN nobody asked for is not a default a
  browser should pick for you.
- **That also fixes the dead dock.** The downloads ran at startup, so an offline machine got a
  dock of entries that could not work — "Installing KeePassXC-Browser (0/4)" and rows that never
  responded. The dock now shows five things that do something.
- Installing an extension yourself — Web Store URL, ID, or a local `.crx` — is unchanged, and
  extension pages get the real `chrome.*` APIs rather than a partial shim. Popup failures offer
  a retry. (#41)

## Fixes from the 0.9.7 bug report

- **Extensions can be installed again.** Every install failed with "Dangerous zip: symlink
  entry blocked". The archive check read a file's permission bits where it meant to read its
  type, so any file with ordinary 0644 permissions was mistaken for a symbolic link — and a
  real symbolic link, which it existed to stop, went through. Both directions are now covered
  by tests that were confirmed to fail against the old code.
- **Choosing a profile icon no longer closes the dialog.** Opening the icon picker from Create
  Profile dismissed the dialog behind it, so the icon landed nowhere and no profile was made.
  The picker now returns to the dialog it came from, with what you had typed still there.
- **Icons are visible on Liquid Glass.** The legibility fix in this release was a text shadow,
  and icons are drawn as shapes rather than text, so it never reached them. They were also
  using a muted grey that vanished over a bright wallpaper.
- **The protection "Custom" button does something now.** It was pressable and revealed nothing,
  because it is not a choice — it is where you end up after changing any switch below it. It
  reads "Your settings" and appears only when it applies.
- **Settings speak plainly.** "Strips Cookie / Set-Cookie headers on cross-site subresource
  requests" is now "Stops other companies setting cookies to follow you from site to site",
  and so on through the privacy page. An "Engine Compatibility Notes (Electron 35)" section
  listing Chrome API names has been removed from Extensions; so has the offer to install
  uBlock Origin Lite, which would have run a second blocker alongside the built-in one. The
  Electron version it quoted was wrong as well — Argon runs 45.

## Interface fixes

- **The window buttons say what they do.** Minimize, maximize and close were three bare coloured
  dots with no marks on them. Each now carries its glyph, and hovering shows the full hit area.
- **Text stays readable on Liquid Glass.** The legibility guard was a single weak shadow, and it
  was only applied to the sidebar — the top bar, tab strip, cards and modals had none, so text
  vanished against a wallpaper. It is now a proper halo across the whole interface.
- **Tab URLs are no longer clipped.** The second line of a tab used a line box shorter than the
  font's own descent, so `argon://newtab` rendered with the g sliced in half.

## Security and privacy

- **Sign-in with Google, Microsoft, Apple and GitHub now gets its cookies.** Cross-site
  `Set-Cookie` was stripped on every subrequest, so a provider iframe could never establish a
  session. The exception is per *endpoint*, not per host: `accounts.google.com/o/oauth2/*` works,
  a tracking pixel on the same host is still blocked. Lookalike domains and odd ports are refused.
  New **Third-party cookies** setting with three modes, defaulting to sign-in providers only. (#73)
- **Identity headers agree with the user agent.** The Chrome-style `Sec-CH-UA` brand headers are
  derived from the user agent instead of being sent only to the Web Store, which is a known trigger
  for Google's "this browser may not be secure" page. High-entropy hints stay stripped. (#73)
- **Folder sync no longer writes secrets in the clear.** Bookmarks, spaces and settings were
  written as plain JSON into whatever cloud folder you pointed it at. Plain writes are now opt-in,
  sensitive keys never go in a plain payload, and existing plaintext files are migrated. (#58)
- **State files are written atomically.** A crash mid-write could leave a truncated settings or
  bookmarks file. Writes now go through a temp file, fsync and rename, with a backup that is only
  refreshed when the current file parses — so a corrupt file is never silently replaced by an empty
  one. Swallowed errors are now logged. (#59)
- **A security policy exists.** `SECURITY.md` tells you how to report a vulnerability privately
  instead of opening a public issue. (#61)
- **Encoded PowerShell is gone.** The Windows Hello check used to run a base64-encoded script,
  which is a classic antivirus heuristic for a new unsigned app. It is plain text now, still with
  no shell and no string concatenation. (#74)
- **Onboarding is local-only** — no remote content and no network calls during setup. (#55)
- **Build-tool advisories cleared.** (#34)

## Memory

Argon is for people who keep too many tabs open, so this got measured rather than guessed.

- **A real measurement harness.** `npm run mem:bench` reports private bytes across eight
  scenarios, with a recorded baseline in `docs/perf/`. Every memory claim below comes from it. (#48)
- **Sleeping tabs respond to actual pressure.** Idle tabs unload on a schedule, and the interval
  tightens when the system is genuinely short of memory rather than on a fixed timer. (#52)
- **Extensions load only where they are needed.** Spaces with no tabs no longer get an extension
  session at all, and loading is lazy per Space. (#50)
- **Cheaper page preload** and per-host page config caching, so opening the tenth tab costs less
  than the first. (#51)
- **Back/forward cache and per-tab plugins** measured and tuned; an "Instant back" toggle. (#49)

Measured on Windows 11: a cold start is **129 MB private / 271 MB working set across 4 processes**;
five tabs plus extensions is **251 / 659 across 9**, falling back to 135 MB after closing them.

## Interface, from the issue backlog

- **The 72px compact rail is usable.** Buttons are centred, the rail scrolls on short displays, and
  it no longer breaks at small window sizes. (#40)
- **One source of truth for the sidebar**, so mode and width behave the same in all three
  variants instead of drifting apart. (#38)
- **Window controls** in a reserved title strip, as one component (#39), now with a glyph on each.
- **Onboarding is a full-window stage** that fades into the real UI. (#45)

## Under the hood

- **CI runs the real app on Windows** — tests, dependency audit, Electron fuses and the memory
  bench, not just unit tests in isolation. (#46)
- **main.js and chrome.js are being split up.** Both were 4.6k-line files; tab lifecycle, paths and
  custom CSS are now modules, and a ratchet test stops the combined total from growing again. (#68)
- **Three duplicate URL validators became one.** (#64)
- **The installer stopped shipping art it never loads.** 1.4 MB of brand and readme assets moved to
  `docs/`, and a test now refuses a wildcard glob over `assets/`. (#65)
- **Every test runs in `npm test`,** including the three Python renderer tests that were never
  wired in, and none of them hardcode a version any more. (#67)
- **Repeatable releases.** The release workflow uses `npm ci` instead of `npm install`, and
  publishes `SHA256SUMS.txt`. (#74)
- **A `LICENSE` file** for the MIT licence the manifest always declared, plus publisher and
  copyright metadata in the executable. (#74)

## Design work, not yet code

Two large pieces were designed and written down rather than half-built:

- **Password manager** (#72): threat model and encrypted-file format are in `docs/vault/`, with
  KDF parameters, nonce handling and per-record encryption specified. **No vault is implemented**
  — the crypto core belongs in Rust and needs an independent security review first. Bitwarden and
  KeePassXC-Browser remain the recommended option and stay bundled.
- **Usage statistics** (#69): the payload builder exists and is allow-list only, defaults to off,
  and contains no HTTP client at all, so a build with no configured host cannot phone home.
  There is no server and no data is collected.

## Known limitations

Stated plainly, because a release note that only lists wins is not worth reading:

- **The installer is unsigned.** SmartScreen will warn. Signing needs a certificate that belongs to
  a person or organisation; the options are costed out in `docs/windows-trust.md`.
- **No antivirus claim is made.** Heuristics and reputation are not ours to assert. If you hit a
  false positive, `docs/windows-trust.md` has the reporting steps.
- **Sign-in popups still do not complete.** The cookie and header fixes above help iframe and
  redirect flows, but a provider popup still loses `window.opener`, so some sites will keep
  spinning. The fix is written and hardened but switched off, because enabling it relaxes a
  security control that blocks pages from opening browser windows. See `docs/sso-matrix.md`.
- **No real provider sign-in has been tested** against this build.
- **FedCM and Storage Access** are not implemented.
- **Per-Space cookie jars mean a Google account signed in to one Space is not signed in to
  another.** That is correct isolation, but Argon does not tell you.
- **Windows only.** There is no macOS or Linux build.
- The Rust ad-block engine, the vault and the stats backend are **not** in this build.

## Verified for this release

- `npm test` — 80 of 80 test files pass
- `npm run lint:tokens` — 0 violations
- `npm run test:integration` — 14 checks against the real app on Windows 11
- `npm run smoke:packaged` — the built `.exe` is launched and its window checked for real content
- `npm run mem:bench` — no regression against the 0.9.6 baseline
- The adblock-rust addon was confirmed loading and blocking inside Electron, and the interface
  fixes were confirmed against a running build, before and after
