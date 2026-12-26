"use strict";
// REG (#56): properties the security audit found acceptable. One named check per bullet.
const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");
const sync = require("../src/services/e2ee-sync");
const handoff = require("../src/services/handoff");
const mcp = require("../src/services/mcp-server");

const src = path.join(__dirname, "..", "src");
const read = f => fs.readFileSync(path.join(src, f), "utf8");
const main = read("main.js");
const sources = fs.readdirSync(src, { recursive: true }).filter(f => /\.c?js$/.test(f));
const slice = (from, to) => { const a = main.indexOf(from); assert.ok(a >= 0, "missing " + from); return main.slice(a, main.indexOf(to, a)); };

const checks = {
  "views keep sandbox and isolation on"() {
    const blocks = main.match(/webPreferences: \{[^}]*\}/g);
    assert.ok(blocks.length >= 6);
    for (const b of blocks) assert.match(b, /sandbox: true/, b);
    for (const f of sources) {
      assert.doesNotMatch(read(f), /sandbox: false|contextIsolation: false|nodeIntegration\w*: true|webSecurity: false|webviewTag: true|allowRunningInsecureContent: true/, f);
    }
  },
  "window.open allows only http(s) and never opens a window"() {
    const handlers = main.split("setWindowOpenHandler(").slice(1).map(s => s.split("\n").slice(0, 4).join("\n"));
    assert.ok(handlers.length >= 3);
    for (const h of handlers) {
      assert.match(h, /action: "deny"/);
      assert.doesNotMatch(h, /action: "allow"/);
      if (/createTab|loadURL/.test(h)) assert.match(h, /\/\^https\?:\/i\.test\(/);
    }
  },
  "child processes use execFile with argument arrays"() {
    for (const f of sources) {
      const code = read(f);
      assert.doesNotMatch(code, /shell:\s*true|\bexecSync\b|\bspawn(Sync)?\(|\{[^}]*\bexec\b[^}]*\}\s*=\s*require\(["'](node:)?child_process/, f);
      for (const m of code.matchAll(/\bexecFile\(([^,]+),\s*([^,]+),/g)) assert.match(m[2].trim(), /^(\[|args$)/, f + ": " + m[0]);
    }
  },
  "MCP is loopback only with hashed tokens compared in constant time"() {
    const server = read("services/mcp-server.js");
    assert.match(server, /server\.listen\(this\.port, "127\.0\.0\.1"/);
    assert.match(server, /timingSafeEqual/);
    assert.match(server, /if \(req\.headers\.origin\)/);
    assert.strictEqual(mcp.isLoopbackHostHeader("127.0.0.1:47831", 47831), true);
    for (const h of ["evil.example", "127.0.0.1.evil.example:47831", "192.168.1.2:47831", ""]) assert.strictEqual(mcp.isLoopbackHostHeader(h, 47831), false, h);
    assert.strictEqual(mcp.hashToken("t"), crypto.createHash("sha256").update("t").digest("hex"));
  },
  "E2EE sync is AES-256-GCM with HKDF and random IVs, and detects tampering"() {
    const code = read("services/e2ee-sync.js");
    assert.match(code, /aes-256-gcm/);
    assert.match(code, /hkdfSync/);
    const masterKey = sync.generateMasterKey();
    const device = sync.generateDeviceIdentity("a");
    const make = () => sync.encryptSyncEnvelope({ masterKey, device, category: "bookmarks", seq: 1, data: [] });
    const env = make();
    assert.notStrictEqual(env.iv, make().iv);
    assert.strictEqual(sync.decryptSyncEnvelope(env, masterKey, [device]).ok, true);
    assert.strictEqual(sync.decryptSyncEnvelope({ ...env, seq: 2 }, masterKey, [device]).ok, false);
  },
  "handoff rejects replayed messages"() {
    const a = handoff.generateHandoffIdentity("a"), b = handoff.generateHandoffIdentity("b");
    const env = handoff.encryptHandoffEnvelope(a, b, { url: "https://example.com/" });
    assert.notStrictEqual(env.iv, handoff.encryptHandoffEnvelope(a, b, { url: "https://example.com/" }).iv);
    const seen = new Set();
    assert.strictEqual(handoff.decryptHandoffEnvelope(env, b, [a], seen).ok, true);
    assert.strictEqual(handoff.decryptHandoffEnvelope(env, b, [a], seen).ok, false);
  },
  "sync keys are refused without safeStorage"() {
    assert.match(main, /localMskWrapped\.enc !== "safeStorage" \|\| localPrivateKeyWrapped\.enc !== "safeStorage"\) \{\s*return \{ ok: false/);
  },
  "private tabs use a non-persistent partition"() {
    const getPartition = new Function("state", "session", "configureSession", "sanitizeProfileId", "currentProfileId",
      "let privatePartition = '', privateGeneration = 0;\n" + slice("function getPartition(", "function extractUnreadCount(") + "return getPartition;")(
      { spaces: [] }, { fromPartition: () => ({}) }, () => {}, x => x, "default");
    assert.doesNotMatch(getPartition("s1", true), /^persist:/);
    assert.match(getPartition("s1", false), /^persist:/);
  },
  "shipped dependencies have no npm advisories"() {
    let out;
    try { out = execSync("npm audit --omit=dev --json", { cwd: path.join(__dirname, ".."), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
    catch (e) { out = e.stdout; }
    const total = JSON.parse(out || "{}").metadata?.vulnerabilities?.total;
    if (total === undefined) return console.log("  NOT CHECKED: npm registry unreachable");
    assert.strictEqual(total, 0);
  }
};

for (const [name, check] of Object.entries(checks)) {
  try { check(); console.log("  ok  " + name); }
  catch (e) { console.error("  FAIL " + name + "\n" + e.message); process.exitCode = 1; }
}
