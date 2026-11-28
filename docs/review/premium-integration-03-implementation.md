# Premium Integration 03 — implementation report

Starting checkpoint `7ef2886` (Immersive Storefront 02 accepted as the engineering
foundation). Delivered as four sequential batches, PI-01 → PI-04, without interim
approval stops. All commits are local: nothing pushed, nothing deployed, no
production database touched.

Art direction source: `assets-source/brand/provenance/design-references/premium-art-direction-03/`
(PA-01…PA-10, PA-R01/R02/R03, `candidates/inventory.json`). The owner-supplied
full-page reference remains the visual target; the shipped work is the nearest
composition that keeps every responsive and behavioural gate intact.

---

## 1. Batches as delivered

| Batch | Scope | Where it lives |
| --- | --- | --- |
| **PI-01** | Cloud Bank V3 integration, both polka layers, expressive live Thai type, header brand signature, starting-price guard | `public/brand/cloud-bank-*`, `src/lib/brandIllustrations.ts`, `src/styles/tokens.css`, `src/app/globals.css`, `src/components/home/HeroStage.tsx`, `src/components/layout/FacebookNavbar.tsx` |
| **PI-02** | Illustrated category environments, purchase-step compositions, admin image precedence preserved | `src/app/page.tsx`, `src/app/globals.css` (`.cat-env*`, `.step-hill`) |
| **PI-03** | Premium product card presentation, promotional composition, footer thank-you scene, one brand signature at both ends | `src/components/product/ProductCard.tsx`, `src/components/home/PromoBanner.tsx`, `src/components/layout/Footer.tsx` |
| **PI-04** | Integrated acceptance: seven widths × two themes, fold gates, accessibility, asset budgets, unit + E2E regression | `tmp/pa03-capture.mjs`, `tmp/pa03-cloudbank-*.mjs`, `tests/storefront-stage.test.ts`, this report |

---

## 2. PI-01 — hero, polka layers, type and brand

### Cloud Bank V3 was integrated through its checks, and one check failed

The candidate's own inventory row already looked wrong: `partial: 580,285`
against a 1,536 × 1,024 canvas (≈37 % of the file semi-transparent) where the
approved clay prop should be opaque inside a razor-clean silhouette. The audit
(`tmp/pa03-cloudbank-audit.mjs`) found the cause:

| Measurement | V3 as delivered |
| --- | --- |
| Faint alpha (< 32) **outside** the visible silhouette | 364,006 px |
| Those pixels touching the canvas edge | 3,326 px |
| Maximum alpha of that veil | 30/255 |
| Alpha bands that actually belong to the drawn contour | 32–199 (≈3,348 px, one antialiased perimeter) |

That is a ~12 % cream haze over a large area including the canvas edge — the
"aura/halo" the concept explicitly forbids, and something that would composite
as a visible smudge on cream *and* on cocoa.

**Decision.** The master is untouched (byte identity re-verified against
`11268be3…`). The derivative export applies alpha hygiene only:
`alpha < 32 → 0`, then the surviving 32…255 range is rescaled to 0…255. The
drawn contour and every interior pixel are preserved; the invisible ghost is
removed. Post-clean: **26** stray low-alpha pixels inside the 2 px tolerance
band, **0** painted canvas-edge pixels.

This is a real deviation from "ship the candidate as-is", so it is called out
here for owner review rather than buried: **the file we serve is V3 with its
veil removed, not the untested export.**

### Derivatives and budget

`tmp/pa03-cloudbank-derivatives.mjs`, crop 1430 × 528 (the visible bbox):

| Width | AVIF | WebP |
| ---: | ---: | ---: |
| 320 | 5,310 B | 8,110 B |
| 640 | 12,171 B | 18,630 B |
| 960 | 20,317 B | 33,976 B |

Registered as `cloud-bank-v3` (revision 3) in `src/lib/brandIllustrations.ts`
with the master's SHA-256 and the crop, so `tests/brand-assets.test.ts` pins
bytes, format, dimensions, aspect ratio and the content-hashed filename like
every other approved asset.

At runtime the browser requested **exactly one** bank file at every desktop
width tested — `cloud-bank-960.*.avif`, 20,317 B — comfortably inside the
handoff's ≤35 KB additional above-fold decoration. Phones request none.

### Both polka layers, independent and accent-free

