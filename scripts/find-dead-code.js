"use strict";
// Lists top-level functions in src/ that nothing refers to besides their own definition.
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = dir => fs.readdirSync(path.join(root, dir), { recursive: true })
  .filter(f => /\.(c?js|html)$/.test(f))
  .map(f => ({ file: dir + "/" + f.replace(/\\/g, "/"), code: fs.readFileSync(path.join(root, dir, f), "utf8") }));

function findDeadFunctions() {
  const sources = read("src");
  const everything = [...sources, ...read("scripts"), ...read("tests").filter(f => !/dead-code/.test(f.file))].map(f => f.code).join("\n");
  const dead = [];
  for (const { file, code } of sources) {
    for (const [, name] of code.matchAll(/^(?:async )?function ([A-Za-z_$][\w$]*)/gm)) {
      const uses = everything.match(new RegExp("(?<![\\w$])" + name.replace(/\$/g, "\\$") + "(?![\\w$])", "g"));
      if (uses.length === 1) dead.push(file + ": " + name);
    }
  }
  return dead;
}

module.exports = { findDeadFunctions };
if (require.main === module) console.log(findDeadFunctions().join("\n") || "No dead functions found");
