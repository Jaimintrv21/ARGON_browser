#!/usr/bin/env node
/**
 * Refresh the filter lists in assets/filters/.
 *
 * They are committed rather than fetched at startup: downloading on first run is what left an
 * offline machine with a browser that had no rules and a dock of half-installed extensions.
 * The cost is that they go stale, so this script exists to make the refresh one command.
 *
 * The lists are untrusted input. They are written to disk and parsed by the engine, never
 * executed, and this script only accepts the two known https URLs below.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const https = require("https");

const LISTS = {
  easylist: "https://easylist.to/easylist/easylist.txt",
  easyprivacy: "https://easylist.to/easylist/easyprivacy.txt"
};
const OUT = path.join(__dirname, "..", "assets", "filters");

function get(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 3) return reject(new Error("too many redirects"));
    https.get(url, { headers: { "User-Agent": "argon-filter-updater" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).toString(), redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(url + " -> HTTP " + res.statusCode)); }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { body += c; });
      res.on("end", () => resolve(body));
    }).on("error", reject);
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, url] of Object.entries(LISTS)) {
    const text = await get(url);
    // A truncated or error page must never replace a working list.
    if (!/^\[Adblock/.test(text)) throw new Error(name + ": not an Adblock Plus list");
    const rules = text.split("\n").filter((l) => l.trim() && !l.startsWith("!")).length;
    if (rules < 1000) throw new Error(name + ": only " + rules + " rules, refusing to write");
    fs.writeFileSync(path.join(OUT, name + ".txt"), text);
    const stamp = (text.match(/! Version: (\d+)/) || [, "unknown"])[1];
    console.log(name + ": " + rules + " rules, version " + stamp);
  }
  console.log("Filter lists updated. Run `npm test` before committing.");
})().catch((err) => { console.error(err.message); process.exit(1); });
