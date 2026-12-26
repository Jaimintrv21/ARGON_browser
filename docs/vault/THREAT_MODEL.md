# Argon vault — threat model

**Status: design. No vault exists. No code has been written, nothing has been reviewed, and
Argon stores no passwords today.** Issue #72 Phase 0. Phase 1 onwards needs a Rust toolchain in
this repository, which is not set up, and Phase 5 needs an independent security review by a
person — see "Gates" at the end.

Until all of that is met, Argon keeps shipping Bitwarden and KeePassXC-Browser in its built-in
extension list. Removing them is Phase 6 and must not happen before Phase 5 is ticked.

## Assets

Ordered by what their loss costs the user.

| Asset | Where it lives | Loss means |
|---|---|---|
| Master password | the user's head, and RAM while unlocked | every credential is readable |
| Vault encryption key | RAM while unlocked only | same, until the password is changed |
| Recovery key | printed or written down by the user | same as the master password |
| Credentials (username, password, TOTP seed, notes) | the encrypted file | account takeover |
| Entry metadata (which sites the user has accounts on) | the encrypted file | a profile of the user, useful for phishing |
| Vault file itself | disk, and any folder the user syncs | offline cracking attempts |

Metadata is listed deliberately: a format that encrypts passwords but leaves a readable list of
sites still tells an attacker where to phish. The format must encrypt entry metadata too.

## Attackers

**Malware already running as the user.** It can read Argon's memory, log keystrokes and read any
file the user can. This is not defensible from inside the app, and the design must not pretend
otherwise. What it can do: keep the vault key out of memory when locked, zeroize secrets on drop,
auto-lock aggressively, and never write plaintext to disk or logs. An unlocked vault on a
compromised machine is lost.

**A malicious page.** The main attacker this design actually defends against. It must not be able
to read the vault, trigger a fill without a user gesture, or receive credentials for an origin it
does not control. Covers look-alike domains, punycode, `user@host` URLs, nested iframes, and
redirects mid-flow. Autofill matches on the full origin — scheme, host and port — and a
registrable-domain match happens only when the user explicitly chooses it for that entry.

**A phishing site.** Distinct from the above: the page is not attacking the browser, it is
attacking the user. The defence is that autofill refuses to fill an origin that does not match,
which is a real advantage over a human reading a URL bar. Save and update prompts must be drawn
in the browser UI, never in the page, and must show the full origin.

**Someone with a stolen laptop.** They have the vault file and unlimited offline attempts. The
only defence is the KDF: Argon2id with parameters recorded in `FORMAT.md`, chosen so that a weak
master password is still expensive to attack. A short master password is not recoverable from
this; the setup wizard must say so rather than accept anything.

**Someone who can read a synced cloud folder.** The vault may sit in OneDrive or Dropbox. Same
position as the stolen laptop, plus they may hold many versions over time, so nonce reuse across
versions must be impossible by construction, not by convention. The vault file is never written
to a plain sync folder (see `src/lib/sync-policy.js`, which already refuses to put secrets in a
plain payload).

**A network attacker.** Out of scope for the file format; the vault does not sync over the
network in this design.

## Out of scope

- Malware with kernel or administrator privileges.
- A hardware attacker with the machine and time (cold boot, DMA).
- A compromised Electron or Chromium itself.
- Shoulder surfing and physical observation.
- Quantum key distribution. That is physics, needs special hardware, and is not something a
  browser can do. Where this project says "quantum", it means **post-quantum (quantum-safe)
  cryptography**: symmetric encryption at 256 bits is already considered quantum-resistant, so
  the vault's own encryption needs no change. A post-quantum signature or KEM only becomes
  relevant if vault sync between devices is added later, and that is not part of this design.

## Unlock model

- **Master password**, stretched with Argon2id. Required on every cold start.
- **Windows Hello / Touch ID** may re-unlock an already-established session, never replace the
  master password on a cold start. It gates access to a key held by the OS keystore, so a
  biometric bypass cannot by itself decrypt the file.
- **Recovery key**, generated once at setup and shown for the user to write down or print. It is
  an independent wrapping of the vault key. Losing both it and the master password means the data
  is gone, and the wizard must say that in those words.
- **Auto-lock** on idle (default 15 minutes, configurable), on sleep, and on screen lock.
- **Rate limiting** on unlock attempts with backoff, and a fixed-floor comparison so a wrong
  password reveals nothing through timing.

Changing the master password re-wraps the vault key, it does not re-encrypt every record; see
`FORMAT.md`. That means an attacker who captured the old file and knew the old password still has
the old records, so a password change must be presented as "protects new data", not as a revoke.

## What must never happen

- A secret in a log, an error message, a crash dump, or telemetry. #69's telemetry is allow-list
  only and must never be given vault data, which `tests/sec-69-telemetry-optin.test.js` pins.
- A secret in the renderer for longer than the fill needs it.
- The vault reachable from a page. IPC for vault calls accepts only the browser UI window
  (the `"ui"` sender policy, SEC-03 #19), schema-checked and rate-limited.
- A fill without a user gesture.
- An unreviewed implementation shipped to users. See below.

## Gates before any of this ships

These are not negotiable and none of them is satisfiable by writing more code:

1. A Rust toolchain pinned in this repository and building `win32-x64` in CI, with
   `clippy -D warnings`, `cargo audit` and `cargo deny`. **Not set up today.**
2. Known-answer tests and published vectors for every primitive, property tests for round trips,
   and `cargo-fuzz` targets for the file parser and every importer.
3. **An independent security review by a person or firm, with findings fixed or accepted in
   writing.** Issue #72 Phase 5.
4. One beta release with the vault opt-in and no data-loss reports.

Only after all four may Bitwarden and KeePassXC-Browser be removed (Phase 6), and that goes in its
own pull request.
