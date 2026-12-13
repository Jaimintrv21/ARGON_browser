/**
 * Argon Browser — Phase 3: End-to-End Encrypted Synchronization Service
 * Architecture:
 *   1. Local browser data service (strict allowlist of non-sensitive categories)
 *   2. Serialization & schema validation
 *   3. Application-level AEAD encryption (AES-256-GCM + HKDF-SHA256 + Ed25519 signature)
 *   4. Encrypted sync package envelope (authenticated metadata via AAD)
 *   5. Pluggable Transport Adapter (LocalFolderTransport compatible with Syncthing, Dropbox, etc.)
 *   6. Verification, revocation enforcement, decryption, and conflict resolution
 *
 * Syncthing provides transport security ONLY — Argon encrypts payloads BEFORE writing to disk.
 * Excludes passwords, cookies, auth tokens, history, downloads, private tabs, and device secrets.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SYNC_SCHEMA_VERSION = 1;
const SYNC_FILE_PREFIX = "argon-e2ee-";
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;

const ALLOWED_CATEGORIES = [
  "bookmarks",
  "pinFolders",
  "tabGroups",
  "spaces",
  "preferences",
  "searchConfig",
  "siteShortcuts"
];

const EXCLUDED_SENSITIVE_CATEGORIES = [
  "passwords",
  "cookies",
  "authTokens",
  "sessionCookies",
  "privateTabs",
  "history",
  "downloads",
  "deviceSecrets",
  "biometricTemplates"
];

const SYNC_STATES = {
  LOCAL_ENCRYPTED: "local-encrypted",
  WAITING: "waiting",
  SYNCING: "syncing",
  SYNCED: "synced",
  CONFLICT: "conflict",
  REVOKED: "revoked",
  UNAVAILABLE: "unavailable"
};

function generateMasterKey() {
  return crypto.randomBytes(32);
}

function generateRecoveryCode() {
  const bytes = crypto.randomBytes(24);
  const hex = bytes.toString("hex").toUpperCase();
  return hex.match(/.{1,4}/g).join("-");
}

function normalizeRecoveryCode(code) {
  return String(code || "").toUpperCase().replace(/[^0-9A-F]/g, "");
}

function generateDeviceIdentity(name = "Argon Desktop") {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
  });
  const id = "dev_" + crypto.createHash("sha256").update(publicKey).digest("hex").slice(0, 16);
  return {
    deviceId: id,
    name: String(name || "Argon Device").slice(0, 48),
    publicKey,
    privateKey,
    status: "authorized",
    pairedAt: Date.now(),
    lastSeen: Date.now()
  };
}

function deriveKeyFromRecovery(recoveryCode, saltBuf) {
  const norm = normalizeRecoveryCode(recoveryCode);
  if (norm.length < 24) throw new Error("Invalid recovery code length");
  return crypto.scryptSync(norm, saltBuf, 32, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
}

function deriveSubkey(masterKeyBuf, infoLabel) {
  const raw = crypto.hkdfSync(
    "sha256",
    masterKeyBuf,
    Buffer.from("argon-e2ee-sync-salt-v1", "utf8"),
    Buffer.from(String(infoLabel || "argon-sync-v1"), "utf8"),
    32
  );
  return Buffer.from(raw);
}

function wrapMasterKeyWithRecovery(masterKeyBuf, recoveryCode) {
  const salt = crypto.randomBytes(16);
  const wrapKey = deriveKeyFromRecovery(recoveryCode, salt);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", wrapKey, iv);
  cipher.setAAD(Buffer.from("argon-msk-wrap-v1", "utf8"));
  const ciphertext = Buffer.concat([cipher.update(masterKeyBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    kdf: "scrypt",
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64")
  };
}

function unwrapMasterKeyWithRecovery(wrapped, recoveryCode) {
  if (!wrapped || wrapped.v !== 1 || !wrapped.salt || !wrapped.iv || !wrapped.tag || !wrapped.ciphertext) {
    throw new Error("Invalid wrapped master key envelope");
  }
  const salt = Buffer.from(wrapped.salt, "base64");
  const norm = normalizeRecoveryCode(recoveryCode);
  if (norm.length < 24) throw new Error("Invalid recovery code length");
  const wrapKey = crypto.scryptSync(norm, salt, 32, {
    N: Number(wrapped.N) || SCRYPT_N,
    r: Number(wrapped.r) || SCRYPT_R,
    p: Number(wrapped.p) || SCRYPT_P
  });
  const decipher = crypto.createDecipheriv("aes-256-gcm", wrapKey, Buffer.from(wrapped.iv, "base64"));
  decipher.setAAD(Buffer.from("argon-msk-wrap-v1", "utf8"));
  decipher.setAuthTag(Buffer.from(wrapped.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(wrapped.ciphertext, "base64")),
    decipher.final()
  ]);
}

function canonicalAad(header) {
  return Buffer.from(JSON.stringify({
    v: header.v,
    deviceId: header.deviceId,
    profileId: header.profileId,
    category: header.category,
    seq: header.seq,
    parentHash: header.parentHash || "",
    keyEpoch: header.keyEpoch,
    updatedAt: header.updatedAt
  }), "utf8");
}

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function encryptSyncEnvelope(params) {
  const { masterKey, device, profileId, category, seq, parentHash = "", keyEpoch = 1, data } = params;
  if (!ALLOWED_CATEGORIES.includes(category)) {
    throw new Error(`Category "${category}" is not allowed for sync`);
  }
  const updatedAt = Date.now();
  const header = {
    v: SYNC_SCHEMA_VERSION,
    deviceId: device.deviceId,
    profileId: String(profileId || "default"),
    category,
    seq: Number(seq) || 1,
    parentHash: String(parentHash || ""),
    keyEpoch: Number(keyEpoch) || 1,
    updatedAt
  };
  const plaintext = Buffer.from(JSON.stringify({ category, data, updatedAt }), "utf8");
  const subkey = deriveSubkey(masterKey, `argon-sync-v1:${category}:epoch-${header.keyEpoch}`);
  const iv = crypto.randomBytes(12);
  const aad = canonicalAad(header);

  const cipher = crypto.createCipheriv("aes-256-gcm", subkey, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payloadHash = sha256Hex(ciphertext);

  const signingInput = Buffer.concat([aad, iv, tag, ciphertext]);
  const signature = crypto.sign(null, signingInput, device.privateKey).toString("base64");

  return {
    ...header,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    payloadHash,
    signature
  };
}

function decryptSyncEnvelope(envelope, masterKey, authorizedDevices = [], expectedKeyEpoch = null) {
  if (!envelope || typeof envelope !== "object" || envelope.v !== SYNC_SCHEMA_VERSION) {
    return { ok: false, error: "Unsupported or malformed sync envelope" };
  }
  if (!ALLOWED_CATEGORIES.includes(envelope.category)) {
    return { ok: false, error: `Rejected disallowed category: ${envelope.category}` };
  }
  if (expectedKeyEpoch !== null && envelope.keyEpoch !== expectedKeyEpoch) {
    return { ok: false, error: "Key epoch mismatch (key was rotated)", code: "epoch-mismatch" };
  }
  const dev = authorizedDevices.find(d => d.deviceId === envelope.deviceId);
  if (!dev) {
    return { ok: false, error: "Unknown sender device", code: "unknown-device" };
  }
  if (dev.status === "revoked") {
    return { ok: false, error: `Sender device "${dev.name}" is revoked`, code: "revoked" };
  }

  try {
    const iv = Buffer.from(envelope.iv, "base64");
    const tag = Buffer.from(envelope.tag, "base64");
    const ciphertext = Buffer.from(envelope.ciphertext, "base64");
    const sig = Buffer.from(envelope.signature, "base64");
    const aad = canonicalAad(envelope);

    if (sha256Hex(ciphertext) !== envelope.payloadHash) {
      return { ok: false, error: "Ciphertext integrity hash mismatch", code: "tampered" };
    }
    const signingInput = Buffer.concat([aad, iv, tag, ciphertext]);
    const sigValid = crypto.verify(null, signingInput, dev.publicKey, sig);
    if (!sigValid) {
      return { ok: false, error: "Invalid device signature", code: "tampered" };
    }

    const subkey = deriveSubkey(masterKey, `argon-sync-v1:${envelope.category}:epoch-${envelope.keyEpoch}`);
    const decipher = crypto.createDecipheriv("aes-256-gcm", subkey, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString("utf8"));
    if (parsed.category !== envelope.category) {
      return { ok: false, error: "Envelope category mismatch", code: "tampered" };
    }
    return { ok: true, header: { deviceId: envelope.deviceId, category: envelope.category, seq: envelope.seq, parentHash: envelope.parentHash, keyEpoch: envelope.keyEpoch, payloadHash: envelope.payloadHash, updatedAt: envelope.updatedAt }, data: parsed.data };
  } catch (err) {
    return { ok: false, error: "Decryption or authentication failed: " + err.message, code: "decrypt-failed" };
  }
}

function extractSyncCategories(state, enabledCategories = ALLOWED_CATEGORIES) {
  const set = new Set((enabledCategories || []).filter(c => ALLOWED_CATEGORIES.includes(c)));
  const out = {};
  if (set.has("bookmarks")) out.bookmarks = Array.isArray(state.bookmarks) ? state.bookmarks : [];
  if (set.has("pinFolders")) out.pinFolders = Array.isArray(state.pinFolders) ? state.pinFolders : [];
  if (set.has("tabGroups")) out.tabGroups = Array.isArray(state.tabGroups) ? state.tabGroups : [];
  if (set.has("spaces")) out.spaces = Array.isArray(state.spaces) ? state.spaces : [];
  if (set.has("siteShortcuts")) out.siteShortcuts = Array.isArray(state.siteShortcuts) ? state.siteShortcuts : [];
  if (set.has("searchConfig")) {
    out.searchConfig = {
      searchEngine: state.settings?.searchEngine || "duckduckgo",
      customProviders: Array.isArray(state.settings?.customProviders) ? state.settings.customProviders : []
    };
  }
  if (set.has("preferences")) {
    const s = state.settings || {};
    out.preferences = {
      theme: s.theme,
      glass: s.glass,
      accentShade: s.accentShade,
      fontFamily: s.fontFamily,
      uiDensity: s.uiDensity,
      layout: s.layout,
      sidebarSide: s.sidebarSide,
      bookmarksMode: s.bookmarksMode,
      reduceMotion: s.reduceMotion,
      trackingPreset: s.trackingPreset
    };
  }
  return out;
}

function mergeCategoryData(category, localData, remoteData) {
  if (category === "bookmarks") {
    const map = new Map();
    for (const b of (Array.isArray(localData) ? localData : [])) if (b?.url) map.set(b.url, b);
    for (const b of (Array.isArray(remoteData) ? remoteData : [])) if (b?.url && !map.has(b.url)) map.set(b.url, b);
    return [...map.values()];
  }
  if (category === "spaces" || category === "pinFolders" || category === "tabGroups") {
    const map = new Map();
    for (const item of (Array.isArray(localData) ? localData : [])) if (item?.id) map.set(item.id, item);
    for (const item of (Array.isArray(remoteData) ? remoteData : [])) if (item?.id && !map.has(item.id)) map.set(item.id, item);
    return [...map.values()];
  }
  if (category === "siteShortcuts") {
    const map = new Map();
    for (const sc of (Array.isArray(localData) ? localData : [])) if (sc?.kw) map.set(sc.kw.toLowerCase(), sc);
    for (const sc of (Array.isArray(remoteData) ? remoteData : [])) if (sc?.kw && !map.has(sc.kw.toLowerCase())) map.set(sc.kw.toLowerCase(), sc);
    return [...map.values()];
  }
  if (category === "preferences" || category === "searchConfig") {
    return { ...(localData || {}), ...(remoteData || {}) };
  }
  return remoteData;
}

class LocalFolderTransport {
  constructor(folderPath, fsImpl = fs) {
    this.folderPath = folderPath;
    this.fs = fsImpl;
    this.name = "folder-syncthing";
  }

  isAvailable() {
    return Boolean(this.folderPath && this.fs.existsSync(this.folderPath));
  }

  packagePath(profileId, category, deviceId) {
    const safeP = String(profileId || "default").replace(/[^a-z0-9_-]/gi, "");
    const safeC = String(category || "").replace(/[^a-z0-9_-]/gi, "");
    const safeD = String(deviceId || "").replace(/[^a-z0-9_-]/gi, "");
    return path.join(this.folderPath, `${SYNC_FILE_PREFIX}${safeP}-${safeC}-${safeD}.enc.json`);
  }

  writePackage(envelope) {
    if (!this.isAvailable()) return { ok: false, error: "Sync folder unavailable" };
    const dest = this.packagePath(envelope.profileId, envelope.category, envelope.deviceId);
    const tmp = dest + `.tmp.${process.pid}.${Date.now()}`;
    try {
      this.fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2), "utf8");
      this.fs.renameSync(tmp, dest);
      return { ok: true, path: dest };
    } catch (e) {
      try { if (this.fs.existsSync(tmp)) this.fs.unlinkSync(tmp); } catch (_) {}
      return { ok: false, error: e.message };
    }
  }

  listPackages(profileId) {
    if (!this.isAvailable()) return [];
    const safeP = String(profileId || "default").replace(/[^a-z0-9_-]/gi, "");
    const prefix = `${SYNC_FILE_PREFIX}${safeP}-`;
    const out = [];
    try {
      for (const fn of this.fs.readdirSync(this.folderPath)) {
        if (!fn.startsWith(prefix) || !fn.endsWith(".enc.json") || fn.includes(".tmp.")) continue;
        try {
          const full = path.join(this.folderPath, fn);
          const env = JSON.parse(this.fs.readFileSync(full, "utf8"));
          out.push({ file: full, envelope: env });
        } catch (e) {
          out.push({ file: path.join(this.folderPath, fn), corrupt: true, error: "Invalid JSON package" });
        }
      }
    } catch (e) {}
    return out;
  }
}

class E2EESyncService {
  constructor() {
    this.status = SYNC_STATES.LOCAL_ENCRYPTED;
    this.lastError = "";
    this.conflicts = []; // Array<{ id, category, localData, remoteData, remoteDeviceId, remoteSeq, remoteHash, detectedAt }>
  }

  detectAndMergeCategory(category, localData, localSeq, localHash, remoteDecoded) {
    const remoteHash = remoteDecoded.header.payloadHash;
    const remoteParent = remoteDecoded.header.parentHash;
    if (localHash && remoteHash === localHash) {
      return { conflict: false, changed: false, merged: localData };
    }
    if (!localHash || remoteParent === localHash || (Number(localSeq) === 0)) {
      return { conflict: false, changed: true, merged: mergeCategoryData(category, localData, remoteDecoded.data) };
    }
    const conflict = {
      id: `cf_${category}_${Date.now()}`,
      category,
      localData,
      remoteData: remoteDecoded.data,
      remoteDeviceId: remoteDecoded.header.deviceId,
      remoteSeq: remoteDecoded.header.seq,
      remoteHash,
      detectedAt: Date.now()
    };
    return { conflict: true, changed: false, conflictRecord: conflict, merged: localData };
  }

  getPublicStatus(syncMeta, transportPath, isPaused) {
    const hasTransport = Boolean(transportPath && fs.existsSync(transportPath));
    let stateLabel = this.status;
    if (this.conflicts.length > 0) stateLabel = SYNC_STATES.CONFLICT;
    else if (isPaused) stateLabel = SYNC_STATES.WAITING;
    else if (!hasTransport) stateLabel = SYNC_STATES.UNAVAILABLE;

    const devices = (syncMeta?.devices || []).map(d => ({
      deviceId: d.deviceId,
      name: d.name,
      status: d.status,
      pairedAt: d.pairedAt,
      lastSeen: d.lastSeen,
      isThisDevice: d.deviceId === syncMeta?.deviceId
    }));

    return {
      enabled: Boolean(syncMeta?.enabled),
      paused: Boolean(isPaused),
      status: stateLabel,
      lastError: this.lastError,
      lastSyncAt: Number(syncMeta?.lastSyncAt) || 0,
      keyEpoch: Number(syncMeta?.keyEpoch) || 1,
      deviceId: syncMeta?.deviceId || "",
      hasRecoveryCode: Boolean(syncMeta?.wrappedMsk),
      categories: Array.isArray(syncMeta?.categories) ? syncMeta.categories : [...ALLOWED_CATEGORIES],
      excludedCategories: EXCLUDED_SENSITIVE_CATEGORIES,
      transport: hasTransport ? "folder-syncthing" : "none",
      transportPath: transportPath || "",
      transportNote: "Syncthing provides device-to-device transport only. Argon encrypts every sync package with AES-256-GCM + Ed25519 before writing it to the sync folder.",
      devices,
      conflicts: this.conflicts.map(c => ({ id: c.id, category: c.category, remoteDeviceId: c.remoteDeviceId, remoteSeq: c.remoteSeq, detectedAt: c.detectedAt }))
    };
  }
}

module.exports = {
  SYNC_SCHEMA_VERSION,
  SYNC_FILE_PREFIX,
  ALLOWED_CATEGORIES,
  EXCLUDED_SENSITIVE_CATEGORIES,
  SYNC_STATES,
  generateMasterKey,
  generateRecoveryCode,
  normalizeRecoveryCode,
  generateDeviceIdentity,
  wrapMasterKeyWithRecovery,
  unwrapMasterKeyWithRecovery,
  deriveSubkey,
  encryptSyncEnvelope,
  decryptSyncEnvelope,
  extractSyncCategories,
  mergeCategoryData,
  LocalFolderTransport,
  E2EESyncService
};
