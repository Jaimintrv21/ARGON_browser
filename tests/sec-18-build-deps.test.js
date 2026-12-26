"use strict";
// SEC-18: no locked build-tool version may sit inside a known advisory range, and an
// override may only cross a consumer's major when that is unavoidable and recorded here.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const lock = require("../package-lock.json");
const { overrides } = require("../package.json");

const cmp = (a, b) => {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
};
const between = (v, lo, hi) => cmp(v, lo) >= 0 && cmp(v, hi) < 0;

// name -> is this version vulnerable? Upper bound exclusive.
const VULNERABLE = {
  tar: v => cmp(v, "8.0.2") < 0,                 // symlink and PAX extraction escapes
  minimatch: v => between(v, "7.0.0", "11.0.8"), // escape() mismatch, globparts DoS
  semver: v => between(v, "7.0.0", "7.8.6")      // ReDoS in range parsing
};
const endsWithName = (p, n) => p.endsWith("node_modules/" + n);

const vulnerable = Object.entries(lock.packages)
  .flatMap(([p, meta]) => Object.keys(VULNERABLE)
    .filter(n => endsWithName(p, n) && VULNERABLE[n](meta.version))
    .map(() => p + "@" + meta.version));
assert.deepStrictEqual(vulnerable, [], "locked copy inside an advisory range");

/** The version Node would load for `name` when required from `from`. */
function resolveFrom(from, name) {
  const parts = from ? from.replace(/^node_modules\//, "").split("/node_modules/") : [];
  for (let i = parts.length; i >= 0; i--) {
    const prefix = parts.slice(0, i).join("/node_modules/");
    const at = lock.packages["node_modules/" + (prefix ? prefix + "/node_modules/" : "") + name];
    if (at) return at.version;
  }
  return null;
}

// Unavoidable major jumps. Every tar 7.x is inside the advisory range, and no node-gyp 12.x
// was written against tar 8. Both consumers are exercised below or use node-gyp only as a CLI.
const ACCEPTED = new Set([
  "node_modules/app-builder-lib wants tar@^7.5.7 but gets 8",
  "node_modules/@electron/rebuild wants node-gyp@^12.2.0 but gets 13"
]);
// An override key written as "name@range" only moves edges that already asked for that range.
const scoped = new Set(Object.keys(overrides || {}).filter(k => k.lastIndexOf("@") > 0));
const targets = new Set(Object.keys(overrides || {}).map(k => k.slice(0, k.lastIndexOf("@") > 0 ? k.lastIndexOf("@") : undefined)));

const broken = [];
for (const [from, meta] of Object.entries(lock.packages)) {
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const [name, range] of Object.entries(meta[field] || {})) {
      if (!targets.has(name) || scoped.has(name + "@" + range)) continue;
      const got = resolveFrom(from, name);
      if (!got || !/^[\^~]\d/.test(range)) continue;
      const keep = range[0] === "^" ? 1 : 2; // ^ pins the major, ~ also the minor
      const head = v => v.split(".").slice(0, keep).join(".");
      if (head(got) === head(range.slice(1))) continue;
      if (ACCEPTED.has(`${from} wants ${name}@${range} but gets ${got.split(".")[0]}`)) continue;
      broken.push(`${from || "ROOT"} wants ${name}@${range} but gets ${got}`);
    }
  }
}
assert.deepStrictEqual(broken, [], "override crossed a major or minor the consumer was not written for");

// The tar calls app-builder-lib and node-gyp make must work on the locked major.
const tar = require("tar");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "argon-sec18-"));
const out = name => { const p = path.join(dir, name); fs.mkdirSync(p); return p; };

(async () => {
  fs.mkdirSync(path.join(dir, "in", "pkg", "sub"), { recursive: true });
  fs.writeFileSync(path.join(dir, "in", "pkg", "keep.txt"), "keep");
  fs.writeFileSync(path.join(dir, "in", "pkg", "sub", "drop.bin"), "drop");
  const file = path.join(dir, "a.tgz");
  const warnings = [];
  const onwarn = (code, message) => warnings.push(message);

  // app-builder-lib: out/targets/archive.js and out/util/electronGet.js
  await tar.create({ file, cwd: path.join(dir, "in"), gzip: true }, ["pkg"]);
  const plain = out("plain");
  await tar.extract({ file, cwd: plain, strip: 1 });
  assert.strictEqual(fs.readFileSync(path.join(plain, "keep.txt"), "utf8"), "keep", "strip: 1");

  // node-gyp: lib/install.js, the file form and the input-iterator form
  const filtered = out("filtered");
  await tar.extract({ file, cwd: filtered, strip: 1, onwarn, filter: p => !p.endsWith(".bin") });
  assert.ok(fs.existsSync(path.join(filtered, "keep.txt")), "filter kept the wrong file");
  assert.ok(!fs.existsSync(path.join(filtered, "sub", "drop.bin")), "filter did not drop .bin");

  const piped = out("piped");
  const source = fs.createReadStream(file);
  await tar.extract({ input: source.iterator({ destroyOnReturn: false }), cwd: piped, strip: 1, onwarn, filter: () => true });
  assert.strictEqual(fs.readFileSync(path.join(piped, "keep.txt"), "utf8"), "keep", "input iterator form");

  assert.deepStrictEqual(warnings, [], "unexpected tar warnings");
  console.log("SEC-18 build dependency checks passed");
})()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
