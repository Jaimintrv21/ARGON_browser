"use strict";
// Per-site custom CSS: validation and the rules that decide which saved blocks apply to a host.
// Split out of main.js under issue #68. Pure logic with its dependencies injected, so a test can
// exercise it directly instead of slicing the source out of main.js and running it in a vm.
//
// Note chrome.js keeps its own validateCustomCssClient for the editor. It cannot require this
// module (it is a classic script in the renderer), so the two are deliberately separate.

/**
 * Checks that custom CSS is at least well formed: braces balanced, comments and strings closed.
 * This is a syntax guard, not a safety check - the CSS is still injected into a page, so it must
 * only ever come from the user's own settings.
 */
function validateCustomCss(cssText) {
  const src = String(cssText || "");
  let depth = 0;
  let inComment = false;
  let quote = "";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inComment) {
      if (ch === "*" && next === "/") { inComment = false; i++; }
      continue;
    }
    if (quote) {
      if (ch === "\\") { i++; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "/" && next === "*") { inComment = true; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth < 0) return { valid: false, error: "Unexpected closing brace '}'" };
    }
  }
  if (inComment) return { valid: false, error: "Unclosed CSS comment '/*'" };
  if (quote) return { valid: false, error: `Unclosed string quote (${quote})` };
  if (depth > 0) return { valid: false, error: `Unclosed opening brace '{' (${depth} remaining)` };
  return { valid: true, error: "" };
}

function createCustomCss({ normalizeHost, getState }) {
  /**
   * Joins every enabled rule whose pattern matches this host. A pattern may be an exact host or
   * a "*.example.com" wildcard, which matches the bare domain and any subdomain.
   */
  function getCombinedCustomCssForHost(host, customCssMap = getState().customCss) {
    const cleanHost = normalizeHost(host);
    if (!cleanHost || !customCssMap || typeof customCssMap !== "object") return "";
    const chunks = [];
    for (const [pattern, rules] of Object.entries(customCssMap)) {
      if (!Array.isArray(rules)) continue;
      const pat = normalizeHost(pattern);
      const matches = pat.startsWith("*.")
        ? (cleanHost === pat.slice(2) || cleanHost.endsWith("." + pat.slice(2)))
        : (cleanHost === pat);
      if (!matches) continue;
      for (const r of rules) {
        if (r && r.enabled !== false && typeof r.css === "string" && r.css.trim()) {
          chunks.push(r.css);
        }
      }
    }
    return chunks.join("\n\n");
  }

  return { validateCustomCss, getCombinedCustomCssForHost };
}

module.exports = { createCustomCss, validateCustomCss };
