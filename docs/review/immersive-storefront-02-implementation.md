# Immersive Storefront Composition 02 — implementation report

Status: **local only** — six commits on `redesign/nong-kati-2.0`, nothing pushed,
nothing deployed, no production database touched.
Base: `094ca09` (Admin UI Batch 6). Delivered: `537d49e` … `679a647`.
Read-only readiness review: `docs/review/immersive-storefront-02-readiness.md`.

Scope: S1–S5 of the approved plan, with the six owner decisions (D1–D6) applied
as written. No new illustration, no schema change, no commerce change, no admin
change beyond Batch 6, no new page or route.

---

## 1. Batches as delivered

| Batch | Commit | Scope | Files |
| --- | --- | --- | --- |
| S1 — foundation | `537d49e` | Fixed-colour scene tokens (in both themes) and the `.stage-*` classes; hero derivatives regenerated at 480/960 from the existing `mascot-hero-v2.png` master | `src/styles/tokens.css`, `src/app/globals.css`, `src/lib/brandAssets.ts`, `public/brand/hero-480.*`, `hero-960.*` |
| S2 — stage | `5bdf55b` | Four-module hero stage (environment, headline, art slot, marks + terrain); homepage-scoped navbar surface | `src/components/home/HeroStage.tsx` (new), `src/app/page.tsx`, `FacebookLayout.tsx`, `FacebookNavbar.tsx` |
| S3 — continuity | `c699978` | Trust row carried by the terrain band, order strip on the receding ground, 1200 px section rhythm | `TrustBadges.tsx`, `src/app/page.tsx` |
| S4 — lower page | `e8ef941` | FAQ closing ground with a left-aligned heading and wider rows; promo band aligned to 1200 px | `FAQAccordion.tsx`, `PromoBanner.tsx`, `globals.css`, `tokens.css` |
| S5 — quiet touches | `855c8d6` | Poke Kati, footprints, theme greeting; guard suite and its quality-gate row | `HeroMascotPoke.tsx` (new), `HeroStage.tsx`, `globals.css`, `tests/storefront-stage.test.ts` (new), `docs/quality-gates.md` |
| Refinement | `679a647` | Dense 2×2 phone category grid, visible matte control outlines, greeting lifted off the tile edge | `src/app/page.tsx`, `HeroMascotPoke.tsx`, `tokens.css` |

Follow-up in the same working tree (uncommitted at the time of writing, folded
into the capture below): the three navbar values moved out of the hero's token
block into a `[data-nav-surface='stage']` block of their own — see §3.

The environment is layered, never painted: sky gradient, texture, glow, rose
disc, approved marks, terrain band. Each is one element or one token, so
Premium Art Direction 03 can replace a sky, a mark or a band without touching
copy, art slot or CTA. No PA-03 asset was implemented.

---

## 2. Owner decisions, and where they are visible

| # | Decision | How it landed |
| --- | --- | --- |
| D1 | Environment colours fixed, independent of the configurable accent | `--stage-*` are literal hex values on `.storefront-stage` only; no `--accent-ramp-*`, peach or coral token is read by the stage. `tests/storefront-stage.test.ts` fails if one is. Verified at runtime: with a non-default admin accent the stage measured `rgb(251, 227, 215)` before **and** after (`accent.stable` in the capture report, all 14 combinations). |
| D2 | Navbar joins the stage's surface without moving in the DOM | `FacebookLayout` takes `surface?: 'stage'`, set only by the homepage route; the bar reads it as `data-nav-surface="stage"`. Sticky behaviour, DOM order and containing block are untouched. |
| D3 | Keep the 562/720 fold gates | Phone art capped at 140 px and the hero badge hidden below `sm`. At 390 the heading sits at 530 px (gate 562) and the first tile row at 562 px (gate 720). |
| D4 | Poke Kati only, silent, no state | Three touches: a 220 ms poke, footprints that fade within 850 ms, a 4.2 s greeting in a `role="status"` region. No audio, no storage writes (`storageStable` in every run), no seed scatter, static under reduced motion. `HamsterGrassScene` stays dormant and untouched. |
| D5 | Optional silhouettes | Deferred as agreed — no silhouette artwork was added. Revisit with the crop review. |
| D6 | Keep the desktop sidebar | Untouched. The 1440 art column is therefore narrower than the concept's, and reads correctly at 393–405 px. |

