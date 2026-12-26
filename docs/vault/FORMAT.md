# Argon vault — file format

**Status: design, not implemented. No code exists, and no security review has happened.**
Issue #72 Phase 0. The core belongs in Rust (`native/argon-vault`, not yet created); this
document is what that crate has to implement, written first so the review has something to review.

Read [`THREAT_MODEL.md`](THREAT_MODEL.md) first — it says what this format is defending against
and, just as importantly, what it is not.

## Version

The file begins with a magic string and a format version, both outside the encryption, both
authenticated as associated data:

```
magic:   "ARGONVLT"        8 bytes, ASCII
version: u16 little-endian  currently 1
```

Rules the parser must follow:

- An unknown **higher** version is refused with "this vault was written by a newer Argon". It is
  never opened on a best-effort basis.
- A **lower** version is migrated forward on open, and only after the backup copy is written.
- The version is covered by the AEAD's associated data, so a downgrade from 2 to 1 fails
  authentication rather than silently parsing as the older layout. A downgrade test is required.
- The parser must reject a truncated file, an oversized file, and a file whose declared lengths
  do not match its actual size, before allocating anything from those lengths.

## Key derivation

Argon2id, parameters stored per file in the header so they can be raised later without breaking
old vaults:

| Parameter | Value | Note |
|---|---|---|
| algorithm | Argon2id | not Argon2i, not Argon2d |
| memory cost (m) | 65536 KiB (64 MiB) | tune on real hardware before Phase 1 closes and record the measurement |
| time cost (t) | 3 | |
| parallelism (p) | 1 | deterministic across machines |
| salt | 16 bytes from the OS CSPRNG | unique per file, regenerated when the password changes |
| output | 32 bytes | the key-wrapping key, never the record key |

The stored parameters are read, then **checked against a minimum** before use. A file claiming
m=8, t=1 must be refused, or an attacker who can write the file can downgrade the KDF to nothing.

The master password itself is never stored, never hashed into the file for "verification", and
never compared directly. Whether the password was right is answered by the AEAD tag on the
wrapped key failing or not, with a fixed-floor delay around the attempt.

## Nonce

XChaCha20-Poly1305, chosen over AES-256-GCM specifically for its nonce size:

- **24-byte (192-bit) nonces**, drawn from the OS CSPRNG for every single encryption.
- At 192 bits, random nonces do not collide in practice, which matters here because the threat
  model includes someone holding many versions of the same file out of a synced folder. A 96-bit
  GCM nonce with a counter would need the counter to survive every copy, restore and crash; this
  design must not depend on that.
- A nonce is **never** derived from a record id, a timestamp, or a counter in the file.
- Each record gets its own nonce. Rewriting a record generates a new one.
- If AES-256-GCM is used instead on some platform, the nonce must be derived per record through a
  KDF from a random 32-byte file nonce, never a bare counter. Document it if that ever happens.

## Record

Each credential is encrypted on its own, so one corrupt record does not lose the vault and so an
entry can be rewritten without touching the rest.

```
record_id   16 bytes, random, stable for the entry's life
nonce       24 bytes
ciphertext  variable
tag         16 bytes
```

The plaintext inside is the whole entry — origin, username, password, TOTP seed, notes, timestamps
— so **entry metadata is encrypted too**. A reader of the file must not be able to list which
sites the user has accounts on; the threat model explains why that matters.

Associated data for every record: `magic || version || record_id || kdf_params`. That binds a
record to this file and this version, so a record cannot be lifted into another vault or replayed
after a downgrade.

Record keys come from the vault key by HKDF with the record id as info, so the vault key itself
never encrypts anything directly.

## Changing the master password

Re-wraps the vault key. It does not re-encrypt records:

1. Derive a new key-wrapping key from the new password with a **fresh salt**.
2. Wrap the existing vault key under it.
3. Write the new file atomically, then drop the old wrapping.

Consequences that must be stated in the UI, not buried here: an attacker holding a copy of the old
file and the old password can still read the records that were in it. A password change protects
new and rewritten data; it is not a revocation. To genuinely rotate, every record must be rewritten
under a new vault key, which is a separate, slower operation and should be offered as one.

## Storage

- Atomic writes with a backup copy, through the helper added for #59
  (`src/lib/atomic-json.js` — tmp, fsync, `.bak`, rename). The backup is only refreshed when the
  current file parses, and an unparseable file is never deleted.
- A file lock, so two Argon windows cannot write at once.
- Corruption recovery: if the current file fails to authenticate, fall back to the backup and tell
  the user, rather than starting an empty vault over the top of it.
- The vault file is never written to a plain sync folder. `src/lib/sync-policy.js` already treats
  that class of data as never-plain, and the vault must be added to `NEVER_PLAIN` when it exists.

## Memory hygiene

- `zeroize` on drop for the master password, the wrapping key, the vault key and every record key.
- No secret crosses into the renderer except the single value being filled, and not before the
  user gesture that asked for it.
- Load the native module in the main process only, never from a page, and fall back to
  "vault unavailable" rather than crashing when it will not load.

## Not decided here

- Final Argon2id parameters — the table above is a starting point and must be tuned on real
  hardware, with the measurement recorded, before Phase 1 closes.
- Importer formats (Bitwarden JSON, KeePass KDBX, CSV). Each needs its own fuzz target; the CSV
  path in particular is where other managers have had parser bugs.
- Whether a post-quantum KEM is needed. Under this design: no. It becomes a question only if
  device-to-device sync is added, and that is not part of this format.
