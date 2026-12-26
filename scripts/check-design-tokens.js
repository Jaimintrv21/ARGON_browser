/**
 * Argon Browser Design System Governance Check
 * Flags hardcoded hex / rgb / hsl color literals outside src/design-system/tokens.css
 * and checks for re-introduced purple theme values across source & active assets.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

const TOKEN_FILES = new Set([
  "src/design-system/tokens.css",
  "src/design-system/components.js" // palette preset arrays live here
]);

const CHECK_UI_FILES = [
  "src/design-system/components.css",
  "src/chrome.css",
  "src/chrome.html"
];

const COLOR_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)/g;
const PURPLE_HEX_RE = /#(?:6c3bff|a78bfa|ede9fe|efeafd|141122|1e1638|1c1829|15141d|1c1a27|121118|2b2444|7c3aed|8b5cf6|9333ea|a855f7|c084fc|d8b4fe|ddd6fe|c4b5fd|5b21b6|4c1d95|6d28d9|581c87|663399|800080|9932cc|9400d3|8a2be2|9370db|ba55d3|da70d6|ee82ee|dda0dd|d8bfd8|e6e6fa)\b/i;

let errors = 0;

for (const rel of CHECK_UI_FILES) {
  if (TOKEN_FILES.has(rel)) continue;
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("/*") || trimmed.startsWith("*")) return;
    // Allow inline SVG filter attributes and HTML comment lines
    if (trimmed.startsWith("<!--")) return;
    // Allow explicit hue slider gradient? That lives in components.css only inside .ds-picker-hue
    if (rel === "src/design-system/components.css" && /hsl\(\d+,\s*82%,\s*62%\)/.test(trimmed)) return;
    const matches = line.match(COLOR_LITERAL_RE);
    if (matches) {
      // Allow SVG fragment #liquid-glass / #argon-noise
      const real = matches.filter(m => !/^#(liquid|argon|nt|sb|t|p3|cc|ob|s)/i.test(m));
      if (real.length) {
        console.error(`[TOKEN-LINT] ${rel}:${idx + 1} hardcoded color(s): ${real.join(", ")}`);
        errors++;
      }
    }
  });
}

// Check purple regression across all active source & top-level assets
const walkDirs = ["src", "assets"];
for (const d of walkDirs) {
  const fullDir = path.join(ROOT, d);
  if (!fs.existsSync(fullDir)) continue;
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(p); continue; }
      if (!/\.(css|js|html|svg|txt|json)$/i.test(ent.name)) continue;
      const rel = path.relative(ROOT, p).replace(/\\/g, "/");
      const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (PURPLE_HEX_RE.test(line)) {
          console.error(`[PURPLE-LINT] ${rel}:${idx + 1} purple color detected: ${line.trim().slice(0, 90)}`);
          errors++;
        }
      });
    }
  };
  walk(fullDir);
}

if (errors > 0) {
  console.error(`\nDesign token check failed with ${errors} issue(s).`);
  process.exit(1);
}
console.log("Design token & purple-free check passed (0 violations).");
