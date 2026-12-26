"use strict";
// MCP page tools. Scripts run in an isolated world, so a page that patches
// DOM functions can neither watch them nor forge their results.
const WORLD = 1999;

const INSPECT = `(() => {
  const safeText = el => (el.innerText || el.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 100);
  const headings = [...document.querySelectorAll("h1,h2,h3")].slice(0, 20).map(h => ({ tag: h.tagName.toLowerCase(), text: safeText(h) }));
  const links = [...document.querySelectorAll("a[href]")].slice(0, 30).map(a => ({ text: safeText(a), href: a.href }));
  const buttons = [...document.querySelectorAll("button,[role='button']")].slice(0, 25).map(b => ({ label: safeText(b) || b.getAttribute("aria-label") || "" }));
  const inputs = [...document.querySelectorAll("input,textarea,select")].slice(0, 25).map(i => ({
    tag: i.tagName.toLowerCase(),
    type: (i.type || "text").toLowerCase(),
    name: i.name || i.id || "",
    placeholder: i.placeholder || ""
  }));
  return { title: document.title, host: location.hostname, headings, links, buttons, inputs };
})()`;

const click = selector => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return { ok: false, err: "Element not found for selector" };
  el.click();
  return { ok: true };
})()`;

// Only plain text-like fields can be filled, and none that look sensitive.
const fill = (selector, value) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return { ok: false, err: "Element not found" };
  const type = String(el.type || "").toLowerCase();
  const plain = el.tagName === "TEXTAREA" || el.tagName === "SELECT" ||
    (el.tagName === "INPUT" && ["", "text", "search", "email", "url", "tel", "number", "date"].includes(type));
  const hint = [el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute("aria-label"),
    ...[...(el.labels || [])].map(l => l.textContent)].join(" ").replace(/([a-z])([A-Z])/g, "$1 $2");
  const sensitive = /card|cc-|cvv|cvc|csc|token|secret|passw|one.?time|iban|routing|account.?(number|no\\b)|social.?security|(security|verification).?code/i.test(hint) ||
    /(^|[^a-z])(pin|otp|totp|mfa|ssn)([^a-z]|$)/i.test(hint);
  if (!plain || sensitive) return { ok: false, err: "Blocked filling sensitive or non-text field via MCP" };
  el.focus();
  el.value = ${JSON.stringify(value)};
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return { ok: true };
})()`;

const isolated = (wc, code) => wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]);

/** Runs one page tool. `confirm(question)` is asked before acting on a page with a password field. */
async function runPageTool(wc, name, args, confirm) {
  if (name === "argon_inspect_accessibility") return isolated(wc, INSPECT);
  const selector = String(args.selector || "").slice(0, 200);
  if (!selector) return { ok: false, err: "Missing CSS selector" };
  if (await isolated(wc, `!!document.querySelector("input[type=password]")`)) {
    const action = name === "argon_fill_field" ? "fill a field" : "click " + selector;
    if (!(await confirm(`Allow an MCP client to ${action} on ${new URL(wc.getURL()).hostname}?`))) {
      return { ok: false, err: "The user blocked this action" };
    }
  }
  if (name === "argon_fill_field") return isolated(wc, fill(selector, String(args.value || "").slice(0, 500)));
  return isolated(wc, click(selector));
}

module.exports = { runPageTool };
