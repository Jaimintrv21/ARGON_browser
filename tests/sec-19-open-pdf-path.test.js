"use strict";
// SEC-19: runs the real loadPdfIntoViewer and classifyUrl from main.js on real files.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { resolveLocalPdf } = require("../src/lib/local-pdf");

const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
const slice = (from, to) => main.slice(main.indexOf(from), main.indexOf(to));
const classifyUrl = new Function(slice("function classifyUrl(", "function getTargetWebTab(") + "return classifyUrl;")();

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "argon-sec19-"));
const file = (name, body) => { const p = path.join(dir, name); fs.writeFileSync(p, body); return p; };
const good = file("my report #1 100%.pdf", "%PDF-1.4\n");
const html = file("page.html", "<script>1</script>");
const disguised = file("fake.pdf", "<script>1</script>");
const wrongExt = file("real.txt", "%PDF-1.4\n");
fs.mkdirSync(path.join(dir, "folder.pdf"));

async function open(input, opts) {
  const opened = [], toasts = [];
  const state = { tabs: [] };
  const load = new Function("path", "fs", "require", "resolveLocalPdf", "state", "createTab", "activateTab", "toast", "broadcastState", "mainWin",
    slice("async function loadPdfIntoViewer(", "async function exportSanAiPdf(") + "return loadPdfIntoViewer;")(
    path, fs, require, resolveLocalPdf, state,
    (url, o) => { if (classifyUrl(url, o) !== "deny") opened.push(url); return {}; },
    () => {}, m => toasts.push(m), () => {}, null);
  await load(input, opts);
  return { opened, toasts, state };
}

(async () => {
  const goodUrl = pathToFileURL(good).href;
  assert.deepStrictEqual((await open(good)).opened, [goodUrl], "a real local PDF opens");
  assert.deepStrictEqual((await open(goodUrl)).opened, [goodUrl], "a file: URL to a real PDF opens");
  assert.deepStrictEqual((await open("https://example.com/a.pdf")).opened, ["https://example.com/a.pdf"]);
  assert.strictEqual((await open(good, { sanAiOnly: true })).state.pdfTab.filePath, good);

  const bad = [html, pathToFileURL(html).href, disguised, wrongExt, path.join(dir, "folder.pdf"),
    path.join(dir, "missing.pdf"), "file://evil.example/share/a.pdf", "javascript:alert(1)//.pdf",
    "data:application/pdf,%PDF-.pdf", "view-source:https://example.com/a.pdf"];
  for (const input of bad) {
    for (const opts of [undefined, { sanAiOnly: true }]) {
      const r = await open(input, opts);
      assert.deepStrictEqual(r.opened, [], "must not open " + input);
      assert.strictEqual(r.state.pdfTab, undefined, "must not convert " + input);
      assert.strictEqual(r.toasts.length, 1, "must tell the user about " + input);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("SEC-19 open PDF path checks passed");
})().catch(err => { console.error(err); process.exitCode = 1; });
