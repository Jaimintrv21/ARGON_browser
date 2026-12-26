const assert = require("node:assert/strict");
const passkeys = require("../src/services/passkeys");
const pwm = require("../src/services/password-managers");
const bio = require("../src/services/biometrics");
const tp = require("../src/services/tracking-protection");
const sync = require("../src/services/e2ee-sync");
const mcp = require("../src/services/mcp-server");
const handoff = require("../src/services/handoff");

console.log("\n=== Argon Browser v0.7.0 Phase 3 Service & Security Tests ===\n");

// 1. Passkeys
assert.equal(passkeys.validateRpOrigin("https://github.com").valid, true);
assert.equal(passkeys.validateRpOrigin("http://localhost:3000").valid, true);
assert.equal(passkeys.validateRpOrigin("http://insecure.example.com").valid, false);
assert.equal(passkeys.isFidoDevice({ deviceType: "hid", device: { collections: [{ usagePage: 0xf1d0 }] } }), true);
assert.equal(passkeys.isFidoDevice({ deviceType: "hid", device: { collections: [{ usagePage: 0x01 }] } }), false);
const pkSvc = new passkeys.PasskeyService();
pkSvc.recordEvent({ type: "fido-device-check", rpId: "github.com", deviceType: "hid", allowed: true });
assert.equal(pkSvc.getStatus({}, []).recentEvents.length, 1);
console.log("  [PASS] Feature 1: Passkeys origin validation, FIDO HID filter & diagnostics");

// 2. Password Managers
const validManifest = {
  name: pwm.KNOWN_PROVIDERS.keepassxc.nativeHostName,
  type: "stdio",
  path: "/usr/bin/keepassxc-proxy",
  allowed_origins: [`chrome-extension://${pwm.KNOWN_PROVIDERS.keepassxc.storeId}/`]
};
assert.equal(pwm.validateNativeHostManifest(validManifest, validManifest.name, pwm.KNOWN_PROVIDERS.keepassxc.storeId).valid, true);
assert.equal(pwm.validateNativeHostManifest({ ...validManifest, allowed_origins: ["chrome-extension://evil/"] }, validManifest.name, pwm.KNOWN_PROVIDERS.keepassxc.storeId).valid, false);
const wire = pwm.encodeNativeMessage({ action: "test-ping" });
const decoded = pwm.decodeNativeMessage(wire, validManifest.allowed_origins[0], validManifest.allowed_origins);
assert.equal(decoded.ok, true);
assert.equal(decoded.payload.action, "test-ping");
const badOrigin = pwm.decodeNativeMessage(wire, "chrome-extension://evil/", validManifest.allowed_origins);
assert.equal(badOrigin.ok, false);
console.log("  [PASS] Feature 2: Password Manager manifest validation & native stdio framing");

// 3. Biometrics & Local Auth
const rec = bio.hashPassphrase("correct-horse-battery");
assert.equal(bio.verifyPassphrase("correct-horse-battery", rec), true);
assert.equal(bio.verifyPassphrase("wrong-passphrase", rec), false);
const authSvc = new bio.BiometricAuthService();
const authCfg = bio.sanitizeAuthSettings({ enabled: true, timeoutMinutes: 5 });
assert.equal(authSvc.requiresAuth("syncKeyExport", authCfg, 1000), true);
for (let i = 0; i < 5; i++) authSvc.unlockWithPassphrase("bad", rec, authCfg, 1000);
assert.match(authSvc.unlockWithPassphrase("correct-horse-battery", rec, authCfg, 2000).error, /Too many failed/);
assert.equal(authSvc.unlockWithPassphrase("correct-horse-battery", rec, authCfg, 35000).ok, true);
assert.equal(authSvc.requiresAuth("syncKeyExport", authCfg, 36000), false);
console.log("  [PASS] Feature 3: scrypt fallback, cooldown lockout & main-process auth gate");

// 4. Tracking Protection
const parsed = tp.parseCustomFilterList("! comment\n0.0.0.0 track.bad.example\n||ads.foo.test^\nplain.tracker.org\nnot a domain");
assert.deepEqual(parsed.domains.sort(), ["ads.foo.test", "plain.tracker.org", "track.bad.example"]);
assert.equal(parsed.ignored, 1);
assert.equal(tp.isCrossSiteRequest("https://cdn.tracker.net/a.js", "https://news.example.co.uk/story"), true);
assert.equal(tp.isCrossSiteRequest("https://api.example.co.uk/v1", "https://www.example.co.uk/app"), false);
const hdrs = { "Sec-CH-UA-Model": "Pixel", "User-Agent": "Mozilla" };
assert.equal(tp.stripHighEntropyClientHints(hdrs), true);
assert.equal("Sec-CH-UA-Model" in hdrs, false);
const pol = tp.getEffectiveSitePolicy("site.example", { trackingPreset: "strict" }, { "site.example": { fingerprinting: false } }, []);
assert.equal(pol.fingerprinting, false);
assert.equal(pol.thirdPartyCookies, true);
console.log("  [PASS] Feature 4: Filter parser, eTLD+1 cross-site check, client-hint strip & site overrides");

