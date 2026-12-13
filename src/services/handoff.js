/**
 * Argon Browser — Phase 3: Cross-Device Handoff Service
 * Provides:
 *   1. Platform-independent Argon Handoff Protocol (X25519 ECDH + Ed25519 signature + AES-256-GCM)
 *   2. Opt-in UDP LAN discovery announcer & listener (opaque device metadata only; zero browsing history)
 *   3. Optional KDE Connect CLI integration adapter (execFile, zero shell interpolation)
 * Security guarantees:
 *   - Explicit device pairing & revocation
 *   - Encrypted & signed payloads in transit with replay & expiry protection
 *   - HTTP/HTTPS URL validation only (blocks javascript:, file:, data:, argon://)
 *   - Excludes cookies, auth tokens, and private browsing tabs
 *   - Incoming URLs are queued for user approval — never auto-opened silently
 */

const http = require("http");
const dgram = require("dgram");
const crypto = require("crypto");
const os = require("os");
const { execFile } = require("child_process");

const DEFAULT_HANDOFF_PORT = 47832;
const DISCOVERY_PORT = 47833;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

function validateHandoffUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || "").trim());
    if (u.protocol === "http:" || u.protocol === "https:") {
      return { ok: true, url: u.toString(), host: u.hostname };
    }
    return { ok: false, error: `Blocked unsafe protocol for handoff: ${u.protocol}` };
  } catch (e) {
    return { ok: false, error: "Invalid handoff URL" };
  }
}

function generateHandoffIdentity(name = os.hostname() || "Argon Device") {
  const signKeys = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
  });
  const dhKeys = crypto.generateKeyPairSync("x25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
  });
  const deviceId = "hd_" + crypto.createHash("sha256").update(signKeys.publicKey).digest("hex").slice(0, 16);
  return {
    deviceId,
    name: String(name || "Argon Device").slice(0, 48),
    platform: process.platform,
    signPublicKey: signKeys.publicKey,
    signPrivateKey: signKeys.privateKey,
    dhPublicKey: dhKeys.publicKey,
    dhPrivateKey: dhKeys.privateKey
  };
}

function derivePairSecret(myDhPrivatePem, peerDhPublicPem) {
  const priv = crypto.createPrivateKey(myDhPrivatePem);
  const pub = crypto.createPublicKey(peerDhPublicPem);
  const shared = crypto.diffieHellman({ privateKey: priv, publicKey: pub });
  return Buffer.from(crypto.hkdfSync("sha256", shared, Buffer.from("argon-handoff-salt-v1"), Buffer.from("argon-handoff-key-v1"), 32));
}

function buildPairingBundle(identity, port = DEFAULT_HANDOFF_PORT, lanIp = "127.0.0.1") {
  const code = String(crypto.randomInt(100000, 999999));
  return {
    proto: "argon-handoff-v1",
    deviceId: identity.deviceId,
    name: identity.name,
    platform: identity.platform,
    address: `${lanIp}:${port}`,
    signPublicKey: identity.signPublicKey,
    dhPublicKey: identity.dhPublicKey,
    pairingCode: code,
    expiresAt: Date.now() + 5 * 60 * 1000
  };
}

function encryptHandoffEnvelope(identity, peer, payload) {
  if (!payload || payload.isPrivate) {
    throw new Error("Private tabs cannot be transferred via Handoff");
  }
  const urlCheck = validateHandoffUrl(payload.url);
  if (!urlCheck.ok) throw new Error(urlCheck.error);

  const key = derivePairSecret(identity.dhPrivateKey, peer.dhPublicKey);
  const header = {
    v: 1,
    msgId: "hm_" + crypto.randomBytes(12).toString("hex"),
    senderId: identity.deviceId,
    recipientId: peer.deviceId,
    ts: Date.now()
  };
  const body = {
    url: urlCheck.url,
    title: String(payload.title || urlCheck.host).slice(0, 140),
    context: String(payload.context || "").slice(0, 200)
  };
  const aad = Buffer.from(JSON.stringify(header), "utf8");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(body), "utf8")), cipher.final()]);
  const tag = cipher.getAuthTag();
  const sig = crypto.sign(null, Buffer.concat([aad, iv, tag, ciphertext]), identity.signPrivateKey).toString("base64");

  return {
    ...header,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    signature: sig
  };
}