---

## 3. One defect the capture found, and the fix

The first pass declared `--bg-nav: var(--stage-sky-top)` inside the
`.storefront-stage` block. The sticky bar is *layout chrome* and a **sibling**
of the stage, so the value was never inherited: the bar painted transparent and
the control outlines disappeared over the page. The three values now live in
`tokens.css` under `[data-nav-surface='stage']` (plus its dark twin), where the
bar actually reads them, and `tests/storefront-stage.test.ts` asserts both
directions — the bar declares them, the stage no longer pretends to.

The outline colour also had to be a real step: `#ecd6c1` measured 1.09:1
against the bar and rendered as no border at all. It is `#dfc0a1` (light) and
`#573e2b` (dark).

---

## 4. Guard suite

`tests/storefront-stage.test.ts` — 11 assertions, added with its row and section
in `docs/quality-gates.md` (the coverage gate G1 requires both):

- environment colours are literal and never read the accent ramp;
- the stage paints no `transform`, `filter` or `will-change` on an ancestor of
  fixed chrome (the containing-block hazard `fixed-positioning-guard` exists for);
- the navbar surface is scoped to the homepage attribute, and the bar — not the
  stage — declares the values it paints with;
- phone art stays at or under 140 px and the badge is hidden below `sm`;
- the poke keyframes finish at rest (`1`, never `both`/`forwards`);
- the three touches are stateless: no `localStorage`, no `sessionStorage`, no
  audio API, no fetch.

---

## 5. Measurements

### Layout — 7 widths × 2 themes, `tmp/storefront-02-captures/report.json`

`problems: []` — 14/14 combinations clean: no horizontal overflow
(`scrollWidth === innerWidth` at every width), zero console errors, zero failed
requests, the accent-stability probe stable in all 14.

| Width | Stage | Art box | Trust row | Heading top | First tile row |
| --- | --- | --- | --- | --- | --- |
| 320 | 57 + 338 | 140 × 140 | 395 + 90 | 600 | 632 |
| 360 | 57 + 314 | 140 × 140 | 371 + 90 | 576 | 609 |
| 390 | 57 + 268 | 146–152 | 325 + 90 | **530** | **562** |
| 430 | 57 + 268 | 140 × 140 | 325 + 90 | 530 | 562 |
| 768 | 65 + 460 | 364 × 364 | 525 + 69 | 876 | 915 |
| 1280 | 65 + 460 | 364 × 364 | 525 + 62 | 826 | 866 |
| 1440 | 65 + 460 | 393–405 | 525 + 62 | 826 | 866 |

The 562/720 contract is measured at 390, where it now passes with 32 px and
158 px of headroom. 320 and 360 are outside that contract (the gate has never
covered them) and report 576–632 px; they are listed here so the numbers are not
mistaken for a pass.

### Performance — production build on `127.0.0.1:4301`, `tmp/storefront-02-perf.log`

| Viewport | LCP element | LCP | CLS | Hero transfer |
| --- | --- | --- | --- | --- |
| 390 light | `hero-352.avif` (IMG) | 284 ms | 0.0092 | 13.4 KB |
| 390 dark | `hero-352.avif` (IMG) | 256 ms | 0.0092 | 13.4 KB |
| 1440 light | `hero-960.avif` (IMG) | 312 ms | 0.0009 | 42.1 KB |
| 1440 dark | `hero-960.avif` (IMG) | 288 ms | 0.0010 | 42.1 KB |

- Hero budgets (desktop ≤ 100 KB, phone ≤ 60 KB): met, at 42.1 and 13.4 KB.
- LCP is the hero image itself in all four runs, eager and high priority.
- CLS is 0.0009–0.0010 on desktop and 0.0092 on phone; every art box carries
  intrinsic dimensions, so the stage layers add no shift.
