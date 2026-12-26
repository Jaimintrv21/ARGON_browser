/**
 * Argon Browser — Phase 3: Passkey & WebAuthn Integration Service
 * Reuses Chromium's native WebAuthn implementation and hardware key permissions.
 * Does not intercept or alter navigator.credentials or RP origin validation.
 */

const { parseHttpUrl } = require("../lib/url-policy");

const FIDO_HID_USAGE_PAGE = 0xf1d0;

const DEFAULT_PASSKEY_CONFIG = {
  enabled: true,
  allowPlatformAuthenticator: true,
  allowSecurityKeys: true,
  allowDiscoverableCredentials: true,
  preferredProvider: "system" // "system" | "keepassxc" | "bitwarden"
};

function sanitizePasskeyConfig(input) {
  const src = input && typeof input === "object" ? input : {};
  const allowedProviders = new Set(["system", "keepassxc", "bitwarden"]);
  return {
    enabled: src.enabled !== false,
    allowPlatformAuthenticator: src.allowPlatformAuthenticator !== false,
    allowSecurityKeys: src.allowSecurityKeys !== false,
    allowDiscoverableCredentials: src.allowDiscoverableCredentials !== false,
    preferredProvider: allowedProviders.has(src.preferredProvider) ? src.preferredProvider : "system"
  };
}

function getPlatformCapabilities(platform = process.platform) {
  if (platform === "win32") {
    return {
      platform: "win32",
      chromiumWebAuthn: true,
      platformAuthenticator: "Windows Hello (via Chromium WebAuthn API)",
      platformAvailableHint: true,
      externalSecurityKeys: "USB/HID FIDO2 / CTAP2 supported",
      bluetoothSecurityKeys: "Managed by Windows",
      notes: "Electron 35 uses Chromium's WebAuthn engine. Windows Hello prompts appear via Windows WebAuthn API when triggered by HTTPS sites; browser UI settings do not alter origin checks."
    };
  }
  if (platform === "darwin") {
    return {
      platform: "darwin",
      chromiumWebAuthn: true,
      platformAuthenticator: "Touch ID / iCloud Keychain (requires signed entitlement for full native prompt)",
      platformAvailableHint: true,
      externalSecurityKeys: "USB/HID FIDO2 / CTAP2 supported",
      bluetoothSecurityKeys: "OS-managed",
      notes: "Unsigned Electron builds on macOS generally fall back to external security keys or compatible extension providers for platform passkeys."
    };
  }
  return {
    platform,
    chromiumWebAuthn: true,
    platformAuthenticator: "External FIDO2 / compatible extension provider recommended",
    platformAvailableHint: false,
    externalSecurityKeys: "USB/HID FIDO2 / CTAP2 supported (udev rules usually required)",
    bluetoothSecurityKeys: "Limited on Linux desktops",
    notes: "On Linux, use a FIDO2 USB key or the KeePassXC/Bitwarden browser extension for passkey registration and sign-in."
  };
}

function isFidoDevice(details) {
  if (!details) return false;
  if (details.deviceType === "hid") {
    const device = details.device || details;
    if (Array.isArray(device.collections)) {
      return device.collections.some(c => c && c.usagePage === FIDO_HID_USAGE_PAGE);
    }
    return false;
  }
  if (details.deviceType === "usb") {
    const device = details.device || details;
    const name = String(device.productName || "").toLowerCase();
    return /yubikey|fido|u2f|solokey|nitrokey|titan|feitian|authenti/.test(name);
  }
  return false;
}

// validateRpOrigin — thin wrapper over url-policy.parseHttpUrl (CLEAN-03)
function validateRpOrigin(origin) {
  const r = parseHttpUrl(origin);
  if (!r.ok) return { valid: false, error: r.error || "Invalid origin URL" };
  if (/^https:/i.test(r.url)) return { valid: true, rpId: r.host };
  return (r.host === "localhost" || r.host === "127.0.0.1") ? { valid: true, rpId: r.host } : { valid: false, error: "WebAuthn requires HTTPS (or localhost)" };
}

/**
 * Registers device permission handlers on an Electron session for FIDO2/CTAP2 security keys
 * without altering WebAuthn origin checks or intercepting credential payloads.
 */
function configureSessionWebAuthn(ses, getConfig, getBlockNotifications, onEvent) {
  if (!ses || typeof ses.setDevicePermissionHandler !== "function") return { configured: false };

  ses.setDevicePermissionHandler((details) => {
    const cfg = sanitizePasskeyConfig(typeof getConfig === "function" ? getConfig() : {});
    if (!cfg.enabled || !cfg.allowSecurityKeys) return false;
    if (details.deviceType === "hid" || details.deviceType === "usb") {
      const check = validateRpOrigin(details.origin);
      if (!check.valid) return false;
      const fido = isFidoDevice(details);
      if (fido && typeof onEvent === "function") {
        onEvent({ type: "fido-device-check", rpId: check.rpId, deviceType: details.deviceType, allowed: true, ts: Date.now() });
      }
      return fido;
    }
    return false;
  });

  if (typeof ses.setPermissionCheckHandler === "function") {
    ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
      const cfg = sanitizePasskeyConfig(typeof getConfig === "function" ? getConfig() : {});
      if (permission === "hid" || permission === "usb") {
        if (!cfg.enabled || !cfg.allowSecurityKeys) return false;
        return validateRpOrigin(requestingOrigin).valid;
      }
      if (permission === "notifications") {
        const block = typeof getBlockNotifications === "function" ? getBlockNotifications(wc) : true;
        return !block;
      }
      return true;
    });
  }

  return { configured: true };
}

class PasskeyService {
  constructor() {
    this.events = []; // Non-sensitive diagnostics only (no credential IDs, keys, or user handles)
  }

  recordEvent(ev) {
    if (!ev || !ev.type) return;
    const safe = {
      type: String(ev.type).slice(0, 40),
      rpId: String(ev.rpId || "").slice(0, 80),
      deviceType: String(ev.deviceType || "").slice(0, 20),
      allowed: Boolean(ev.allowed),
      ts: Number(ev.ts) || Date.now()
    };
    this.events.unshift(safe);
    if (this.events.length > 40) this.events.pop();
  }

  getStatus(config, loadedExtensions = []) {
    const cfg = sanitizePasskeyConfig(config);
    const hasKeePass = loadedExtensions.some(e => /keepassxc/i.test(e.name || "") || e.id === "oboonakemofpalcgghocfoadofidjkkk");
    const hasBitwarden = loadedExtensions.some(e => /bitwarden/i.test(e.name || "") || e.id === "nngceckbapebfimnlniiiahkandclblb");
    return {
      config: cfg,
      capabilities: getPlatformCapabilities(),
      externalProviders: {
        keepassxcExtensionInstalled: hasKeePass,
        bitwardenExtensionInstalled: hasBitwarden
      },
      recentEvents: this.events.slice(0, 10)
    };
  }
}

module.exports = {
  FIDO_HID_USAGE_PAGE,
  DEFAULT_PASSKEY_CONFIG,
  sanitizePasskeyConfig,
  getPlatformCapabilities,
  isFidoDevice,
  validateRpOrigin,
  configureSessionWebAuthn,
  PasskeyService
};
