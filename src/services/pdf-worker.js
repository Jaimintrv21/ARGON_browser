"use strict";
const path = require("node:path");
const { Worker } = require("node:worker_threads");

function createPdfWorker(workerData) {
  // Load the native canvas module in the parent first. If only the worker holds it,
  // terminating the worker unloads it and can segfault the whole process.
  require("@napi-rs/canvas");
  return new Worker(path.join(__dirname, "pdf-convert.cjs"), { workerData });
}

module.exports = { createPdfWorker };