// 5. E2EE Sync
const msk = sync.generateMasterKey();
const recovery = sync.generateRecoveryCode();
const wrapped = sync.wrapMasterKeyWithRecovery(msk, recovery);
assert.deepEqual(sync.unwrapMasterKeyWithRecovery(wrapped, recovery), msk);
assert.throws(() => sync.unwrapMasterKeyWithRecovery(wrapped, "0000-0000-0000-0000-0000-0000-0000-0000"));
const devA = sync.generateDeviceIdentity("Laptop A");
const devB = sync.generateDeviceIdentity("Desktop B");
const env = sync.encryptSyncEnvelope({ masterKey: msk, device: devA, profileId: "default", category: "bookmarks", seq: 1, keyEpoch: 1, data: [{ title: "Argon", url: "https://example.com" }] });
const okDec = sync.decryptSyncEnvelope(env, msk, [devA, devB], 1);
assert.equal(okDec.ok, true);
assert.equal(okDec.data[0].url, "https://example.com");
const tampered = { ...env, ciphertext: Buffer.from("tampered").toString("base64") };
assert.equal(sync.decryptSyncEnvelope(tampered, msk, [devA], 1).ok, false);
assert.equal(sync.decryptSyncEnvelope(env, msk, [{ ...devA, status: "revoked" }], 1).code, "revoked");
assert.equal(sync.decryptSyncEnvelope(env, msk, [devA], 2).code, "epoch-mismatch");
assert.throws(() => sync.encryptSyncEnvelope({ masterKey: msk, device: devA, profileId: "default", category: "passwords", seq: 1, keyEpoch: 1, data: [] }));
const syncSvcInst = new sync.E2EESyncService();
const cf = syncSvcInst.detectAndMergeCategory("bookmarks", [{ url: "https://a.com" }], 2, "localHash1", { header: { deviceId: devB.deviceId, seq: 3, parentHash: "oldBase", payloadHash: "remoteHash2" }, data: [{ url: "https://b.com" }] });
assert.equal(cf.conflict, true);
console.log("  [PASS] Feature 5: AES-256-GCM + Ed25519 sync, recovery wrap, tamper/revocation/epoch/conflict checks");

// 6. Coding Agent MCP Server
const { client: roClient, plainToken } = mcp.createMcpClient("ReadOnly Agent", {});
assert.equal(roClient.permissions.read_current_tab, true);
assert.equal(roClient.permissions.navigate, false);
assert.equal(roClient.tokenHash.includes(plainToken), false);
assert.equal(mcp.isLoopbackHostHeader("127.0.0.1:47831", 47831), true);
assert.equal(mcp.isLoopbackHostHeader("evil.example.com:47831", 47831), false);
assert.equal(mcp.validateSafeWebUrl("javascript:alert(1)").ok, false);
assert.equal(mcp.validateSafeWebUrl("https://example.com").ok, true);
(async () => {
  const srv = new mcp.ArgonMcpServer({ getClients: () => [roClient], executeTool: async (name) => ({ tool: name, host: "example.com" }) });
  assert.equal(srv.authenticateRequest(`Bearer ${plainToken}`).client.id, roClient.id);
  assert.equal(srv.authenticateRequest("Bearer wrong-token-value-12345"), null);
  const denied = await srv.handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "argon_navigate", arguments: { url: "https://example.com" } } }, roClient);
  assert.equal(denied.error.code, -32001);
  const allowed = await srv.handleJsonRpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "argon_get_current_tab", arguments: {} } }, roClient);
  assert.ok(allowed.result.content[0].text.includes("argon_get_current_tab"));
  console.log("  [PASS] Feature 6: MCP loopback checks, Bearer auth, read-only default & permission enforcement");

  // 7. Cross-Device Handoff
  const idA = handoff.generateHandoffIdentity("Desk");
  const idB = handoff.generateHandoffIdentity("Phone");
  assert.equal(handoff.validateHandoffUrl("file:///etc/passwd").ok, false);
  assert.equal(handoff.validateHandoffUrl("https://argon.example/docs").ok, true);
  assert.throws(() => handoff.encryptHandoffEnvelope(idA, idB, { url: "https://secret.example", isPrivate: true }));
  const hEnv = handoff.encryptHandoffEnvelope(idA, idB, { url: "https://argon.example/docs", title: "Docs", isPrivate: false });
  const seen = new Set();
  const hDec = handoff.decryptHandoffEnvelope(hEnv, idB, [{ ...idA, status: "authorized" }], seen);
  assert.equal(hDec.ok, true);
  assert.equal(hDec.url, "https://argon.example/docs");
  assert.equal(handoff.decryptHandoffEnvelope(hEnv, idB, [{ ...idA, status: "authorized" }], seen).ok, false, "Replay must be rejected");
  assert.equal(handoff.decryptHandoffEnvelope(hEnv, idB, [{ ...idA, status: "revoked" }], new Set()).ok, false, "Revoked peer must be rejected");
  console.log("  [PASS] Feature 7: X25519+Ed25519 Handoff, private tab block, replay & revocation rejection");
  console.log("\nAll Phase 3 service & security tests passed!\n");
})().catch(e => { console.error(e); process.exitCode = 1; });
