"use strict";
// CLEAN-06: every Node test is discovered by one runner, so none can be left out.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { scripts } = require("../package.json");
assert.match(scripts.test, /node tests\/run\.js$/);
const stray = fs.readdirSync(__dirname).filter(f => f.endsWith(".js") && f !== "run.js" && !f.endsWith(".test.js"));
assert.deepStrictEqual(stray, [], "not discovered by the runner");
console.log("CLEAN-06 test layout checks passed");
