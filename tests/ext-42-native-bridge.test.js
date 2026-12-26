"use strict";
// Issue #42: the KeePassXC native-messaging bridge. Framing already exists in
// password-managers.js; this is the process side - who may talk, and cleanup.
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const pm = require("../src/services/password-managers");
const nb = require("../src/services/native-bridge");

const KEE = pm.KNOWN_PROVIDERS.keepassxc.storeId;

// ── only KeePassXC-Browser may reach the proxy ────────────────────────────
assert.strictEqual(nb.isAllowedExtension(KEE), true);
for (const bad of ["", null, undefined, "nngceckbapebfimnlniiiahkandclblb", KEE.toUpperCase(), KEE + "x"]) {
  assert.strictEqual(nb.isAllowedExtension(bad), false, "must refuse " + JSON.stringify(bad));
}

// ── the proxy is found in the standard places, and the user can override ──
const have = new Set(["C:/Program Files/KeePassXC/keepassxc-proxy.exe"]);
const exists = p => have.has(p.replace(/\\/g, "/"));
assert.match(nb.resolveProxyPath({ platform: "win32", env: { ProgramFiles: "C:/Program Files" }, exists }),
  /keepassxc-proxy\.exe$/);
assert.strictEqual(nb.resolveProxyPath({ platform: "win32", env: {}, exists: () => false }), "",
  "not installed must be an empty answer, not a guess");
have.add("D:/portable/keepassxc-proxy.exe");
assert.strictEqual(nb.resolveProxyPath({ platform: "win32", env: {}, exists, userPath: "D:/portable/keepassxc-proxy.exe" }),
  "D:/portable/keepassxc-proxy.exe", "a user-set path wins");
assert.strictEqual(nb.resolveProxyPath({ platform: "win32", env: {}, exists, userPath: "D:/nope.exe" }), "",
  "a user-set path that is not there must not fall back silently");

// ── a stream of frames, including ones split across chunks ───────────────
const seen = [];
const errs = [];
const reader = nb.createFrameReader(m => seen.push(m), e => errs.push(e));
const a = pm.encodeNativeMessage({ action: "get-databasehash" });
const b = pm.encodeNativeMessage({ action: "associate", key: "k" });
reader.push(Buffer.concat([a, b]));
assert.deepStrictEqual(seen, [{ action: "get-databasehash" }, { action: "associate", key: "k" }], "two frames in one chunk");

seen.length = 0;
reader.push(a.subarray(0, 2));
assert.deepStrictEqual(seen, [], "a split header must wait");
reader.push(a.subarray(2, 6));
assert.deepStrictEqual(seen, [], "a split body must wait");
reader.push(a.subarray(6));
assert.deepStrictEqual(seen, [{ action: "get-databasehash" }], "the frame completes once the bytes arrive");
assert.deepStrictEqual(errs, []);

// A length header over the cap is refused without buffering the body.
const huge = Buffer.alloc(4);
huge.writeUInt32LE(pm.MAX_NATIVE_MSG_BYTES + 1, 0);
reader.push(huge);
assert.strictEqual(errs.length, 1, "an oversize frame must be reported");
assert.match(errs[0], /length/i);
assert.strictEqual(reader.buffered(), 0, "the reader must drop the stream, not hold the bytes");

// Rubbish JSON inside a well-formed frame is an error, not a crash.
const badJson = Buffer.concat([Buffer.alloc(4), Buffer.from("{nope", "utf8")]);
badJson.writeUInt32LE(5, 0);
const r2 = nb.createFrameReader(() => {}, e => errs.push(e));
r2.push(badJson);
assert.strictEqual(errs.length, 2);

// ── the bridge takes over a proxy the caller started ─────────────────
// src/ may not start a child process itself: the repository bans spawn in src (see the
// child-process invariant), and execFile cannot give a streaming child. So the caller
// hands one in, and everything after that is this module's job.
function fakeProxy() {
  const child = new EventEmitter();
  child.killed = false;
  child.stdin = { written: [], write(b) { this.written.push(b); return true; }, end() { this.ended = true; } };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => { child.killed = true; };
  return child;
}

// Any other extension is refused, and the caller is told so it can kill the child.
const refusedErrs = [];
const strayChild = fakeProxy();
assert.strictEqual(nb.attachNativeBridge({ extensionId: "nngceckbapebfimnlniiiahkandclblb", child: strayChild, onError: e => refusedErrs.push(e) }), null);
assert.strictEqual(refusedErrs.length, 1);
assert.match(refusedErrs[0], /only available to KeePassXC-Browser/);
assert.strictEqual(strayChild.stdout.listenerCount("data"), 0, "a refused extension must not be wired to the proxy");

// No child means a setup state, not a crash.
const missingErrs = [];
assert.strictEqual(nb.attachNativeBridge({ extensionId: KEE, child: null, onError: e => missingErrs.push(e) }), null);
assert.match(missingErrs[0], /keepassxc-proxy/i);

// The happy path: framed writes, framed reads.
const got = [];
const bridgeErrs = [];
const child = fakeProxy();
const bridge = nb.attachNativeBridge({ extensionId: KEE, child, onMessage: m => got.push(m), onError: e => bridgeErrs.push(e) });
assert.ok(bridge, "KeePassXC-Browser gets a bridge");

bridge.send({ action: "get-databasehash" });
assert.strictEqual(child.stdin.written.length, 1);
assert.deepStrictEqual(pm.decodeNativeMessage(child.stdin.written[0]).payload, { action: "get-databasehash" });

child.stdout.emit("data", pm.encodeNativeMessage({ action: "hash", hash: "abc" }));
assert.deepStrictEqual(got, [{ action: "hash", hash: "abc" }]);

// An oversize outgoing message is refused and never written.
assert.strictEqual(bridge.send({ blob: "x".repeat(pm.MAX_NATIVE_MSG_BYTES) }), false);
assert.strictEqual(child.stdin.written.length, 1, "nothing oversize may reach the proxy");
assert.strictEqual(bridgeErrs.length, 1);

// stderr from the proxy is surfaced, not swallowed.
child.stderr.emit("data", Buffer.from("proxy says no", "utf8"));
assert.ok(bridgeErrs.some(e => /proxy says no/.test(e)), "proxy stderr must be reported");

// Closing kills the child, and is safe to call twice.
bridge.close();
assert.strictEqual(child.killed, true, "the proxy must be killed on close");
assert.strictEqual(child.stdin.ended, true, "its stdin must be closed");
assert.doesNotThrow(() => bridge.close());
assert.strictEqual(bridge.send({ action: "x" }), false, "a closed bridge must not write");

// If the proxy dies on its own, the bridge reports it and stops being usable.
const orphan = fakeProxy();
const orphanBridge = nb.attachNativeBridge({ extensionId: KEE, child: orphan, onError: e => bridgeErrs.push(e) });
orphan.emit("exit", 1, null);
assert.ok(bridgeErrs.some(e => /exit/i.test(e)), "an unexpected exit must be reported");
assert.strictEqual(orphanBridge.send({ action: "x" }), false);

console.log("EXT-42 native bridge checks passed");
