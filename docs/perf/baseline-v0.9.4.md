# Renderer timing samples

The baseline is the supplied v0.9.4 code with the three previously committed sidebar edits. Baseline and preview ran in headless Chromium on Linux, with a simulated Electron bridge and 25 synthetic tabs. The requested 8 GB Windows machine was unavailable. These are development samples, not Windows benchmarks.

Run ARGON_FRAMES=1 python tests/renderer-smoke.py with Python Playwright. Set CHROMIUM to a local Chromium path. For the baseline also set ARGON_SOURCE to the previous source directory. The test times five ten-second sequences after warm-up. Each sample is a requestAnimationFrame interval. The last column counts intervals above 25 ms, a proxy for jank, not exact dropped frames.

| Scenario | Before p95 ms | Preview p95 ms | Samples before / after | Over 25 ms before / after |
| --- | ---: | ---: | ---: | ---: |
| Sidebar to rail and back | 16.8 | 33.3 | 593 / 551 | 6 / 31 |
| Switch tabs | 33.3 | 16.8 | 556 / 570 | 29 / 14 |
| Open and close settings | 50.0 | 33.3 | 449 / 528 | 55 / 39 |
| Scroll settings | 16.8 | 16.8 | 596 / 568 | 5 / 16 |
| Open and close command bar | 16.8 | 16.8 | 565 / 589 | 26 / 7 |

The 16.7 ms goal was missed. The sidebar showed a regression in this sample. Concurrent packaging and shared CPU load affect timing. Repeat on target hardware before attributing changes to individual patches. No compositor traces were recorded.

## Memory

New Tab, five live sites, and ten minutes idle are all **NOT VERIFIED**. A simulated renderer cannot supply total working sets for the browser, GPU and page processes. Sum Argon working sets in Windows Task Manager and compare with app.getAppMetrics() using the same machine and sites in each run.
