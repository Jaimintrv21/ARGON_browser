"use strict";
// SEC-25: MCP page tools run isolated, refuse sensitive fields and confirm on login pages.
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const tools = require("../src/lib/mcp-page-tools");

function field(props) {
  return { tagName: "INPUT", type: "text", name: "", id: "", autocomplete: "", placeholder: "", value: "", labels: [],
    getAttribute: () => null, focus() {}, dispatchEvent() {}, click() { this.clicked = true; }, ...props };
}

async function run(name, el, { hasPassword = false, allow = true } = {}) {
  const asked = [];
  const document = { querySelector: s => s === "input[type=password]" ? (hasPassword ? {} : null) : el };
  const wc = {
    getURL: () => "https://site.example/login",
    executeJavaScript: () => { throw new Error("ran in the page's world"); },
    executeJavaScriptInIsolatedWorld: async (world, [{ code }]) => {
      assert.ok(world > 0);
      return vm.runInNewContext(code, { document, Event: class {}, location: { hostname: "site.example" } });
    }
  };
  const res = await tools.runPageTool(wc, name, { selector: "#f", value: "v" }, async q => { asked.push(q); return allow; });
  return { res, asked };
}

(async () => {
  const ordinary = [{}, { type: "email", name: "email" }, { type: "search", name: "q" }, { name: "shipping_address" }, { name: "spinner" }, { tagName: "TEXTAREA", type: "textarea", name: "comment" }];
  for (const props of ordinary) {
    const el = field(props);
    assert.strictEqual((await run("argon_fill_field", el)).res.ok, true, JSON.stringify(props));
    assert.strictEqual(el.value, "v");
  }
  const sensitive = [{ type: "password" }, { type: "hidden" }, { type: "file" }, { type: "checkbox" }, { tagName: "DIV", type: undefined },
    { name: "otp" }, { name: "userPin" }, { id: "ssn" }, { autocomplete: "one-time-code" }, { autocomplete: "cc-number" },
    { autocomplete: "new-password" }, { name: "iban" }, { placeholder: "Card number" }, { name: "bank_account_number" },
    { labels: [{ textContent: "Security code" }] }, { getAttribute: n => n === "aria-label" ? "PIN" : null }];
  for (const props of sensitive) {
    const el = field(props);
    assert.strictEqual((await run("argon_fill_field", el)).res.ok, false, "filled " + JSON.stringify(props));
    assert.strictEqual(el.value, "");
  }

  for (const name of ["argon_fill_field", "argon_click_selector"]) {
    const el = field({});
    const blocked = await run(name, el, { hasPassword: true, allow: false });
    assert.strictEqual(blocked.res.ok, false);
    assert.strictEqual(blocked.asked.length, 1);
    assert.ok(!el.clicked && el.value === "");
    assert.strictEqual((await run(name, field({}), { hasPassword: true })).res.ok, true);
    assert.strictEqual((await run(name, field({}))).asked.length, 0);
  }

  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  const block = main.slice(main.indexOf("executeTool: async"), main.indexOf("function getOrCreateHandoffIdentity"));
  assert.doesNotMatch(block, /executeJavaScript\(/);
  assert.match(block, /runPageTool\(/);
  console.log("SEC-25 MCP page tool checks passed");
})().catch(err => { console.error(err); process.exitCode = 1; });
