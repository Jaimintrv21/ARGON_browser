/**
 * Argon Browser — Phase 3: Biometric & Local OS Authentication Service
 * Delegates biometric verification exclusively to native OS APIs (Windows Hello,
 * Linux polkit where available) with an scrypt-verified passphrase fallback.
 * Does not collect, process, or store biometric templates.
 */

const crypto = require("crypto");
const { execFile } = require("child_process");

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keyLen: 32 };

const DEFAULT_AUTH_SETTINGS = {
  enabled: false,
  method: "auto",           // "auto" | "os-biometric" | "passphrase"
  timeoutMinutes: 5,
  protectedOperations: {
    sensitiveSettings: true,
    syncKeyExport: true,
    deviceRevocation: true,
    mcpWritePermissions: true,
    passwordManagerConfig: false
  }
};

function sanitizeAuthSettings(input) {
  const src = input && typeof input === "object" ? input : {};
  const allowedMethods = new Set(["auto", "os-biometric", "passphrase"]);
  const timeout = Math.max(1, Math.min(120, Number(src.timeoutMinutes) || 5));
  const ops = src.protectedOperations && typeof src.protectedOperations === "object" ? src.protectedOperations : {};
  return {
    enabled: Boolean(src.enabled),
    method: allowedMethods.has(src.method) ? src.method : "auto",
    timeoutMinutes: timeout,
    protectedOperations: {
      sensitiveSettings: ops.sensitiveSettings !== false,
      syncKeyExport: ops.syncKeyExport !== false,
      deviceRevocation: ops.deviceRevocation !== false,
      mcpWritePermissions: ops.mcpWritePermissions !== false,
      passwordManagerConfig: Boolean(ops.passwordManagerConfig)
    }
  };
}

function hashPassphrase(passphrase) {
  const pw = String(passphrase || "");
  if (pw.length < 6) throw new Error("Passphrase must be at least 6 characters");
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(pw, salt, SCRYPT_PARAMS.keyLen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p
  });
  return {
    algo: "scrypt",
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
    salt: salt.toString("base64"),
    hash: derived.toString("base64")
  };
}

function verifyPassphrase(passphrase, record) {
  if (!record || record.algo !== "scrypt" || !record.salt || !record.hash) return false;
  try {
    const salt = Buffer.from(record.salt, "base64");
    const expected = Buffer.from(record.hash, "base64");
    const derived = crypto.scryptSync(String(passphrase || ""), salt, expected.length, {
      N: Number(record.N) || SCRYPT_PARAMS.N,
      r: Number(record.r) || SCRYPT_PARAMS.r,
      p: Number(record.p) || SCRYPT_PARAMS.p
    });
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (e) {
    return false;
  }
}

function execFileAsync(bin, args, timeoutMs = 15000) {
  return new Promise((resolve) => {
    try {
      execFile(bin, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
        resolve({ ok: !err, code: err?.code ?? 0, stdout: String(stdout || "").trim(), stderr: String(stderr || "").trim() });
      });
    } catch (e) {
      resolve({ ok: false, code: -1, stdout: "", stderr: String(e.message || e) });
    }
  });
}

// Issue #74: this used to base64-encode the script and pass it as -EncodedCommand. Encoded
// PowerShell started by a new, unsigned app is a classic antivirus heuristic, and there is no
// reason for it here - the script is a fixed Windows Hello availability check with nothing
// secret in it. It now goes as plain -Command text through execFile's argument array, so there
// is still no shell and still no string concatenation into a command line. -Command is not
// subject to the execution policy, so nothing needs bypassing either.

async function checkOsAuthAvailability(platform = process.platform) {
  if (platform === "win32") {
    const ps = [
      "$ErrorActionPreference = 'Stop'",
      "Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null",
      "$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
      "[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null",
      "$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()",
      "$task = $asTask.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]).Invoke($null, @($op))",
      "$task.Wait() | Out-Null",
      "Write-Output $task.Result.ToString()"
    ].join("; ");
    const res = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], 8000);
    const avail = res.ok && res.stdout === "Available";
    return {
      platform: "win32",
      method: "windows-hello",
      label: "Windows Hello (Biometric / PIN)",
      available: avail,
      detail: res.ok ? res.stdout : "Windows Hello availability check failed; passphrase fallback available."
    };
  }

  if (platform === "darwin") {
    return {
      platform: "darwin",
      method: "macos-local-auth",
      label: "Touch ID (requires signed native helper)",
      available: false,
      detail: "Direct LAContext/Touch ID requires a compiled native macOS helper. Use Argon passphrase fallback on this build."
    };
  }

  const pk = await execFileAsync("which", ["pkexec"], 3000);
  return {
    platform,
    method: pk.ok ? "linux-polkit" : "none",
    label: pk.ok ? "Linux System Authentication (polkit)" : "Unavailable",
    available: pk.ok,
    detail: pk.ok ? "polkit detected; passphrase fallback also supported." : "No supported OS authentication service detected; use passphrase fallback."
  };
}

