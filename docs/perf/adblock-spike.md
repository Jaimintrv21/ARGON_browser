# Ad-block engine spike (issue #71, Phase 0)

The issue is explicit that this is decided with numbers, not guesses. This is the
measurement side of Phase 0: a fixed corpus, a harness, and real figures for the
engine Argon has today. The two candidate engines are **not** measured, and the
decision is therefore **not** made.

## Corpus

`tests/fixtures/adblock-corpus.json` — 1,000 request URLs, generated
deterministically, no network. Every engine is judged on exactly these requests.

| Label | Count | Meaning |
|---|---|---|
| `block` | 350 | A known ad or tracker host, on an ad-shaped path. |
| `allow` | 600 | A first-party host, or a host that only *looks* like a tracker (`adventure.example.com`, `readspace.example.io`, `metrics-handbook.example.org`), on a neutral path. |
| `either` | 50 | A tracking-shaped path (`/pixel.gif`, `/collect?v=2`) on a first-party host. Blocking these is a judgement call, so they are reported separately and not scored. |

The first version of this corpus put tracking-shaped paths on first-party hosts
and labelled them `allow`. That produced 140 "false positives" that were the
corpus's fault, not the blocker's. The `either` category exists because of that
mistake; the number below is only meaningful with it separated out.

The 20 fixture pages the issue also asks for are not here. Cosmetic filtering and
scriptlet injection have no engine to test yet (see #43), so pages would measure
nothing.

## Results

Windows 11 x64, i5-13500HX, 16 GB, Node 24.13.0. `node scripts/adblock-bench.js
--rounds 5`.

| Engine | Load | Heap after load | p50 / request | p99 / request | Expected blocks caught | False positives |
|---|---|---|---|---|---|---|
| current (`tracking-protection.js`) | 0.03 ms | +4 KB | 3.2 us | 12.7 us | 100% | 0 |
| `adblock-rust` via napi-rs | not measured | | | | | |
| `@ghostery/adblocker` | not measured | | | | | |
| uBlock Origin Lite extension | not measured | | | | | |

### What the harness found

On the first run the current blocker missed 18 of 350 expected blocks, all of them
on two hosts: **`2mdn.net`** (Google's ad media CDN) and **`everesttech.net`**
(Adobe Advertising Cloud). Both are on every mainstream blocklist and neither was
in `src/services/blocklists.js`. They have been added, which is why the table
reads 100%. That is the harness earning its keep before any engine was swapped.

The 100% figure means only that it catches the hosts in this corpus, which was
written from the same knowledge that built the blocklist. It is a regression
guard, not evidence that Argon blocks ads well in the wild. A corpus cannot show
that, and neither can this document.

### Why the candidates are not measured

- **Rust / napi-rs:** there is no Rust toolchain on this machine (`cargo` is not
  installed), and `adblock-rust` would have to be fetched and built.
- **`@ghostery/adblocker`:** not installed; adding it is a dependency decision
  with a licence review attached.
- **uBlock Origin Lite:** `bundled-extensions/manifest.json` pins a package that
  nothing in this repository downloads or loads, so its extra process and service
  worker cannot be measured here either (same gap as #50 R5).

Measuring them needs a toolchain install and three downloads. None of that was
done, so nothing is claimed about which engine wins.

## Still to decide (owner)

- Whether to install a Rust toolchain in CI, which Phase 1 requires.
- Licences before anything is bundled: EasyList and the uBlock resources are
  copyleft or share-alike, the uBlock scriptlets are GPLv3, and Argon is MIT. The
  issue's own instruction is to record the result in `THIRD_PARTY_NOTICES.md` and
  to fetch at runtime anything that cannot ship.
- The issue's last step, removing the built-in uBlock Origin Lite entry, cannot
  happen until a replacement is measured and passes. Nothing here justifies it.