function decryptHandoffEnvelope(envelope, identity, pairedDevices = [], seenMsgIds = new Set(), now = Date.now()) {
  if (!envelope || envelope.v !== 1 || !envelope.msgId || !envelope.senderId) {
    return { ok: false, error: "Malformed handoff envelope" };
  }
  if (envelope.recipientId !== identity.deviceId) {
    return { ok: false, error: "Recipient mismatch" };
  }
  if (Math.abs(now - Number(envelope.ts || 0)) > MAX_CLOCK_SKEW_MS) {
    return { ok: false, error: "Handoff message expired (clock skew)" };
  }
  if (seenMsgIds.has(envelope.msgId)) {
    return { ok: false, error: "Duplicate/replayed handoff message rejected" };
  }
  const peer = pairedDevices.find(d => d.deviceId === envelope.senderId);
  if (!peer) return { ok: false, error: "Sender device is not paired" };
  if (peer.status === "revoked") return { ok: false, error: "Sender device is revoked" };

  try {
    const header = {
      v: envelope.v,
      msgId: envelope.msgId,
      senderId: envelope.senderId,
      recipientId: envelope.recipientId,
      ts: envelope.ts
    };
    const aad = Buffer.from(JSON.stringify(header), "utf8");
    const iv = Buffer.from(envelope.iv, "base64");
    const tag = Buffer.from(envelope.tag, "base64");
    const ciphertext = Buffer.from(envelope.ciphertext, "base64");
    const sig = Buffer.from(envelope.signature, "base64");

    const okSig = crypto.verify(null, Buffer.concat([aad, iv, tag, ciphertext]), peer.signPublicKey, sig);
    if (!okSig) return { ok: false, error: "Invalid handoff signature" };

    const key = derivePairSecret(identity.dhPrivateKey, peer.dhPublicKey);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const plain = JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8"));
    const uCheck = validateHandoffUrl(plain.url);
    if (!uCheck.ok) return { ok: false, error: uCheck.error };

    seenMsgIds.add(envelope.msgId);
    return {
      ok: true,
      msgId: envelope.msgId,
      senderId: peer.deviceId,
      senderName: peer.name,
      url: uCheck.url,
      host: uCheck.host,
      title: String(plain.title || uCheck.host).slice(0, 140),
      context: String(plain.context || "").slice(0, 200),
      ts: envelope.ts
    };
  } catch (err) {
    return { ok: false, error: "Handoff decryption failed: " + err.message };
  }
}

function sendViaKdeConnect(deviceId, urlStr) {
  return new Promise((resolve) => {
    const uCheck = validateHandoffUrl(urlStr);
    if (!uCheck.ok) return resolve({ ok: false, error: uCheck.error });
    const safeId = String(deviceId || "").replace(/[^a-z0-9_-]/gi, "");
    if (!safeId) return resolve({ ok: false, error: "Invalid KDE Connect device id" });
    execFile("kdeconnect-cli", ["-d", safeId, "--share", uCheck.url], { timeout: 8000, windowsHide: true }, (err) => {
      if (err) return resolve({ ok: false, error: "kdeconnect-cli failed or device unreachable" });
      resolve({ ok: true, via: "kdeconnect" });
    });
  });
}

function listKdeConnectDevices() {
  return new Promise((resolve) => {
    execFile("kdeconnect-cli", ["--list-available", "--id-name-only"], { timeout: 4000, windowsHide: true }, (err, stdout) => {
      if (err) return resolve({ available: false, devices: [] });
      const devices = [];
      for (const line of String(stdout || "").split(/\r?\n/)) {
        const m = line.trim().match(/^([a-z0-9_-]+)\s+(.+)$/i);
        if (m) devices.push({ deviceId: m[1], name: m[2].trim(), transport: "kdeconnect", reachable: true });
      }
      resolve({ available: true, devices });
    });
  });
}

