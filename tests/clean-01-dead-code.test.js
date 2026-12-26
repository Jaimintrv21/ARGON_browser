"use strict";
const assert = require("node:assert");
const { findDeadFunctions } = require("../scripts/find-dead-code");

assert.deepStrictEqual(findDeadFunctions().filter(d => /^src\/(main|chrome)\.js:/.test(d)), []);
console.log("CLEAN-01 dead code check passed");