- No decorative artwork was added: the 18–22 `/brand/` requests are the
  pre-existing marks plus the hero. The largest non-hero decoration is 7.7 KB
  (`category-music-256`), under the 12 KB per-decoration budget. The whole brand
  sheet measures 52 KB on phone and 71 KB on desktop in these runs; that is the
  total, not the increment.
- Increment against the pre-change build: **0 KB on phone** (390 still resolves
  the existing 352 derivative — 140 px art at DPR 2 needs no more), and
  **+15.7 KB on desktop** (26.3 KB at 352 → 42.1 KB at 960), which is the
  approved derivative job and the only new artwork in the batch.

### Interaction

At every width and theme the capture reported 44 footprint marks drawn, the
mascot reachable by keyboard with an accessible label (`ลูบหัวน้องกะทิ`), the
greeting announced in a status region and cleared afterwards, and storage
unchanged after poking.

---

## 6. Checks run

| Check | Result |
| --- | --- |
| `tsc --noEmit` | 0 errors |
| `npm run lint` | 0 problems |
| `tests/storefront-stage.test.ts` + `tests/quality-gates-coverage.test.ts` | 16/16 passed (final state, after the last CSS move) |
| `npm test` (full) | 1500 passed, 5 skipped; one DB `afterAll` hook timeout in `tests/giftcode-available-invariant.test.ts` that passes standalone — pre-existing flake, not touched by this work |
| `npm run build` | green |
| `e2e` — contrast, duplicate-ids, responsive-a11y, touch-targets on all three projects | **137 passed, 8 skipped, 0 failed** (145 total, 5.4 min). An earlier full-suite run reported 5 failures; that run died with a Windows worker crash (`0xC0000142`) and every one of those five passes in this clean run. |
| Capture harness, 7 widths × 2 themes | 14/14, `problems: []` |
| Performance harness | 4 runs, budgets met (see §5) |

The capture harness enforces its own guard: it refuses to run unless
`DATABASE_URL` names `nk_e2e` or `nk_e2e_<slug>` on a loopback host, `NODE_ENV`
is not production, and the page origin is loopback — and it verifies
`SELECT DATABASE()` matches before writing.

Database identity for every gate run: host `lDICKSPICY-OHM`, database `nk_e2e`,
MariaDB 10.4.32. No production mutation.

---

## 7. Not done, by instruction

- No new illustration, no edit to any approved master (derivatives only).
- No PA-03 asset: the seams exist (`.stage-*` tokens and classes), nothing was
  pre-built into them.
- D5 silhouettes not produced.
- `HamsterGrassScene` left exactly as it was.
- No seed collection, no arcade game, no audio, no financial change, no
  schema/migration, no API change, no CSP change.
- Nothing pushed, nothing deployed, no collaboration checkout updated.

## 8. Not verified

- **Owner visual acceptance** — the whole point of stopping here.
- No real mobile device was used; phone and tablet results are Chromium at the
  stated viewports with DPR 2 (plus the Playwright WebKit/Chromium device
  profiles inside the e2e suite, which is not a real Safari).
- Dark mode was exercised through the stored theme preference, not through the
  header toggle animation.
- Content-matrix combinations (carousel on/off, promo disabled, FAQ disabled,
  admin mascot override, ProductFrame on/off) were **not** re-driven for this
  batch; the readiness plan listed them. They are unchanged code paths, but a
  configuration-dependent regression in this pass would not have been caught.
- No Lighthouse or accessibility audit beyond the existing gates.

## 9. Reviewing this

Screenshots (gitignored): `tmp/storefront-02-captures/` —
`viewport-{320,360,390,430,768,1280,1440}-{light,dark}.png`,
`full-{390,1440}-{light,dark}.png`, `poked-*`.
Evidence: `report.json` (layout and interaction), `tmp/storefront-02-perf.log`
(performance). Harnesses: `tmp/storefront-02-capture.mjs`,
`tmp/storefront-02-perf.mjs`.

Start with `viewport-390-light.png` and `viewport-1440-light.png`, then the dark
twins — the stage, the matte controls and the dense category grid are the three
things that changed most.
