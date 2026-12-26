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
