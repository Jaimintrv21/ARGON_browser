"use strict";
// Issue #72: Argon's own password manager, with the crypto core in Rust.
//
// Phase 1 onwards cannot be done in this repository right now: there is no Rust toolchain
// configured here, and Phase 5 requires an independent security review by a person, which is a
// gate no amount of code satisfies. Phase 0 - the threat model and the file format - is the part
// the issue itself says comes before any code, so that is what exists.
//
// This test guards the two things that matter while the rest is unbuilt: the design documents
// stay honest about what does not exist, and nobody ships an unreviewed vault in the meantime.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));

// ── Phase 0 deliverables ─────────────────────────────────────────────────
const threat = read("docs/vault/THREAT_MODEL.md");
const format = read("docs/vault/FORMAT.md");

for (const heading of ["Assets", "Attackers", "Out of scope", "Unlock model"]) {
  assert.ok(new RegExp("#+ *" + heading, "i").test(threat), "THREAT_MODEL.md needs a section: " + heading);
}
// Every attacker the issue lists has to be answered, not just named.
for (const attacker of ["malware", "malicious page", "phishing", "stolen laptop", "cloud"]) {
  assert.ok(new RegExp(attacker, "i").test(threat), "THREAT_MODEL.md must cover: " + attacker);
}

for (const heading of ["Version", "Key derivation", "Nonce", "Record", "Changing the master password"]) {
  assert.ok(new RegExp("#+ *" + heading, "i").test(format), "FORMAT.md needs a section: " + heading);
}
// The parameters have to be written down, or "Argon2id" is decoration.
assert.match(format, /Argon2id/, "the KDF must be named");
assert.match(format, /\bm\b[^\n]*\d|memory[^\n]*\d/i, "Argon2id memory cost must be recorded");
assert.match(format, /XChaCha20-Poly1305|AES-256-GCM/, "the AEAD must be named");
assert.match(format, /\b(24|12)[- ]byte|192[- ]bit/i, "nonce length must be recorded");

// ── the documents must not describe this as built or reviewed ────────────
for (const [name, body] of [["THREAT_MODEL.md", threat], ["FORMAT.md", format]]) {
  // The lookbehind lets the docs say "nothing has been reviewed" while still catching a claim
  // that it has been.
  for (const overclaim of [/(?<!nothing |not |never )has been (?:independently )?(?:audited|reviewed)/i,
                           /(?<!not )is secure\b/i,
                           /unbreakable/i, /quantum[- ]proof/i, /cannot be (?:broken|cracked)/i,
                           /production[- ]ready/i]) {
    assert.ok(!overclaim.test(body), name + " overclaims: " + overclaim);
  }
  assert.ok(/\b(design|proposed|not implemented|not built|no code)\b/i.test(body),
    name + " must say plainly that this is a design, not a shipped vault");
}
// "Quantum" has to be handled the way the issue asks, not as marketing.
assert.ok(/post-quantum|quantum-safe/i.test(threat) || /post-quantum|quantum-safe/i.test(format),
  "the post-quantum position must be stated");
assert.ok(/key distribution|physics|hardware/i.test(threat + format),
  "the docs must explain that quantum key distribution is not a browser feature");

// ── nothing may ship a vault before the gates are met ────────────────────
// A JavaScript vault would be an unreviewed crypto implementation handling real passwords, which
// is exactly what the issue's review gate exists to prevent. If one appears, this fails.
const srcFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = dir + "/" + e.name;
    if (e.isDirectory()) walk(rel);
    else if (/\.js$/.test(e.name)) srcFiles.push(rel);
  }
})("src");
// These already encrypt things, for sync and handoff, and predate #72. A NEW file reaching for a
// cipher, or any file named for the vault, is what this is watching for. Matching on the words
// "vault" or "scrypt" alone is useless: chrome.js says both in UI copy about Bitwarden.
// biometrics.js is here because the passphrase fallback it hashes with scrypt predates #72 and
// is the OS-auth fallback, not a credential store.
const CIPHER_OK = ["src/services/e2ee-sync.js", "src/services/handoff.js", "src/services/biometrics.js"];
for (const rel of srcFiles) {
  const body = read(rel);
  assert.ok(!/vault/i.test(path.basename(rel)),
    rel + " is named for the vault; #72 requires the Rust core and an independent review first");
  if (CIPHER_OK.includes(rel)) continue;
  for (const call of [/createCipheriv\(/, /createDecipheriv\(/, /scryptSync\(/, /pbkdf2(?:Sync)?\(/]) {
    assert.ok(!call.test(body),
      rel + " introduces " + call + " outside the reviewed files; a vault crypto core belongs in Rust (#72)");
  }
}

// This used to require Bitwarden and KeePassXC to stay in the auto-install list until Argon has
// a vault of its own (Phase 5). That list is gone: nothing is installed behind the user's back
// any more, because the downloads happened at runtime and left offline machines with a dock of
// entries that could not work.
//
// The property worth protecting was never "these two names appear in a source file" - it was
// that Argon must not drop the user's way of managing passwords while implying it has a native
// replacement. So that is what is checked now: no vault claim, and a working way to install a
// password manager yourself.
const extMgr = read("src/services/extensions-manager.js");
assert.ok(/PREINSTALLED_EXTENSIONS = Object\.freeze\(\[\]\)/.test(extMgr),
  "nothing may be auto-installed from the Web Store on first launch");
const mainSrc = read("src/main.js");
assert.ok(/stageCrxFile|installExtensionFromStore|openChromeWebStore/.test(mainSrc),
  "removing the auto-install list must leave a way to install a password manager by hand");

// A half-committed crate is worse than none: if native/argon-vault appears it must be real.
if (exists("native/argon-vault")) {
  assert.ok(exists("native/argon-vault/Cargo.toml"), "the crate needs a Cargo.toml");
  assert.ok(exists("native/argon-vault/Cargo.lock"), "the crate must pin its dependencies");
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /cargo (clippy|test)/, "a committed crate must be built and tested in CI");
}

// ── the blockers must be recorded where the next person will see them ────
assert.match(format + threat, /Rust/, "the docs must say the core belongs in Rust");
assert.ok(/independent security review/i.test(threat), "the review gate must be recorded in the threat model");

console.log("SEC-72 vault design checks passed");
