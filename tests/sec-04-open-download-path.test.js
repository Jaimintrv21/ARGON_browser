/**
 * SEC-04  "Open download" runs any path the caller names
 *
 * Regression test — static-analysis of src/main.js to verify:
 * 1. argon:openDownload and argon:showDownload accept a download ID, not a raw path
 * 2. A DANGEROUS_EXTENSIONS list exists for executable-type warnings
 * 3. Path-containment checks prevent directory-traversal attacks
 * 4. The downloadAction handler's "open" and "reveal" actions use download state lookup
 */
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");

let pass = 0, fail = 0;
function check(label, ok) {
  if (ok) { pass++; console.log(`  ✓ ${label}`); }
  else    { fail++; console.error(`  ✗ ${label}`); }
}

console.log("SEC-04 — open-download path safety\n");

// ── 1. argon:openDownload must NOT pass raw path to shell.openPath ──
check(
  "argon:openDownload does not pass raw caller path to shell.openPath",
  !(/["']argon:openDownload["'].*shell\.openPath\(\s*p\s*\)/.test(src))
);

// ── 2. argon:showDownload must NOT pass raw path to shell.showItemInFolder ──
check(
  "argon:showDownload does not pass raw caller path to shell.showItemInFolder",
  !(/["']argon:showDownload["'].*shell\.showItemInFolder\(\s*p\s*\)/.test(src))
);

// ── 3. DANGEROUS_EXTENSIONS constant exists ──
check(
  "DANGEROUS_EXTENSIONS list is defined",
  /DANGEROUS_EXTENSIONS\s*=/.test(src)
);

// ── 4. DANGEROUS_EXTENSIONS includes critical executable types ──
const dangerMatch = src.match(/DANGEROUS_EXTENSIONS\s*=\s*(?:new\s+Set\s*\(\s*\[|(?:\[))([^\]]+)\]/);
if (dangerMatch) {
  const extensions = dangerMatch[1].toLowerCase();
  const required = ["exe", "bat", "cmd", "ps1", "vbs", "lnk", "msi", "scr", "hta", "js", "jar"];
  for (const ext of required) {
    check(
      `DANGEROUS_EXTENSIONS includes .${ext}`,
      extensions.includes(`"${ext}"`) || extensions.includes(`'${ext}'`) || extensions.includes(`\`${ext}\``)
    );
  }
} else {
  for (let i = 0; i < 11; i++) {
    check("DANGEROUS_EXTENSIONS includes required type (list not found)", false);
  }
}

// ── 5. openDownload handler looks up download by ID in state ──
// It should use state.downloads.find to get the download record
check(
  "openDownload handler looks up download by ID from state",
  /["']argon:openDownload["'][\s\S]{0,500}state\.downloads\.find/.test(src) ||
  /["']argon:openDownload["'][\s\S]{0,500}downloads\.find/.test(src)
);

// ── 6. showDownload handler looks up download by ID in state ──
check(
  "showDownload handler looks up download by ID from state",
  /["']argon:showDownload["'][\s\S]{0,500}state\.downloads\.find/.test(src) ||
  /["']argon:showDownload["'][\s\S]{0,500}downloads\.find/.test(src)
);

// ── 7. Path containment ──
// This used to accept any of four function names appearing anywhere in main.js, which says
// nothing about whether the check works. tests/paths-containment.test.js now runs real paths
// through isInsideDir, including the prefix trap (/Downloads-evil is not inside /Downloads)
// on both platforms. Here we check main.js gates on it and has not grown a copy of its own.
const { isInsideDir } = require("../src/main/paths");
check(
  "the downloads guard refuses a sibling directory with a shared prefix",
  isInsideDir("/home/u/Downloads/a.pdf", "/home/u/Downloads",
    { path: require("node:path").posix, platform: "linux" }) === true &&
  isInsideDir("/home/u/Downloads-evil/x", "/home/u/Downloads",
    { path: require("node:path").posix, platform: "linux" }) === false
);
check(
  "main.js gates opening a download on that shared guard",
  /isInsideDownloadsDir\(/.test(src) && /require\(["']\.\/main\/paths["']\)/.test(src)
);

// ── 8. fs.existsSync guard before opening ──
check(
  "fs.existsSync is checked before opening a download",
  /["']argon:openDownload["'][\s\S]{0,800}fs\.existsSync/.test(src) ||
  /openDownload[\s\S]{0,800}existsSync/.test(src) ||
  /existsSync[\s\S]{0,300}openPath/.test(src)
);

// ── 9. Dangerous extension warning uses dialog ──
check(
  "dangerous extension triggers a confirmation dialog",
  /DANGEROUS_EXTENSIONS[\s\S]{0,2000}dialog\.showMessageBox/.test(src) ||
  /dialog\.showMessageBox[\s\S]{0,2000}DANGEROUS_EXTENSIONS/.test(src)
);

// ── 10. downloadAction handler "open" action still works via state lookup ──
// The downloadAction handler at line ~3876 should still use d.savePath from the state
check(
  "downloadAction open action uses d.savePath from state lookup (not raw path)",
  /argon:downloadAction[\s\S]{0,1200}d\.savePath/.test(src)
);

console.log(`\n${pass} passed, ${fail} failed out of ${pass+fail}`);
if (fail) process.exit(1);
