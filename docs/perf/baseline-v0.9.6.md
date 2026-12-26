# RAM baseline — v0.9.6 (issue #48, item R1)

Recorded **2026-12-26** with `scripts/mem-bench.js` before any memory behaviour change, so later
changes can be judged against it rather than against a guess.

## What the numbers are, and are not

Measured on:

| | |
| --- | --- |
| OS | Windows 11, build 10.0.26300, x64 |
| CPU | 13th Gen Intel Core i5-13500HX, 20 logical cores |
| RAM | 16 GB |
| Electron | 45.6.2 (Chromium 156.0.8078.129) |

**Scope, stated plainly.** The harness creates `WebContentsView`s with the same
`webPreferences` a real Argon tab gets (`sandbox`, `contextIsolation`, no node, `plugins:false`)
and points them at a local fixture page. It is **not** Argon's own main process, session,
extensions or sleep logic. So these figures are a fair measure of what a Chromium renderer costs
under Argon's tab settings, and they are **not** a measurement of the shipped app. Scenarios that
depend on the app itself are marked below and were **not** measured rather than estimated.

`privateBytes` is the metric throughout, per issue #48 R2. Working set is given alongside it
because that is what Task Manager shows, and the gap between the two is the point.

## Results

| Scenario | Private MB | Working set MB | Processes | Per renderer (private MB) | After closing (private MB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| S0 cold start, one New Tab | **128** | 271 | 4 | 19 | — |
| S1 ten New Tabs | **351** | 993 | 14 | 21 | 136 |
| S2 five live sites | **257** | 669 | 9 | 23 | 137 |
| S3 twenty tabs after the sleep tick | not measured | | | | |
| S4 five sites, extensions on | not measured | | | | |
| S5 five sites, extensions off | not measured | | | | |
| S6 open/close 20 tabs × 10 rounds | **625–646** while open, **148** after | | 4 after | | 148 |
| S7 three isolated spaces | not measured | | | | |

S3, S4, S5 and S7 need Argon's own sleep tick, extension host and spaces. The harness reports
them as not measurable from outside the app and does not guess. Issue #46's Windows CI job is
where those should be filled in.

### Working set overstates RAM by roughly 2.1–2.8×

| Scenario | Private | Working set | Ratio |
| --- | ---: | ---: | ---: |
| S0 | 128 | 271 | 2.12× |
| S1 | 351 | 993 | 2.83× |
| S2 | 257 | 669 | 2.60× |

This is why R2 changes the reported number. Before this commit `getRamUsageMB()` summed working
sets, so Argon told the user it was using about 2.1–2.8× the memory it actually added. The UI now
reports private bytes, with working set kept as a secondary figure.

### S6: no leak across rounds

Ten rounds of opening and closing twenty tabs: **625, 626, 632, 646, 625, 634, 638, 630, 625,
634 MB**. Flat within about 3%, with no upward trend, so there is **no per-round leak** at this
scale.

After the last close the total settles at **148 MB** against a 128 MB cold start — about **20 MB
retained** after 200 tab open/closes. That is small and may simply be allocator arenas and the
GPU process growing; it is recorded here as something to watch, not diagnosed.

## Per-renderer floor

A renderer for the fixture page costs about **19–23 MB private**. That is the floor Argon cannot
go below for a live tab, which is exactly why the strategy in #48 is to avoid creating renderers
rather than to shrink them. The existing invariants — New Tab and Settings are internal pages with
no renderer, inactive tabs start asleep, `sleepTab` destroys the view — are the mechanisms that
matter, and they stay tested.

## How to reproduce

```
npx electron scripts/mem-bench.js --only S0,S1,S2 --json bench.json
npx electron scripts/mem-bench.js --only S6
```

Record the OS, CPU and RAM with any new numbers: a figure without its machine is not a baseline.

## Issue #49 R3 — BackForwardCache measured

BackForwardCache keeps a navigated-away page alive, so its cost only appears once a tab has
actually navigated. S2 was therefore run with `--navigate`, which takes every tab A → B → Back,
giving each one a back entry to cache. Three runs each, same machine as above:

| Run | BackForwardCache on (private MB) | off (private MB) |
| --- | ---: | ---: |
| 1 | 286 | 275 |
| 2 | 282 | 272 |
| 3 | 282 | 282 |
| mean | **283** | **276** |

**Decision: keep BackForwardCache on by default.** The means differ by about 7 MB, roughly 2.5%
on five tabs, but the ranges overlap — the third "off" run (282 MB) matched every "on" run. That
puts the saving inside run-to-run noise at this scale, and it is not worth giving up instant back
navigation for. The issue asked for the default to be decided by data; this is the data, and it
does not support changing it.

A **"Instant back"** toggle is provided in Settings → Memory (`backForwardCache`, default on) for
people who want the saving anyway. It is read before the app is ready, because Chromium features
have to be chosen at that point, so it takes effect on the next start.

Note this is deliberately a separate setting from the existing `lowRamMode`, which shortens the
idle-tab sleep timer and defaults to **true**. Attaching the cache to that switch would have
turned BackForwardCache off for everyone, which the measurement above does not justify.

### R4 was already done

`plugins: false` is item R4, and #33/SEC-17 already removed `plugins: true` from tab and glance
views, with an Electron 45.6.2 probe showing a PDF rendering identically without it.
`tests/sec-17-plugins.test.js` enforces it across `src/`, and `tests/perf-49-bfcache.test.js`
repeats that guard. **R4 is refuted as already fixed** — no change was needed.

## Batch 8 (issues #50, #51, #52, #55, #58, #59)

Measured on the same machine as the figures above, with batch 8 applied
(`electron scripts/mem-bench.js --only S0,S2`):

| Scenario | Private | Working set | Processes | After close |
|---|---|---|---|---|
| S0 cold start, one New Tab | 129 MB | 271 MB | 4 | - |
| S2 five live sites | 251 MB | 659 MB | 9 | 135 MB |

Batch 7 measured 128 / 271 at S0 and 257 / 669 at S2, so nothing in this batch
moved startup or five-tab memory outside run-to-run noise. The per-host page
config cache (#51 R6) and the pressure assessment (#52 R9) are both small, and
neither shows up at this resolution.

### Issue #50 R5: uBlock Origin enabled by default?

Not changed, and deliberately so. The requirement is that the full uBO is
installed but **disabled by default unless measurements justify enabling it**.
No measurement exists: `bundled-extensions/manifest.json` pins the package and
its SHA-256, but nothing in this repository downloads or loads it, so its cost
in S2 and S4 has never been measured here. With no numbers, the condition for
enabling it is not met, and it stays as it is. Measuring it needs a real
download of the pinned package, which is a separate piece of work.

### Issue #50 R13: one shared ad-block engine with a serialized cache

Not implemented. R13 assumes an ad-block engine whose state can be serialized to
disk and shared between sessions. Argon has no such engine: `#43` added vendor
and tracker classification, not a filter-list engine, and that was stated at the
time. Building one is a larger change than this batch, and claiming a shared
engine without one would be false. What this batch does instead is remove the
duplicated **extension** loading across isolated space sessions (R5), which was
the measurable part of the same problem.

### Issue #52 R10: lazy heavy modules

Already the case before this batch, so there is no before-and-after to report.
`@napi-rs/canvas` is required inside `createPdfWorker`, and `pdfjs-dist`,
`tesseract.js` and `docx` are only reached from the PDF worker, never from
`src/main.js` at module scope. A guard in
`tests/perf-52-memory-pressure.test.js` keeps it that way.
