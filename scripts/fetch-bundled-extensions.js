/**
 * Build-time helper: downloads ONLY license-permissive open-source pre-installed extensions
 * (uBlock Origin Lite, Bitwarden, KeePassXC-Browser) into bundled-extensions/<id>/ for offline first launch.
 * Explicitly SKIPS proprietary VeePN (majdfhpaihoncoakbjgbdhglocklcgno), which downloads from the
 * Chrome Web Store on first launch with exponential backoff retry.
 */
const fs = require("fs");
const https = require("https");
const path = require("path");
const extMgr = require("../src/services/extensions-manager");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "bundled-extensions");

function httpGetBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error("Too many redirects"));
    const request = https.get(url, {
      headers: { "User-Agent": extMgr.buildChromeUserAgent() },
      timeout: 30000
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return httpGetBuffer(new URL(res.headers.location, url).toString(), redirects + 1).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      res.on("error",reject);
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    }).on("error", reject);
    request.on("timeout", () => request.destroy(new Error("Extension download timed out")));
  });
}

(async () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, "src/main.js"), "utf8");
  const start = mainSrc.indexOf("function extractCrxOrZip(");
  const end = mainSrc.indexOf("function parseChromeExtensionId(");
  if (start === -1 || end === -1) throw new Error("Could not locate extractCrxOrZip in src/main.js");
  const extractFn = new Function("require", "Buffer", "fs", "path", "zlib", `${mainSrc.slice(start, end)}; return extractCrxOrZip;`)(require, Buffer, fs, path, require("zlib"));

  fs.mkdirSync(OUT, { recursive: true });
  for (const item of extMgr.PREINSTALLED_EXTENSIONS) {
    if (!item.bundleable) {
      console.log(`[skip] ${item.name} (${item.id}) — ${item.note}`);
      continue;
    }
    const dest = path.join(OUT, item.id);
    if (fs.existsSync(path.join(dest, "manifest.json"))) {
      console.log(`[cached] ${item.name} (${item.id})`);
      continue;
    }
    try {
      const url = extMgr.buildCrxDownloadUrl(item.id);
      console.log(`[fetch] ${item.name} (${item.id})...`);
      const buf = await httpGetBuffer(url);
      if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
      extractFn(buf, dest);
      const info = extMgr.inspectExtensionManifest(dest);
      if (!info.ok) throw new Error(info.error || "Could not verify extension manifest");
      console.log(`[ok] Bundled ${info.name} v${info.version} (${info.manifestVersion === 3 ? "MV3" : "MV2"})`);
    } catch (e) {
      console.warn(`[warn] Could not bundle ${item.name}: ${e.message} (will download at first run)`);
    }
  }
})();