| Layer | Geometry | Cozy Day | Movie Night |
| --- | --- | --- | --- |
| PA-R01 disc pattern (`.stage-disc::before`) | 3 px dots / 16 px grid phone, 3.5 px / 18 px desktop | `#fff1d4` @ 0.83 | `#e8c79b` @ 0.59 |
| PA-R01 stage halo (`.stage-halo`) | 18 px grid, round mask, **tablet/desktop only** | 0.44 | 0.30 |
| PA-R02 surrounding field (`.stage-texture`) | 2.5 px / 21 px phone, 22 px desktop, two-axis mask | `#f0d5ae` @ 0.76 | `#e8c79b` @ 0.47 |

All six values are scene tokens inside the scoped `.storefront-stage` blocks
and never read `--accent-ramp-*`, `peach` or `coral` — the same D1 rule the sky
already had, now enforced for the dots by the extended guard suite.

### Live Thai typography

* One `<h1>`, two live spans, approved copy, unchanged reading order.
* `-webkit-text-stroke` drawn **behind** the fill via `paint-order: stroke fill`:
  1.5 px phone, 3 px desktop; cream stroke in Cozy Day, deeper cocoa in Movie
  Night (`--stage-headline-stroke`).
* Second line tilts **2° on desktop only**, using `rotate:` rather than
  `transform:` — the containing-block guard reads `transform:` declarations, and
  this element is not an ancestor of the sticky bar anyway.
