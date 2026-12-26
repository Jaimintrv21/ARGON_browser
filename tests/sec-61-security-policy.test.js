"use strict";
// Issue #61 (SEC-26): the README asks people to report security problems privately, so the
// policy it points at has to exist, say the things a reporter needs, and point somewhere that
// works. Otherwise reporters fall back to a public issue, which is the thing to avoid.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const policy = fs.readFileSync(path.join(root, "SECURITY.md"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

// The four things the issue asks for.
for (const [what, re] of [
  ["supported versions", /##\s*Supported versions/i],
  ["how to report", /##\s*Reporting a vulnerability/i],
  ["expected response time", /##\s*Response times?/i],
  ["a disclosure policy", /##\s*Disclosure/i]
]) {
  assert.match(policy, re, "SECURITY.md must state " + what);
}

// A policy naming a version that is not the one shipping is worse than naming none, because a
// reporter cannot tell whether their build is covered.
assert.ok(policy.includes(pkg.version),
  "SECURITY.md says a supported version that is not package.json's " + pkg.version);

// The report link must point at this repository's advisory form, not a copied one.
const advisory = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/security\/advisories\/new/.exec(policy);
assert.ok(advisory, "SECURITY.md must link the private advisory form");
assert.strictEqual(advisory[1] + "/" + advisory[2], "Jaimintrv21/ARGON_browser");

// The README link has to resolve to a file that is really there.
const link = /\[[^\]]*security policy[^\]]*\]\(([^)]+)\)/i.exec(readme);
assert.ok(link, "the README must link the security policy");
assert.ok(fs.existsSync(path.join(root, link[1])), "the README's security link points at a missing file: " + link[1]);
assert.ok(!/^https?:/i.test(link[1]), "the link must be to the file in this repo, so a fork's README still works");

// Reporters must be told not to post details publicly, and not to send secrets.
assert.match(policy, /do not open a public issue/i);
assert.match(policy, /never send passwords|do not send passwords/i);

// If the advisory form is off, a reporter needs a way to ask for a private channel that is not
// "post the details publicly". GitHub's private reporting is a repo setting, so the policy
// cannot assume it is on.
assert.match(policy, /if (the )?(form|private reporting) is (unavailable|turned off|not available|off)/i,
  "SECURITY.md must say what to do when the advisory form is unavailable");

// No invented contact details. Any address here would have to be a real one the maintainer owns,
// and nothing in this repository establishes one.
const emails = (policy.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []);
assert.deepStrictEqual(emails, [], "SECURITY.md must not carry an email address nobody confirmed: " + emails.join(", "));

console.log("SEC-61 security policy checks passed");
