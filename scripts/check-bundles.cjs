// Require valid manifests for the offline build. Never package the proprietary entry.
const { PREINSTALLED_EXTENSIONS, inspectExtensionManifest } = require("../src/services/extensions-manager");
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..", "bundled-extensions");
for (const name of fs.readdirSync(root)) {
  if (!PREINSTALLED_EXTENSIONS.some(e => e.bundleable && e.id === name)) {
    throw Error("Unapproved extension folder: " + name);
  }
}
for (const entry of PREINSTALLED_EXTENSIONS.filter(e => e.bundleable)) {
  const info = inspectExtensionManifest(path.join(root,entry.id));
  if (!info.ok || !info.version) throw Error("Missing or invalid offline package: " + entry.name);
  console.log(entry.name,info.version,"MV"+info.manifestVersion);
}