function getLocalLanIp() {
  const ifs = os.networkInterfaces();
  for (const list of Object.values(ifs)) {
    for (const entry of (list || [])) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return "127.0.0.1";
}

class HandoffService {
  constructor(adapter) {
    this.adapter = adapter; // { getIdentity, getPairedDevices, onIncoming }
    this.server = null;
    this.udp = null;
    this.beaconTimer = null;
    this.running = false;
    this.port = DEFAULT_HANDOFF_PORT;
    this.seenMsgIds = new Set();
    this.discovered = new Map();
    this.incomingQueue = [];
    this.history = [];
    this.kdeDevices = [];
    this.kdeAvailable = false;
  }

  recordHistory(entry) {
    this.history.unshift({ ...entry, ts: Date.now() });
    if (this.history.length > 40) this.history.pop();
  }

  async refreshKdeConnect() {
    const res = await listKdeConnectDevices();
    this.kdeAvailable = res.available;
    this.kdeDevices = res.devices;
    return res;
  }

  startListener(port = DEFAULT_HANDOFF_PORT, allowLan = false) {
    if (this.running) return Promise.resolve({ ok: true, port: this.port, lanIp: getLocalLanIp() });
    this.port = Math.max(1024, Math.min(65535, Number(port) || DEFAULT_HANDOFF_PORT));
    const bindHost = allowLan ? "0.0.0.0" : "127.0.0.1";

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        res.setHeader("Content-Type", "application/json");
        if (req.method !== "POST" || req.url !== "/argon-handoff/v1/transfer") {
          res.writeHead(404);
          return res.end(JSON.stringify({ error: "Not found" }));
        }
        let raw = "";
        req.on("data", c => { raw += c; if (raw.length > 65536) req.destroy(); });
        req.on("end", () => {
          let env;
          try { env = JSON.parse(raw); }
          catch (e) { res.writeHead(400); return res.end(JSON.stringify({ error: "Invalid JSON" })); }
          const identity = this.adapter.getIdentity();
          const peers = this.adapter.getPairedDevices();
          const dec = decryptHandoffEnvelope(env, identity, peers, this.seenMsgIds);
          if (!dec.ok) {
            this.recordHistory({ direction: "in", status: "rejected", reason: dec.error });
            res.writeHead(403);
            return res.end(JSON.stringify({ ok: false, error: dec.error }));
          }
          this.incomingQueue.unshift(dec);
          if (this.incomingQueue.length > 20) this.incomingQueue.pop();
          this.recordHistory({ direction: "in", status: "received", deviceName: dec.senderName, url: dec.url, title: dec.title });
          if (this.adapter?.onIncoming) this.adapter.onIncoming(dec);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, received: dec.msgId }));
        });
      });

      server.on("error", err => resolve({ ok: false, error: err.message }));
      server.listen(this.port, bindHost, () => {
        this.server = server;
        this.running = true;
        if (allowLan) this.startUdpDiscovery();
        resolve({ ok: true, port: this.port, bindHost, lanIp: getLocalLanIp() });
      });
    });
  }

  startUdpDiscovery() {
    try {
      const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
      sock.on("message", (msg, rinfo) => {
        try {
          const data = JSON.parse(msg.toString("utf8"));
          const identity = this.adapter.getIdentity();
          if (data.proto !== "argon-handoff-v1" || data.deviceId === identity.deviceId) return;
          this.discovered.set(data.deviceId, {
            deviceId: String(data.deviceId).slice(0, 40),
            name: String(data.name || "Argon Device").slice(0, 48),
            platform: String(data.platform || ""),
            address: `${rinfo.address}:${Number(data.port) || DEFAULT_HANDOFF_PORT}`,
            lastSeen: Date.now()
          });
        } catch (e) {}
      });
      sock.on("error", () => {});
      sock.bind(DISCOVERY_PORT, () => {
        try {
          sock.setBroadcast(true);
          const announce = () => {
            if (!this.udp || !this.running) return;
            const idObj = this.adapter.getIdentity();
            const beacon = Buffer.from(JSON.stringify({
              proto: "argon-handoff-v1",
              deviceId: idObj.deviceId,
              name: idObj.name,
              platform: idObj.platform,
              port: this.port
            }), "utf8");
            try { sock.send(beacon, 0, beacon.length, DISCOVERY_PORT, "255.255.255.255"); } catch (e) {}
          };
          announce();
          this.beaconTimer = setInterval(announce, 15000);
        } catch (e) {}
      });
      this.udp = sock;
    } catch (e) {}
  }

  stop() {
    return new Promise((resolve) => {
      if (this.beaconTimer) { clearInterval(this.beaconTimer); this.beaconTimer = null; }
      if (this.udp) { try { this.udp.close(); } catch (e) {} this.udp = null; }
      if (!this.server) { this.running = false; return resolve({ ok: true }); }
      if (typeof this.server.closeAllConnections === "function") this.server.closeAllConnections();
      this.server.close(() => {
        this.server = null;
        this.running = false;
        resolve({ ok: true });
      });
    });
  }

  sendToArgonPeer(peer, tabPayload) {
    return new Promise((resolve) => {
      try {
        const identity = this.adapter.getIdentity();
        const env = encryptHandoffEnvelope(identity, peer, tabPayload);
        const [host, portStr] = String(peer.address || "127.0.0.1:47832").split(":");
        const body = Buffer.from(JSON.stringify(env), "utf8");
        const req = http.request({
          hostname: host,
          port: Number(portStr) || DEFAULT_HANDOFF_PORT,
          path: "/argon-handoff/v1/transfer",
          method: "POST",
          timeout: 6000,
          headers: { "Content-Type": "application/json", "Content-Length": body.length }
        }, (res) => {
          res.resume();
          const ok = res.statusCode === 200;
          this.recordHistory({
            direction: "out",
            status: ok ? "sent" : "failed",
            deviceName: peer.name,
            deviceId: peer.deviceId,
            url: tabPayload.url,
            title: tabPayload.title
          });
          resolve({ ok, statusCode: res.statusCode });
        });
        req.on("error", err => {
          this.recordHistory({
            direction: "out",
            status: "failed",
            reason: err.message,
            deviceName: peer.name,
            deviceId: peer.deviceId,
            url: tabPayload.url,
            title: tabPayload.title
          });
          resolve({ ok: false, error: err.message });
        });
        req.on("timeout", () => { req.destroy(); resolve({ ok: false, error: "Transfer timeout" }); });
        req.write(body);
        req.end();
      } catch (err) {
        resolve({ ok: false, error: err.message });
      }
    });
  }

  dismissIncoming(msgId) {
    this.incomingQueue = this.incomingQueue.filter(x => x.msgId !== msgId);
  }

  getPublicStatus(pairedDevices = []) {
    return {
      running: this.running,
      port: this.port,
      lanIp: getLocalLanIp(),
      kdeAvailable: this.kdeAvailable,
      kdeDevices: this.kdeDevices,
      pairedDevices: pairedDevices.map(d => ({
        deviceId: d.deviceId,
        name: d.name,
        platform: d.platform || "",
        address: d.address || "",
        status: d.status || "authorized",
        pairedAt: d.pairedAt || 0
      })),
      discovered: [...this.discovered.values()],
      incomingQueue: this.incomingQueue.slice(0, 10),
      history: this.history.slice(0, 20)
    };
  }
}

module.exports = {
  DEFAULT_HANDOFF_PORT,
  DISCOVERY_PORT,
  validateHandoffUrl,
  generateHandoffIdentity,
  derivePairSecret,
  buildPairingBundle,
  encryptHandoffEnvelope,
  decryptHandoffEnvelope,
  sendViaKdeConnect,
  listKdeConnectDevices,
  getLocalLanIp,
  HandoffService
};
