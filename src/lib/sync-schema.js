"use strict";
// Folder Sync files come from a shared folder: validate every field before merging.
const fs = require("node:fs");

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_TEXT = 512;
const MAX_URL = 8192;

const text = v => typeof v === "string" && v.length <= MAX_TEXT;
const id = v => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const flag = v => typeof v === "boolean";
const time = v => Number.isFinite(v);
const color = v => typeof v === "string" && /^[#A-Za-z0-9(),.% -]{0,64}$/.test(v);
const domain = v => typeof v === "string" && /^[^\s/\\<>"'`;{}]{1,253}$/.test(v);
const webUrl = v => typeof v === "string" && v.length <= MAX_URL && /^https?:\/\//i.test(v);
const optional = test => v => v === undefined || v === "" || test(v);

/** Returns a copy holding only the listed fields, or null if any field is wrong. */
function entry(shape, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out = {};
  for (const [key, test] of Object.entries(shape)) {
    if (!test(value[key])) return null;
    if (value[key] !== undefined) out[key] = value[key];
  }
  return out;
}

const list = (test, max) => v => Array.isArray(v) && v.length <= max && v.every(test);
const FEED_ITEM = { title: optional(text), url: webUrl };
const feedItems = list(v => entry(FEED_ITEM, v) !== null, 200);

// [max entries, shape or predicate]
const LISTS = {
  bookmarks: [20000, { url: webUrl, title: optional(text), addedAt: optional(time) }],
  spaces: [200, { id, name: text, color: optional(color), emoji: optional(text), isolated: optional(flag) }],
  pinFolders: [500, { id, spaceId: optional(id), name: text, collapsed: optional(flag), feedUrl: optional(webUrl), feedItems: optional(feedItems) }],
  tabGroups: [1000, { id, spaceId: optional(id), name: text, color: optional(color), collapsed: optional(flag) }],
  keepAwakeDomains: [10000, domain],
  customBlockedDomains: [10000, domain]
};

const clean = (rule, value) => typeof rule === "function" ? (rule(value) ? value : null) : entry(rule, value);

/** Parses and validates a sync file. Throws on the first problem. */
function readSyncFile(file) {
  if (fs.statSync(file).size > MAX_BYTES) throw new Error("Sync file is too large");
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Sync file is not an object");
  const out = {};
  for (const [key, [max, rule]] of Object.entries(LISTS)) {
    if (raw[key] === undefined) continue;
    if (!Array.isArray(raw[key]) || raw[key].length > max) throw new Error("Bad " + key);
    out[key] = raw[key].map(v => {
      const c = clean(rule, v);
      if (c === null) throw new Error("Bad entry in " + key);
      return c;
    });
  }
  return out;
}

/** Drops entries of our own that another device would refuse (they stay local). */
function toSyncable(payload) {
  const out = { ...payload };
  for (const [key, [max, rule]] of Object.entries(LISTS)) {
    if (!Array.isArray(out[key])) continue;
    out[key] = out[key]
      .map(v => (key === "bookmarks" && typeof v?.title === "string") ? { ...v, title: v.title.slice(0, MAX_TEXT) } : v)
      .map(v => clean(rule, v))
      .filter(v => v !== null)
      .slice(0, max);
  }
  return out;
}

module.exports = { readSyncFile, toSyncable };
