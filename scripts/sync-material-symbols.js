/**
 * Copies official Google Material Symbols variable fonts (Rounded, Outlined, Sharp)
 * from node_modules/material-symbols/ into assets/fonts/ for 100% offline/CSP-clean bundling.
 * Run automatically on postinstall and before electron-builder packaging.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "node_modules", "material-symbols");
const DEST = path.join(ROOT, "assets", "fonts");

const FONTS = [
  "material-symbols-rounded.woff2",
  "material-symbols-outlined.woff2",
  "material-symbols-sharp.woff2"
];

if (!fs.existsSync(SRC)) {
  console.log("[sync-material-symbols] node_modules/material-symbols not installed yet — keeping inline SVG fallback.");
  process.exit(0);
}

fs.mkdirSync(DEST, { recursive: true });
let totalBytes = 0;
let copied = 0;
for (const fn of FONTS) {
  const from = path.join(SRC, fn);
  if (!fs.existsSync(from)) continue;
  const to = path.join(DEST, fn);
  fs.copyFileSync(from, to);
  const sz = fs.statSync(to).size;
  totalBytes += sz;
  copied++;
  console.log(`[sync-material-symbols] Copied ${fn} (${(sz / 1024 / 1024).toFixed(2)} MB)`);
}
console.log(`[sync-material-symbols] Done: ${copied} font(s), total ${(totalBytes / 1024 / 1024).toFixed(2)} MB (Apache-2.0, zero CDN).`);
