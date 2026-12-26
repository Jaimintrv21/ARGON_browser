/**
 * Argon Browser — Phase 3: Password Manager Integration Service
 * Integrates Bitwarden and KeePassXC via official Chromium extensions and
 * validated native messaging host manifests.
 * Does not store or copy plaintext passwords into an Argon-owned vault.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");

const MAX_NATIVE_MSG_BYTES = 1024 * 1024; // Chromium native messaging 1 MiB cap

const KNOWN_PROVIDERS = {
  bitwarden: {
    id: "bitwarden",
    name: "Bitwarden",
    storeId: "nngceckbapebfimnlniiiahkandclblb",
    storeUrl: "https://chromewebstore.google.com/detail/bitwarden-password-manage/nngceckbapebfimnlniiiahkandclblb",
    requiresNativeHost: false,
    supportedFeatures: ["autofill", "save-update", "suggestions", "passkeys", "biometric-unlock-via-desktop"],
    setupNotes: "Install the official Bitwarden extension from the Chrome Web Store. Enable desktop biometric unlock inside Bitwarden Desktop settings if desired."
  },
  keepassxc: {
    id: "keepassxc",
    name: "KeePassXC",
    storeId: "oboonakemofpalcgghocfoadofidjkkk",
    storeUrl: "https://chromewebstore.google.com/detail/keepassxc-browser/oboonakemofpalcgghocfoadofidjkkk",
    nativeHostName: "org.keepassxc.keepassxc_browser",
    requiresNativeHost: true,
    supportedFeatures: ["autofill", "save-update", "suggestions", "passkeys", "offline-local-vault"],
    setupNotes: "Install KeePassXC Desktop, enable Browser Integration in KeePassXC Settings, install the KeePassXC-Browser extension, and verify the native messaging host manifest below."
  }
};

/**
 * Returns candidate native messaging manifest paths for a given host name and OS.
 * Read-only lookup — does not edit the Windows Registry automatically.
 */
function getNativeHostManifestCandidates(hostName = "org.keepassxc.keepassxc_browser", platform = process.platform, env = process.env) {
  const safeHost = String(hostName || "").replace(/[^a-z0-9._-]/gi, "");
  if (!safeHost) return [];
  const home = os.homedir();
  if (platform === "win32") {
    const local = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    const roaming = env.APPDATA || path.join(home, "AppData", "Roaming");
    return [
      path.join(local, "KeePassXC", `${safeHost}.json`),
      path.join(roaming, "KeePassXC", `${safeHost}.json`),
      path.join(local, "Google", "Chrome", "User Data", "NativeMessagingHosts", `${safeHost}.json`),
      path.join(local, "Chromium", "User Data", "NativeMessagingHosts", `${safeHost}.json`),
      path.join(local, "Microsoft", "Edge", "User Data", "NativeMessagingHosts", `${safeHost}.json`)
    ];
  }
  if (platform === "darwin") {
    return [
      path.join(home, "Library", "Application Support", "Google", "Chrome", "NativeMessagingHosts", `${safeHost}.json`),
      path.join(home, "Library", "Application Support", "Chromium", "NativeMessagingHosts", `${safeHost}.json`),
      path.join(home, "Library", "Application Support", "KeePassXC", `${safeHost}.json`)
    ];
  }
  return [
    path.join(home, ".config", "google-chrome", "NativeMessagingHosts", `${safeHost}.json`),
    path.join(home, ".config", "chromium", "NativeMessagingHosts", `${safeHost}.json`),
    path.join(home, ".config", "BraveSoftware", "Brave-Browser", "NativeMessagingHosts", `${safeHost}.json`),
    path.join("/etc/opt/chrome/native-messaging-hosts", `${safeHost}.json`),
    path.join("/etc/chromium/native-messaging-hosts", `${safeHost}.json`)
  ];
}

function validateNativeHostManifest(manifest, expectedHostName, expectedExtId) {
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, error: "Manifest must be a JSON object" };
  }
  if (manifest.name !== expectedHostName) {
    return { valid: false, error: `Manifest name mismatch (expected ${expectedHostName})` };
  }
  if (manifest.type !== "stdio") {
    return { valid: false, error: "Only stdio native messaging hosts are supported" };
  }
  if (typeof manifest.path !== "string" || !manifest.path.trim()) {
    return { valid: false, error: "Manifest missing host executable path" };
  }
  if (!Array.isArray(manifest.allowed_origins)) {
    return { valid: false, error: "Manifest missing allowed_origins array" };
  }
  const expectedOrigin = `chrome-extension://${expectedExtId}/`;
  const originOk = manifest.allowed_origins.some(o => typeof o === "string" && o === expectedOrigin);
  if (!originOk) {
    return { valid: false, error: `allowed_origins does not include ${expectedOrigin}` };
  }
  return { valid: true, executablePath: manifest.path, allowedOrigins: manifest.allowed_origins };
}

