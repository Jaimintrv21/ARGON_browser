"use strict";
// Issue #42: KeePassXC-Browser talks to the KeePassXC desktop app over Chromium native
// messaging, which Electron does not implement. This module holds the policy and the
// stream handling for that bridge: who may speak, where the proxy lives, how the stream
// is framed, and making sure the child is shut down.
//
// It deliberately does NOT create the process. src/ may not launch a child with spawn
// (see the "child processes use execFile with argument arrays" invariant in
// tests/reg-56-invariants.test.js), and native messaging needs a streaming child, which
// execFile cannot give. Resolving that is the repository owner's call, so the caller
// hands in an already-started child and everything else is handled here.
const nodePath = require("node:path");
const nodeFs = require("node:fs");
const { MAX_NATIVE_MSG_BYTES, KNOWN_PROVIDERS, encodeNativeMessage, decodeNativeMessage } = require("./password-managers");

// Exactly one extension may reach the proxy. Not a prefix, not case-insensitive.
const ALLOWED_EXTENSION_IDS = Object.freeze([KNOWN_PROVIDERS.keepassxc.storeId]);

function isAllowedExtension(id) {
  return typeof id === "string" && ALLOWED_EXTENSION_IDS.includes(id);
}

/**
 * Where keepassxc-proxy lives. A path the user set wins, but only if it is really there:
 * falling back to a guess would hand the wrong binary to whoever launches it.
 */
function resolveProxyPath({ platform = process.platform, env = process.env, exists = nodeFs.existsSync, userPath = "" } = {}) {
  const ok = p => { try { return !!p && exists(p); } catch (err) { return false; } };
  if (userPath) return ok(userPath) ? userPath : "";
  const exe = platform === "win32" ? "keepassxc-proxy.exe" : "keepassxc-proxy";
  const candidates = platform === "win32"
    ? [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && nodePath.join(env.LOCALAPPDATA, "Programs")]
        .filter(Boolean).map(root => nodePath.join(root, "KeePassXC", exe))
    : ["/usr/bin", "/usr/local/bin", "/opt/keepassxc"].map(root => nodePath.join(root, exe));
  return candidates.find(ok) || "";
}

/**
 * Reassembles the proxy's stdout into whole messages. Chromium's framing means a frame can
 * arrive in pieces or several can arrive at once, and an oversize length must be refused
 * before its body is buffered.
 */
function createFrameReader(onMessage, onError) {
  let buf = Buffer.alloc(0);
  let broken = false;
  const fail = (message) => { broken = true; buf = Buffer.alloc(0); if (onError) onError(message); };
  return {
    buffered: () => buf.length,
    reset() { buf = Buffer.alloc(0); broken = false; },
    push(chunk) {
      if (broken) return;
      buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk);
      for (;;) {
        if (buf.length < 4) return;
        const len = buf.readUInt32LE(0);
        if (len === 0 || len > MAX_NATIVE_MSG_BYTES) return fail("Invalid native message length: " + len);
        if (buf.length < 4 + len) return;
        const frame = buf.subarray(0, 4 + len);
        const decoded = decodeNativeMessage(frame);
        buf = buf.subarray(4 + len);
        if (!decoded.ok) return fail(decoded.error);
        if (onMessage) onMessage(decoded.payload);
      }
    }
  };
}

/**
 * Take over an already-started keepassxc-proxy for one extension. Returns null, and says
 * why, for any extension that is not KeePassXC-Browser, so the caller can shut the child
 * down and show a setup state instead.
 */
function attachNativeBridge({ extensionId, child, onMessage, onError }) {
  const report = (message) => { if (onError) onError(message); };
  if (!isAllowedExtension(extensionId)) {
    report("Native messaging is only available to KeePassXC-Browser, refused: " + String(extensionId));
    return null;
  }
  if (!child || !child.stdout || !child.stdin) {
    report("KeePassXC is not running, or keepassxc-proxy could not be started");
    return null;
  }

  let open = true;
  const reader = createFrameReader(onMessage, report);
  child.stdout.on("data", chunk => reader.push(chunk));
  if (child.stderr) child.stderr.on("data", chunk => report("keepassxc-proxy: " + String(chunk).trim()));
  child.on("error", err => { open = false; report("keepassxc-proxy failed: " + err.message); });
  child.on("exit", (code, signal) => {
    if (!open) return;
    open = false;
    report("keepassxc-proxy exit " + (signal || code));
  });

  const close = () => {
    if (!open) return;
    open = false;
    try { child.stdin.end(); } catch (err) {}
    try { child.kill(); } catch (err) {}
  };

  return {
    get open() { return open; },
    send(message) {
      if (!open) return false;
      let frame;
      try {
        frame = encodeNativeMessage(message);
      } catch (err) {
        report(err.message);
        return false;
      }
      try {
        child.stdin.write(frame);
        return true;
      } catch (err) {
        report("Could not write to keepassxc-proxy: " + err.message);
        return false;
      }
    },
    close
  };
}

module.exports = { ALLOWED_EXTENSION_IDS, isAllowedExtension, resolveProxyPath, createFrameReader, attachNativeBridge };