* Measured: 27.2 px at 320–430, 70.4 px at 768, 76 px at 1280–1440 (the
  concept's 70–78 px band).
* Desktop-only Crown Vol. 2 punctuation sits left of the wordmark column, clear
  of Thai marks; it is `aria-hidden` decoration, never part of the mark.

### Header brand signature (PA-R03)

| | Phone | Desktop |
| --- | ---: | ---: |
| Mark | 31 px | 38 px |
| Lockup gap | 4 px | 8 px |
| Circular plate | removed | removed |

Sizes live in `.nav-brand-mark` so an administrator upload and the built-in
face stay identical. The 44 px menu target, bar height (`h-14` / `md:h-16`),
sticky offset and every action are unchanged; the mark gets a 0.5 px optical
lift to meet the Mitr cap height. The footer now uses the same lockup and the
same plate-less mark, so the page has one signature at both ends.

### Starting-price guard

`price` renders only when it is a finite number greater than zero:

```ts
const hasPrice = typeof price === 'number' && Number.isFinite(price) && price > 0;
```

No placeholder amount is ever printed. With the fixture's 39 products the line
renders (verified in all 14 captures); the absent path is code- and
test-verified, not forced at runtime, because forcing it would require editing
catalogue data.

---

## 3. PI-02 — illustrated sections

**Category environments.** Each approved object now stands on its own miniature
scene: a tinted hill (`.cat-env-hill`), a clipped dot field (`.cat-env-dot`) and
the approved Cloud Vol. 1 above it. Tints are per-category scene values —
rose / muted pink / warm gold / lavender by day, four cocoa variants by night —
declared on the existing `.tile-*` classes.

Administrator precedence is untouched: the environment block renders **only**
when the tile shows approved category art (`illustration`), so an admin image
keeps its own slot, fitting and alt behaviour, and an unknown slug keeps the
runtime icon resolver with no invented art.

Art grows from 40 → 48 px and 56 → 64 px inside the existing container queries;
the copy's reserved padding moves with it, so text can never sit under art.

**Purchase steps.** Phone: three 77 px cards with the approved pose above a
concise live label (the concept's narrow composition; it replaced the old
56 px inline strip). Desktop: a 106 px padded art box with a low hill, 76 px on
the tablet grid. Step numbers and copy remain live text; the arrow flow is still
decorative and only appears when the cards sit side by side.

Two capture-driven fixes came out of this batch:

1. The count line was indented past the icon (`pl-11`), leaving ~57 px on a
   390 tile; "มากกว่า 31 รายการ" broke into three lines. It now starts at the
   tile's own padding, as the concept draws it, and stays on one line.
2. "เครื่องมือ" still wrapped beside the reserved art column, so the phone chip
   steps to 32 px and the label to 13 px (`md` keeps 36 px / 14 px).

---

## 4. PI-03 — homepage polish

* **Product cards** — warm inset edge plus one shallow matte offset
  (`.product-card-premium`), and the live price leads the card at display
  weight with `tabular-nums` instead of a small sunken pill. Discount, comparison
  price, stock, favourite, quick view, purchase and every destination are
  unchanged, and **Product Frame geometry is not touched**: the square canvas,
  68 % backing plate, central 60 % image slot, preset selection, schedule and
  failure fallback all still come from `ProductFrame`.
* **Promotional banner** — Sleeping V2 now rests on a dotted dawn
  (`.promo-dawn`) with an independent glow (`.promo-glow`) and the approved
  heart beside the pose. Both layers sit over the configurable band colour, so an
  administrator tone or content change moves the ground and leaves the ornament
  alone. Toggle-off still renders nothing at all.
* **Footer storytelling** — Celebrate V5 beside a short live thank-you line on a
  dotted crest above the cocoa bank, placed after the FAQ and before the footer
  links. Footer navigation, contact channels, legal links and the admin mark are
  untouched.
* **Organic continuity** — the stage field, the trust band, the recede gradient,
  the promo dawn, the thank-you crest and the footer hill now share one dot
  pitch family and one hill language, so the page reads as one drawing.

---

## 5. PI-04 — measurements

`tmp/pa03-capture.mjs` against a production build on `127.0.0.1:4301`
(`tmp/pa03-captures/report.json`, 14 runs). The fixture carries a **124 px
announcement strip** above the hero, so fold numbers are read against the
first-visit contract (heading ≤ 700, first tile ≤ 720); subtracting 124 gives
the returning-visit figure.

| Width | Theme | h1 top | Category heading | First tile | Hero art | Header mark | Bank | Console errors | Overflow |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| 390 | light | 201 | 680 | **713** | 140 | 31 | off | 0 | none |
| 390 | dark | 201 | 680 | **713** | 141 | 31 | off | 0 | none |
| 430 | light | 180 | 658 | 691 | 140 | 31 | off | 0 | none |
| 430 | dark | 180 | 658 | 691 | 141 | 31 | off | 0 | none |
| 768 | light | 132 | 1,145 | 1,184 | 364 | 38 | 333 × 123 | 0 | none |
| 768 | dark | 132 | 1,145 | 1,184 | 367 | 38 | 333 × 123 | 0 | none |
| 1280 | light | 151 | 868 | 908 | 364 | 38 | 555 × 205 | 0 | none |
| 1280 | dark | 151 | 868 | 908 | 396 | 38 | 555 × 205 | 0 | none |
| 1440 | light | 151 | 868 | 908 | 364 | 38 | 580 × 214 | 0 | none |
| 1440 | dark | 151 | 868 | 908 | 386 | 38 | 580 × 214 | 0 | none |

320 and 360 are outside the fold contract and are recorded, not claimed:
first tile **783** / **760**, category heading 750 / 727.

Also measured in every run: no page-wide horizontal overflow, zero console
errors, zero failed requests (Next's self-cancelled `_rsc` prefetches excluded),
exactly one cloud-bank request on desktop widths, and the computed paint of both
dot layers matching the table in §2 in both themes.

The 390 fold owes ~8 px to the recede band's phone padding and ~4 px to the
stage's bottom padding — both given back so the **real** chrome (a live
announcement strip) still lands the first tile inside 720. The concept's tile
budget was measured against a shorter chrome.

---

## 6. Checks run

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm run lint` (`eslint . --max-warnings=0`) | 0 warnings, 0 errors |
| `npx vitest run` (full unit suite) | **1,518 passed**, 5 skipped, 0 failed (157 files) |
| `tests/storefront-stage.test.ts` | 18/18 (7 new PA-03 contracts) |
| `tests/brand-assets.test.ts` | 10/10 (21 approved assets, bank included) |
| `npx next build` | success |
| `tmp/pa03-cloudbank-audit.mjs` | veil measured before any encode |
| `tmp/pa03-cloudbank-derivatives.mjs` | 6 derivatives, 0 canvas-edge paint |
| `tmp/pa03-cloudbank-proof.mjs` | clean cutout on cream, rose, cocoa |
| `tmp/pa03-capture.mjs` | 14 renders, 0 console errors, 0 failed requests, no overflow |
| `npx playwright test --workers=1` (full E2E, 266 cases) | **253 passed**, 10 skipped, 3 failed — triaged in §6.1 |
| `tmp/nk-seed-verify.mjs` (promo + FAQ lanes, state restored) | promo 192 px @390 / 379 px @1440, dawn 18 px grid + glow + heart + CTA; FAQ 2 rows; fixture restored (`remainingKeys: []`), 0 console errors |

### 6.1 The three E2E failures, triaged

None of them is a PA-03 regression; each was re-run alone and explained from
the page state or the source.

| Failure | Cause | Verdict |
| --- | --- | --- |
| `smoke.spec.ts › navbar search is keyboard operable too` (android-chrome **and** iphone-safari) | The mobile `เปิดค้นหา` opener lives in the fixed taskbar, and a fresh mobile context has the cookie banner open — `html[data-consent-open='1'] nav[data-mobile-taskbar] { display: none }`. The failure snapshot shows the banner open and no taskbar in the a11y tree. Reproduced standalone. | Pre-existing consent/spec interaction, not a reduced target. The desktop project passes. A spec-side fix (dismiss consent first) is out of this batch's scope. |
| `admin-search-history-reveal.spec.ts › support_agent searches by email and order number` | The spec waits for `ไม่พบคำสั่งซื้อในสถานะนี้`; the admin page renders `ไม่พบคำสั่งซื้อที่ตรงกับตัวกรอง` (`src/app/management/orders/page.tsx:548`). The expected string exists nowhere in `src/`. | Stale spec at HEAD `7ef2886`, entirely outside this diff (no management file was touched). |

New guard contracts (`tests/storefront-stage.test.ts`): both dot layers are
declared as fixed scene values and never accent-derived; the halo is absent
below `md`; the headline strokes behind the fill and tilts with `rotate`; the
bank is registered, budget-capped, absolutely positioned and phone-free; the
starting price is guarded; the header mark is 31/38 px with no plate; the Poke
interaction still has exactly one labelled control and one live region.

---

## 7. Not verified (and why)

| Item | Status |
| --- | --- |
| Administrator configuration matrix | **Partially verified.** `nk_e2e` carries only `manual-transfer` and `store-info`, so the OFF lanes are what the normal captures show. The promo banner and FAQ lanes were exercised by temporarily adding those two settings, rendering the real homepage in both themes, then deleting them (state restored, `remainingKeys: []`). The admin **path** itself was not driven: that needs credentials and UI writes. |
| Mascot override | Not exercised. `SiteMascot`/`MascotArt` precedence is unchanged and the override path is untouched, but no upload was performed. The header/footer lockup now sizes both the built-in face and an uploaded mark through one class, so an override inherits the 31/38 px treatment. |
| Product Frame enabled/disabled | Not exercised. `ProductFrame` was not modified; the card only wraps it as before. The fixture has no frame eligibility table or preset rows, so both lanes need owner-side data. Worth one explicit pass in the acceptance run. |
| Live header theme switching | Both themes captured through the stored-theme path; the toggle itself was not clicked. |
| Physical handset | None available. Chromium at DPR 2 only. |
| Reduced motion | Guarded in source and covered by the existing motion tests; not re-captured visually this batch. |
| Two stale/pre-existing E2E specs | Left untouched rather than weakened — see §6.1. |

---

## 8. Boundaries honoured

* Approved brand masters untouched (byte-identical); only new derivatives added.
* Product Frame geometry, eligibility, schedule and fallback untouched.
* Scoped administration styling untouched — every new rule is scoped to the
  storefront stage, the homepage tiles, the promo band or the footer.
* Shopping functionality untouched: no cart, checkout, price, coupon, payment or
  fulfilment code was edited.
* Capture guard, stash, all six worktrees and both collaboration checkouts are
  as they were; `docs/review/sprint-01-integrated/capture.mjs` stays
  deliberately uncommitted.
* No new Easter eggs (the guard asserts exactly one Poke control), no seed
  collection, no arcade content, no unauthorised artwork, no financial logic,
  no production database change, no push, no deployment.

---

## 9. Reviewing this

1. `git log --oneline 7ef2886..HEAD` — three local commits: the implementation,
   the guard suite, then this report. Nothing is pushed.
2. `tmp/pa03-captures/390-{light,dark}.png` and `1440-{light,dark}.png` — the
   composed page in both themes.
3. `tmp/pa03-cloudbank-proof.png` — the shipped bank on cream, rose and cocoa.
4. `tmp/pa03-captures/report.json` — every measurement quoted above.
5. Side-by-side with `…/premium-art-direction-03/09-responsive-themes/` and the
   PA-01 reference.