function inspectKeePassXCNativeHost(fsImpl = fs, platform = process.platform, env = process.env) {
  const candidates = getNativeHostManifestCandidates(KNOWN_PROVIDERS.keepassxc.nativeHostName, platform, env);
  for (const manifestPath of candidates) {
    try {
      if (!fsImpl.existsSync(manifestPath)) continue;
      const raw = JSON.parse(fsImpl.readFileSync(manifestPath, "utf8"));
      const check = validateNativeHostManifest(raw, KNOWN_PROVIDERS.keepassxc.nativeHostName, KNOWN_PROVIDERS.keepassxc.storeId);
      if (!check.valid) {
        return { found: true, manifestPath, valid: false, executableExists: false, status: "invalid-manifest", error: check.error };
      }
      const exeExists = fsImpl.existsSync(check.executablePath);
      return {
        found: true,
        manifestPath,
        valid: true,
        executablePath: check.executablePath,
        executableExists: exeExists,
        status: exeExists ? "host-ready" : "proxy-binary-missing"
      };
    } catch (err) {
      return { found: true, manifestPath, valid: false, executableExists: false, status: "invalid-json", error: "Invalid JSON manifest" };
    }
  }
  return {
    found: false,
    manifestPath: "",
    valid: false,
    executableExists: false,
    status: "not-installed",
    checkedPaths: candidates
  };
}

/**
 * Chromium native messaging stdio wire framing (32-bit little-endian length prefix + UTF-8 JSON).
 */
function encodeNativeMessage(obj) {
  const jsonBuf = Buffer.from(JSON.stringify(obj), "utf8");
  if (jsonBuf.length > MAX_NATIVE_MSG_BYTES) {
    throw new Error("Native message exceeds 1 MiB safety limit");
  }
  const header = Buffer.alloc(4);
  header.writeUInt32LE(jsonBuf.length, 0);
  return Buffer.concat([header, jsonBuf]);
}

function decodeNativeMessage(buf, expectedOrigin = "", allowedOrigins = []) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) {
    return { ok: false, error: "Truncated native message header" };
  }
  const len = buf.readUInt32LE(0);
  if (len === 0 || len > MAX_NATIVE_MSG_BYTES) {
    return { ok: false, error: `Invalid native message length: ${len}` };
  }
  if (buf.length < 4 + len) {
    return { ok: false, error: "Incomplete native message body" };
  }
  if (allowedOrigins.length && !allowedOrigins.includes(expectedOrigin)) {
    return { ok: false, error: "Disallowed message origin" };
  }
  try {
    const payload = JSON.parse(buf.subarray(4, 4 + len).toString("utf8"));
    if (!payload || typeof payload !== "object") {
      return { ok: false, error: "Payload must be a JSON object" };
    }
    return { ok: true, payload, bytesConsumed: 4 + len };
  } catch (e) {
    return { ok: false, error: "Malformed JSON payload" };
  }
}

function getProviderStatuses(loadedExtensions = [], disabledProviders = [], fsImpl = fs) {
  const disabledSet = new Set(Array.isArray(disabledProviders) ? disabledProviders : []);
  const kpHost = inspectKeePassXCNativeHost(fsImpl);

  return Object.values(KNOWN_PROVIDERS).map(spec => {
    const ext = loadedExtensions.find(e =>
      e.id === spec.storeId ||
      (e.path && e.path.toLowerCase().includes(spec.storeId)) ||
      new RegExp(spec.id, "i").test(e.name || "")
    ) || null;
    const disabled = disabledSet.has(spec.id);
    let status = "not-installed";
    if (disabled) status = "disabled";
    else if (ext && !spec.requiresNativeHost) status = "connected-extension";
    else if (ext && spec.requiresNativeHost) {
      status = kpHost.valid && kpHost.executableExists ? "extension-and-host-ready" : "host-setup-required";
    } else if (spec.requiresNativeHost && kpHost.valid && kpHost.executableExists) {
      status = "host-detected-extension-missing";
    }

    return {
      id: spec.id,
      name: spec.name,
      storeId: spec.storeId,
      storeUrl: spec.storeUrl,
      supportedFeatures: spec.supportedFeatures,
      setupNotes: spec.setupNotes,
      requiresNativeHost: spec.requiresNativeHost,
      installedExtension: ext ? { id: ext.id, name: ext.name, version: ext.version } : null,
      nativeHost: spec.requiresNativeHost ? kpHost : null,
      disabled,
      status
    };
  });
}

function buildWindowsHostExportInstructions(proxyExePath = "") {
  const exe = String(proxyExePath || "C:\\Program Files\\KeePassXC\\keepassxc-proxy.exe");
  return {
    manifestJson: JSON.stringify({
      allowed_origins: [`chrome-extension://${KNOWN_PROVIDERS.keepassxc.storeId}/`],
      description: "KeePassXC integration with Argon Browser",
      name: KNOWN_PROVIDERS.keepassxc.nativeHostName,
      path: exe,
      type: "stdio"
    }, null, 2),
    note: "Argon avoids unsolicited Windows Registry edits. Enable Browser Integration directly in KeePassXC Desktop (Settings -> Browser Integration) to register org.keepassxc.keepassxc_browser, or import the manifest manually for your user profile."
  };
}

module.exports = {
  MAX_NATIVE_MSG_BYTES,
  KNOWN_PROVIDERS,
  getNativeHostManifestCandidates,
  validateNativeHostManifest,
  inspectKeePassXCNativeHost,
  encodeNativeMessage,
  decodeNativeMessage,
  getProviderStatuses,
  buildWindowsHostExportInstructions
};