async function requestOsVerification(reason = "Confirm sensitive action in Argon Browser", platform = process.platform) {
  const safeReason = String(reason || "Argon authentication").replace(/['"`$\r\n]/g, "").slice(0, 120);

  if (platform === "win32") {
    const ps = [
      "$ErrorActionPreference = 'Stop'",
      "Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null",
      "$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
      "[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null",
      `$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('${safeReason}')`,
      "$task = $asTask.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerificationResult]).Invoke($null, @($op))",
      "$task.Wait() | Out-Null",
      "Write-Output $task.Result.ToString()"
    ].join("; ");
    const res = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], 60000);
    if (res.ok && res.stdout === "Verified") {
      return { verified: true, method: "windows-hello" };
    }
    return { verified: false, method: "windows-hello", reason: res.stdout || res.stderr || "cancelled" };
  }

  if (platform === "linux") {
    const res = await execFileAsync("pkexec", ["/usr/bin/true"], 45000);
    return res.ok
      ? { verified: true, method: "linux-polkit" }
      : { verified: false, method: "linux-polkit", reason: "cancelled-or-failed" };
  }

  return { verified: false, method: "unsupported", reason: "os-auth-unavailable" };
}

class BiometricAuthService {
  constructor() {
    this.unlockedUntil = 0; // Main-process authoritative unlock window
    this.lastMethod = "";
    this.failedAttempts = 0;
    this.cooldownUntil = 0;
  }

  isProtectionActive(authSettings) {
    const cfg = sanitizeAuthSettings(authSettings);
    return cfg.enabled;
  }

  isUnlocked(now = Date.now()) {
    return now < this.unlockedUntil;
  }

  lock() {
    this.unlockedUntil = 0;
    this.lastMethod = "";
    return { unlocked: false };
  }

  markUnlocked(authSettings, method, now = Date.now()) {
    const cfg = sanitizeAuthSettings(authSettings);
    this.unlockedUntil = now + cfg.timeoutMinutes * 60000;
    this.lastMethod = method;
    this.failedAttempts = 0;
    this.cooldownUntil = 0;
    return { unlocked: true, unlockedUntil: this.unlockedUntil, method };
  }

  requiresAuth(operationKey, authSettings, now = Date.now()) {
    const cfg = sanitizeAuthSettings(authSettings);
    if (!cfg.enabled) return false;
    if (operationKey && cfg.protectedOperations[operationKey] === false) return false;
    return !this.isUnlocked(now);
  }

  unlockWithPassphrase(passphrase, storedRecord, authSettings, now = Date.now()) {
    if (now < this.cooldownUntil) {
      const waitSec = Math.ceil((this.cooldownUntil - now) / 1000);
      return { ok: false, error: `Too many failed attempts. Wait ${waitSec}s.` };
    }
    if (!storedRecord) {
      return { ok: false, error: "No fallback passphrase configured." };
    }
    if (!verifyPassphrase(passphrase, storedRecord)) {
      this.failedAttempts++;
      if (this.failedAttempts >= 5) {
        this.cooldownUntil = now + 30000;
      }
      return { ok: false, error: "Incorrect passphrase." };
    }
    const status = this.markUnlocked(authSettings, "passphrase", now);
    return { ok: true, ...status };
  }

  async unlockWithOs(reason, authSettings) {
    const res = await requestOsVerification(reason);
    if (!res.verified) return { ok: false, error: `OS verification failed (${res.reason || "denied"})` };
    return { ok: true, ...this.markUnlocked(authSettings, res.method) };
  }

  getPublicStatus(authSettings, hasPassphrase, osInfo = null) {
    const cfg = sanitizeAuthSettings(authSettings);
    return {
      settings: cfg,
      unlocked: !cfg.enabled || this.isUnlocked(),
      unlockedUntil: this.unlockedUntil,
      lastMethod: this.lastMethod,
      hasPassphrase: Boolean(hasPassphrase),
      osAvailability: osInfo
    };
  }
}

module.exports = {
  DEFAULT_AUTH_SETTINGS,
  sanitizeAuthSettings,
  hashPassphrase,
  verifyPassphrase,
  checkOsAuthAvailability,
  requestOsVerification,
  BiometricAuthService
};
