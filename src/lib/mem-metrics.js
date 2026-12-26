"use strict";
// Issue #48 R2: Argon reported the sum of every process's working set, which counts shared
// pages and so overstates what a tab costs. Private bytes is the figure a tab actually adds.
// Working set is kept as a secondary number because it is what Task Manager shows.
// Pure, so the bench and the UI compute the same thing and it can be tested without Electron.

const KB_PER_MB = 1024;
const toMB = kb => Math.round(kb / KB_PER_MB);

// The scenarios the issue names. The bench runs these; the numbers belong in docs/perf.
const SCENARIOS = Object.freeze([
  { id: "S0", title: "Cold start with one New Tab", steps: 0 },
  { id: "S1", title: "Ten New Tabs", steps: 10 },
  { id: "S2", title: "Five live sites", steps: 5 },
  { id: "S3", title: "Twenty tabs after the sleep tick", steps: 20 },
  { id: "S4", title: "Five live sites with extensions enabled", steps: 5 },
  { id: "S5", title: "Five live sites with extensions disabled", steps: 5 },
  { id: "S6", title: "Open and close 200 tabs, to show a leak", steps: 200 },
  { id: "S7", title: "Three isolated spaces", steps: 3 }
].map(Object.freeze));

/**
 * Totals and per-process-type figures from app.getAppMetrics().
 * `metric` says which number was available, so a report can never imply private bytes on a
 * platform that does not give them.
 */
function summarize(metrics) {
  const list = Array.isArray(metrics) ? metrics : [];
  const usable = list.filter(p => p && p.memory && Number.isFinite(p.memory.workingSetSize));
  const hasPrivate = usable.length > 0 && usable.every(p => Number.isFinite(p.memory.privateBytes));

  const byType = {};
  let privateKB = 0;
  let workingKB = 0;
  for (const p of usable) {
    const type = p.type || "Unknown";
    const priv = hasPrivate ? p.memory.privateBytes : p.memory.workingSetSize;
    const ws = p.memory.workingSetSize;
    privateKB += priv;
    workingKB += ws;
    const row = byType[type] || (byType[type] = { count: 0, privateKB: 0, workingKB: 0 });
    row.count += 1;
    row.privateKB += priv;
    row.workingKB += ws;
  }
  for (const row of Object.values(byType)) {
    row.privateMB = toMB(row.privateKB);
    row.workingSetMB = toMB(row.workingKB);
  }

  return {
    measured: usable.length > 0,
    metric: hasPrivate ? "privateBytes" : "workingSetSize",
    processes: usable.length,
    privateMB: toMB(privateKB),
    workingSetMB: toMB(workingKB),
    byType
  };
}

/** The average cost of one process of a type: what a per-tab budget is written against. */
function perProcessMB(summary, type) {
  const row = summary && summary.byType && summary.byType[type];
  if (!row || !row.count) return 0;
  // Divide in KB, not in already-rounded MB, or the average drifts by up to half a megabyte.
  return toMB(row.privateKB / row.count);
}

module.exports = { SCENARIOS, summarize, perProcessMB, toMB };
