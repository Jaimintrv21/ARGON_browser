# Windows warnings: what we fixed, what is still open

Issue #74. Argon's installer is **not signed**, so Windows SmartScreen will still warn about it.
Nothing in this document changes that, and nothing here promises a clean run on any machine —
antivirus products use heuristics and reputation, and no project can guarantee it will not be
flagged. What follows is the list of reasons we control, and which of them are dealt with.

## Fixed in the repository

**Encoded PowerShell is gone.** `src/services/biometrics.js` used to base64 the Windows Hello
availability script and pass it as `-EncodedCommand`. Encoded PowerShell launched by a new,
unsigned app is one of the better-known heuristic triggers, and there was no reason for it: the
script is a fixed availability check with nothing secret in it. It now goes as plain `-Command`
text through `execFile`'s argument array, so there is still no shell and still nothing built by
string concatenation. `-Command` is not subject to the execution policy, so nothing is bypassed.

**Publisher identity is set.** `package.json` now carries `author` and `build.copyright`, so the
built executable has a publisher, a copyright field and a description instead of blanks. A
`LICENSE` file ships with the source, matching the MIT licence the manifest already declared.

> The name currently used is "ARGON Browser contributors". That is a placeholder chosen because
> the repository names no copyright holder anywhere, and inventing a person or a company would be
> worse. **It must be replaced with the real publisher name before signing, and it has to match
> the certificate.** That name is the owner's to choose.

**The release is repeatable.** `.github/workflows/release.yml` used `npm install`, which can
resolve a different dependency tree than the lock file pins. It now uses `npm ci`.

**Checksums are published.** The release workflow writes `SHA256SUMS.txt` and uploads it with the
installer, so a user can check the file they downloaded is the one the workflow built. This is not
a signature: it proves nothing about who built it, only that the file was not corrupted or
swapped. A `tests/rel-74-smartscreen.test.js` gate keeps these in place.

**No packer, no obfuscation.** There never was one, and a test now fails if a packer or obfuscator
appears in the dependencies or the build scripts. Packing is the single fastest way to look like
malware; do not add one, ever.

## Still open — these need the owner

**Signing.** This is the main cause of the warning and it cannot be done from the repository: it
needs a certificate or a signing account that belongs to a person or organisation. The options,
cheapest first:

| Route | Cost | Notes |
|---|---|---|
| SignPath Foundation | free for OSS | you apply, then sign in GitHub Actions |
| Azure Trusted Signing | low monthly | check country and account-type availability |
| OV / EV certificate from a CA | higher | key must live on hardware or a cloud HSM since 2023 |
| Microsoft Store (MSIX) | small one-time fee | Microsoft signs it; no SmartScreen warning; Store rules apply |

Check Microsoft's current guidance when you pick: the rules around reputation and EV certificates
have changed more than once. Expect fewer warnings as soon as a signed build ships, not
necessarily zero on day one — SmartScreen also builds reputation from download volume.

**Publisher name.** See the note above. It must match whatever the certificate says.

**Who holds the signing account and its secrets.** A human step. Do not put a certificate,
password or signing token in this repository, in CI without a secret store, or in a chat.

**Native modules.** `@napi-rs/canvas-win32-x64-msvc` ships as loose `.node` files outside the asar
archive, which gets scanned more strictly. Not changed here; worth looking at when signing, since
the signature should cover them.

**Run-time downloads.** Argon downloads and unpacks CRX extension packages at run time. That is
download-and-run behaviour, another heuristic trigger. It is already size-capped and
hash-checked (see #41 and the zip guards in `src/main.js`), but it should be documented for
anyone reviewing a detection.

**VirusTotal.** No report has been run. Doing it needs a built installer uploaded to a third
party, which is the owner's call — uploading a build publishes it to every engine on that service.

## If a false positive appears

1. Keep the exact file and its SHA-256 from `SHA256SUMS.txt`.
2. Submit it to the vendor as a false positive — Microsoft's form is at
   `microsoft.com/wdsi/filesubmission`, and most other vendors have an equivalent.
3. Record the detection name and the date in the release's issue so the next person has the
   history. Do not change the build to dodge a detection; find out what was matched.
