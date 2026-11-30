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
(`tmp/pa03-captures/report.json`, 14 runs).

**Fold-contract reconciliation (2026-11-28).** `docs/spec/nk-01-mobile-homepage.md`
§2.2/§2.3 defines two budgets at 390×844: a **returning** visitor has heading
≤ 562 and first tile ≤ 720, and a **first visit** has heading ≤ 700 and first
tile ≤ 720. The extra band is the in-flow **consent strip**, not an
announcement strip — while consent is pending the announcement is suppressed
(§2.3). The table below was captured with that band present, so it is the
first-visit state; subtracting the band gives the returning figure. Both
budgets were re-measured on the settled page in §10: returning 556 / 589,
first visit (consent 99 px) 680 / 713.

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
stage's bottom padding — both given back so the **real** first-visit chrome
(the in-flow consent strip) still lands the first tile inside 720. The
concept's tile budget was measured against a shorter chrome.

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
| `npx vitest run` (after the acceptance corrections, §10) | **1,518 passed**, 5 skipped, 0 failed (157 files) |
| `npx playwright test --workers=1` (after the acceptance corrections, §10) | **256 passed**, 10 skipped, 0 failed |
| `tmp/pa03-acceptance.mjs` (theme, motion, fold, admin, mascot, frames, perf) | 7 phases green, state restored — §10 |
| `tmp/nk-seed-verify.mjs` (promo + FAQ lanes, state restored) | promo 192 px @390 / 379 px @1440, dawn 18 px grid + glow + heart + CTA; FAQ 2 rows; fixture restored (`remainingKeys: []`), 0 console errors |

### 6.1 The three E2E failures, triaged

None of them is a PA-03 regression; each was re-run alone and explained from
the page state or the source.

| Failure | Cause | Verdict |
| --- | --- | --- |
| `smoke.spec.ts › navbar search is keyboard operable too` (android-chrome **and** iphone-safari) | The mobile `เปิดค้นหา` opener lives in the fixed taskbar, and a fresh mobile context has the cookie banner open — `html[data-consent-open='1'] nav[data-mobile-taskbar] { display: none }`. The failure snapshot shows the banner open and no taskbar in the a11y tree. Reproduced standalone. | Pre-existing consent/spec interaction, not a reduced target. The desktop project passes. A spec-side fix (dismiss consent first) is out of this batch's scope. |
| `admin-search-history-reveal.spec.ts › support_agent searches by email and order number` | The spec waits for `ไม่พบคำสั่งซื้อในสถานะนี้`; the admin page renders `ไม่พบคำสั่งซื้อที่ตรงกับตัวกรอง` (`src/app/management/orders/page.tsx:548`). The expected string exists nowhere in `src/`. | Stale spec at HEAD `7ef2886`, entirely outside this diff (no management file was touched). |

**All three were closed in §10.6** (2026-11-28): the two phone searches seed
the stored consent before opening the taskbar (no assertion relaxed), and the
stale empty-state string now matches the filtered copy the page actually
renders. The full suite is green after the corrections.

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
| Administrator configuration matrix | **Now verified end to end — §10.2.** The appearance panel was saved through its own form, reloaded, and the storefront read the new accent ramp and durations. The promo/FAQ lanes remain the temporary-row exercise from §6. |
| Mascot override | **Now verified — §10.3.** Real upload through the admin image field, measured in the header and footer at both widths, then removed through the panel. |
| Product Frame enabled/disabled/scheduled/broken image | **Now verified — §10.4.** All four states plus the dark-theme overlay and the expiry fallback. |
| Live header theme switching | **Now verified — §10.1.** The real toggle was clicked, reload persistence and both themes' painted surfaces were read. |
| Physical handset | None available. Chromium at DPR 2 only. |
| Reduced motion | **Now verified — §10.5.** Emulated `prefers-reduced-motion: reduce`: animations clamp, decorative layers and content remain. |
| Two stale/pre-existing E2E specs | Fixed at the spec level without weakening assertions — §10.6. |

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
6. `tmp/pa03-acceptance/report.json` — the acceptance-closure measurements in
   §10, and `tmp/pa03-acceptance/*.png` — the same states as pictures.

---

## 10. Acceptance closure (2026-11-28)

Starting checkpoint `99c5777`. Harness: `tmp/pa03-acceptance.mjs`, results in
`tmp/pa03-acceptance/report.json`, pictures in `tmp/pa03-acceptance/`. Fixture
identity asserted before any write: host `lDICKSPICY-OHM`, database `nk_e2e`,
MariaDB 10.4.32. Every write was restored — settings keys back to
exactly `manual-transfer` + `store-info`, `uploadsRemoved: 1`,
`mediaRestored: true`, the borrowed product image back to `null`.

### 10.1 Live header theme switching

The real header toggle was clicked (not just a stored-theme render):

| Step | `data-theme` | `nk-theme` | body | stage base | mark |
| --- | --- | --- | --- | --- | --- |
| First paint | light | — | `rgb(255,247,237)` | `rgb(251,227,215)` | 38 px |
| Toggle clicked | dark | `dark` | `rgb(56,41,31)` | `rgb(59,42,33)` | 38 px |
| Reloaded | dark | `dark` | `rgb(56,41,31)` | `rgb(59,42,33)` | 38 px |
| Toggle back | light | `light` | `rgb(255,247,237)` | `rgb(251,227,215)` | 38 px |

The button's accessible name flips `สลับเป็นโหมดมืด` ↔ `สลับเป็นโหมดสว่าง` with
the theme, and the choice survives a reload.

### 10.2 Administrator configuration save → reload → storefront

Signed in as the fixture super-admin (password + TOTP computed from the stored
secret), `/management/settings?tab=appearance`, chose **กุหลาบน้ำนม**
(`#F43F5E`) and **เร็ว**, then the page's own header save:

* persisted row: `{"accent":"#F43F5E","speed":"fast"}`;
* after a full reload both choices still report `aria-pressed="true"`;
* the storefront reads `--accent-ramp-500: 243 38 73`,
  `--duration-interactive: 250ms`, `--animate-page-duration: 150ms`.

The row this created was deleted afterwards (the fixture shipped with no
`appearance` row), and the pre-existing rows were left untouched.

### 10.3 Mascot override

A real 128 px PNG was uploaded through the panel's image field, which saves as
an image op:

| State | Header | Footer lockup | Row |
| --- | --- | --- | --- |
| 1440, override | `img` `/api/v1/images/…`, **38 × 38** | `img`, 38 px | `mascotUrl: /api/v1/images/…` |
| 390, override | same `img`, **31 × 31** | `img`, 38 px | same |
| Removed via panel | built-in `svg`, 38 px | no `img` | `mascotUrl: null` |

The uploaded file was deleted from `storage/media` at the end. **Test-isolation
incident (2026-11-28):** the upload route runs the app's own opportunistic
`pruneOrphanImages`, which deleted unreferenced files **older than 24 hours**
from the shared `storage/media/`. The fixture held only such debris — all 39 products are
image-less and the only settings rows are `manual-transfer`/`store-info`, so no
row referenced any of those files. No referenced file and no database row was
removed; this is the app's designed cleanup on upload, not a harness delete,
and it is not restorable (the bytes are gone).

### 10.4 Product Frame states

The fixture catalogue has no product images (cards show the approved category
art), so one product borrowed the shipped
`/brand/category-music-256…webp` for this phase and was restored to `null`.
All states then resolved from the `productFrames` SiteSetting:

| State | Framed cards | Preset / overlay | Product image |
| --- | ---: | --- | --- |
| `enabled: false` | **0** | — | visible, unchanged |
| manual + product override | 1 | `pf-03`, `…-v3-light-256w…webp` | visible |
| scheduled, window running (product inherits) | 1 | `pf-04` | visible |
| scheduled, window **expired** | 1 | falls back to `pf-01`, not the finished campaign | visible |
| overlay requests aborted | 1 container | overlay dropped (`0` matching `img`) | visible, card link still works |
| dark theme | 1 | `…-v3-dark-256w…webp` | visible |

So enabled/disabled, manual, running and expired schedules, the theme-correct
file and the broken-image fallback are all exercised on the real storefront,
not just in unit tests.

### 10.5 Reduced motion

Emulated `prefers-reduced-motion: reduce` with no site override:
`html` carries no `data-motion`, the page wrapper animates for `1e-05s` with
`transform: none`, the headline stays at `opacity: 1`, and both polka layers
keep painting (`.stage-disc` and `.stage-texture` radial gradients), with all
five category tiles present. The motion toggle correctly reports
`อนิเมชันตามระบบ`.

### 10.6 The three E2E failures, closed

| Failure | Resolution | Coverage |
| --- | --- | --- |
| `smoke.spec.ts › navbar search is keyboard operable too` (android + iphone) | The first-visit consent strip puts the taskbar aside by design. The spec now seeds the stored consent and reloads — the same returning-visitor pattern `touch-targets.spec.ts` uses, because a click before hydration is a no-op on WebKit. | Unchanged: the phone search sheet still has to open and produce a suggestion link, on both engines. |
| same, iphone only (after the first fix) | The accept button may not be mounted yet when the mobile branch runs, so the seed must not depend on its visibility. | Unchanged. |
| `admin-search-history-reveal.spec.ts › support_agent searches by email…` | The filtered empty state is `ไม่พบคำสั่งซื้อที่ตรงกับตัวกรอง`; the spec expected a string that exists nowhere in `src/`. The assertion now names the real filtered-empty copy. | Unchanged: still asserts the empty state and that the fixture order is gone. |

Full suite after the corrections: **256 passed, 10 skipped, 0 failed**
(`tmp/pa03-acceptance-e2e-final.log`), unit suite **1,518 passed, 5 skipped,
0 failed**.

Two further races surfaced in the same run and were fixed at their cause,
not by loosening the gates:

* **`/account/login hydrates`** clicked the server-rendered password toggle
  before the island had attached — a no-op that the old 15s wait could not
  distinguish from a broken island. The test now retries the interaction until
  the label actually flips (`toPass`, 30s), which is a stronger proof of
  post-hydration interactivity.
* **`safe-area plumbing`** caught a real Android-Chrome defect: `theme-init.js`
  added the Chromium-only `interactive-widget` hint and deduped the viewport
  meta at load, but React inserts its own tag *after* that task. Measured one
  tag at load, two from +50ms and still two at +3s. The script now watches
  `document.head` with a `MutationObserver` and drops the duplicate whenever it
  appears; the same probe then reads exactly one tag at 0/50/200/1000/3000ms,
  and the test passed three consecutive runs. The gate itself now asserts
  exactly one tag, so it can never silently pass on a transient state again.

One fixture hazard worth recording: **two full suites inside the same
30-minute window exhaust the in-memory admin limiter** — `/api/v1/auth/admin/login`
and `/2fa` are `30 / 30 min / IP`, the counter is a per-process Map, and the
second pass then fails six admin specs at the 2FA step (or 401) without a code
regression. Restarting `next start` clears the Map; the eight affected tests
(`management`, `order-refund-resend`, `purchase-flow`) all passed on the fresh
process (`tmp/pa03-failed-recheck.log`), and the authoritative run above was
taken after that restart. No assertion was skipped or relaxed.

### 10.7 Fold contract reconciled and re-measured

`nk-01` §2.2/§2.3 is the contract: **returning** heading ≤ 562 / tile ≤ 720;
**first visit** heading ≤ 700 / tile ≤ 720, where the extra band is the
in-flow **consent strip** (the announcement is suppressed while consent is
pending). Measured on the settled page at 390×844:

| State | Band | Category heading | First tile | Verdict |
| --- | ---: | ---: | ---: | --- |
| Returning | — | **556** (≤ 562) | **589** (≤ 720) | pass |
| First visit | consent 99 px | **680** (≤ 700) | **713** (≤ 720) | pass |

§5's earlier wording called the 124 px band an announcement strip and derived
the 700 budget from it; the numbers themselves were first-visit numbers and
the budget was already the one in the gate. Corrected there, measured again
here. The E2E fold test still enforces both budgets and the 124/140 px cap on
the band.

### 10.8 Final asset and performance budgets

Cold loads, no cache reuse, `deviceScaleFactor: 1`
(`report.json → phases.performance`):

| View | LCP | Doc | JS | CSS | Images | Fonts | Total | Hero | Bank |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 390 light | 240 ms | 44.9 KB | 177.3 KB | 24.4 KB | 86.0 KB | 298.9 KB | 592.3 KB | 7.4 KB | none |
| 390 dark | 320 ms | 45.0 KB | 177.3 KB | 24.4 KB | 85.7 KB | 298.9 KB | 592.0 KB | 7.4 KB | none |
| 1440 light | 248 ms | 44.6 KB | 177.3 KB | 24.4 KB | 127.5 KB | 298.9 KB | 633.4 KB | 19.5 KB | 20.6 KB |
| 1440 dark | 528 ms | 45.0 KB | 177.3 KB | 24.4 KB | 127.2 KB | 298.9 KB | 633.1 KB | 19.5 KB | 20.6 KB |

Budgets: phone hero ≤ 60 KB (7.4), desktop hero ≤ 100 KB (19.5), Cloud Bank
V3 ≤ 35 KB (20.6) — all met. Phones request no bank; desktop makes exactly one.
No third-party scripts. Zero console errors and zero unexpected failed
requests across the load runs, and scrolling to the end adds no new image
weight beyond lazy content. (The broken-image probe in §10.4 logs exactly one
intentional `ERR_FAILED` for the aborted overlay; it is not part of these
loads.)

### 10.9 Coordination with the independent visual review

No Codex review artefact exists in this workspace (searched the repository and
the review folders), so there was nothing to merge or answer. This closure
changed no visual design: the only code changes are the two E2E spec strings
and their consent setup. For that independent pass, the evidence to review is
`tmp/pa03-acceptance/report.json` plus the four state screenshots
(`theme-toggle.png`, `390-reduced-motion.png`, `390-first-visit.png`,
`admin-appearance.png`, `frame-broken.png`) and the existing captures in §9.

### 10.10 What changed in this closure

Only what the acceptance work required:

* `e2e/smoke.spec.ts` — consent seeding for the phone search opener; the
  hydration retry loop.
* `e2e/admin-search-history-reveal.spec.ts` — the real filtered-empty string.
* `e2e/touch-targets.spec.ts` — asserts exactly one viewport meta.
* `public/theme-init.js` — the MutationObserver that removes the duplicate
  viewport tag React inserts after load (Android Chrome only path).
* this report — §5 wording corrected, §6.1 closed, §7 updated, §10 added.

Fixture note: the mascot upload ran the product's own orphan-image prune and
removed unreferenced `storage/media` debris older than 24h (see §10.3). The
database was fully restored: only `manual-transfer` and `store-info` settings,
39 products / 6 categories, the borrowed `imageUrl` back to `null`, and no
`productFrames`/`appearance` rows.

No visual design, brand master, Product Frame geometry, admin styling or
shopping path was touched. Nothing is pushed or deployed. The pre-existing
`docs/review/sprint-01-integrated/capture.mjs` change remains uncommitted.

### 10.11 Remaining blockers

* **Physical handset** — none available; Chromium at DPR 2 and the WebKit
  phone project only.
* **Codex's independent visual verdict** — external to this workspace.
* **Push / deployment** — not authorised; everything stays local.
* The browser engine matrix is the same one the repo's E2E suite uses; no new
  device or engine was added.

---

## 11. PI-R01 — hero mascot orientation (2026-11-28)

> **SUPERSEDED 2026-11-30 — see §14.** The orientation decision recorded in
> this section and in §12 (that removing the R8 mirror matched the approved
> artwork) is withdrawn by the owner's production visual acceptance: the hero
> must face the headline, which is the master mirrored. The text below is kept
> unchanged as the historical record; the current contract is the opt-in
> `facesLeft` flip in §14.

Client feedback takes precedence over the Codex visual recommendations. The
overall direction is accepted and the proposed nine-point refinement scope was
**not** executed. The only visual change is the hero mascot's orientation.

### Root cause: an existing mirror, not a missing one

`HeroMascotPoke` asked `MascotArt` for `mirrored`, and `MascotArt` applied
`-scale-x-100` to the raster `<img>` (the R8 presentation flip). The approved
PA03 hero reference faces the same way as the source file — remote in the
viewer's right paw, popcorn bucket on the viewer's left — so that transform
was turning the hero *away* from the reference. The fix is therefore the
removal of the existing flip, not a second flip on top of it.

### What changed

* `src/components/home/HeroMascotPoke.tsx` — no `mirrored` prop.
* `src/components/brand/MascotArt.tsx` — the prop and the horizontal scale are
  gone; the admin-override branch (`SiteMascot`) still returns before any
  raster styling, so an uploaded mascot keeps the owner's own orientation.
* `tests/storefront-stage.test.ts` — a PI-R01 contract: the hero never asks for
  a mirror, `MascotArt` contains no `-scale-x-`/`scaleX(`, and the override
  branch comes before the raster wrapper.

Nothing else in the hero changed: Cloud Bank V3, both polka layers, the stroked
typography, crown, trust band, bank geometry and the responsive sizes are
untouched. No new artwork, asset or feature.

### Verification

`tmp/pir01-orientation.mjs` rendered the real homepage at 390 and 1440 in both
themes (`tmp/pir01/*.png`, `tmp/pir01-server.log`):

| Width | Theme | Hero art | `transform` | `scale` | Box |
| ---: | --- | --- | --- | --- | --- |
| 390 | light | `hero-960…webp` | none | none | 140 × 140 |
| 390 | dark | same | none | none | 140 × 140 |
| 1440 | light | same | none | none | 364 × 364 |
| 1440 | dark | same | none | none | 364 × 364 |

The element screenshots (`tmp/pir01/compare-current-390.png` and
`-1440.png`) show the reference orientation: remote right, popcorn left, with
the composition and decor unchanged around it.

**Administrator override.** Re-ran `tmp/pa03-acceptance.mjs` with a real upload:
the hero swaps to the uploaded image (`heroPicture: false`, `heroSrc:
/api/v1/images/…`) with an identity matrix (`matrix(1, 0, 0, 1, 0, 0)`), header
38 px desktop / 31 px phone, footer 38 px. Removing the override restores the
raster with `transform: none` and the built-in header SVG. State restored as in
§10 (only `manual-transfer` + `store-info` remain).

### Gates after the change

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm run lint` | 0 warnings, 0 errors |
| `npx vitest run` | **1,519 passed**, 5 skipped, 0 failed (157 files; +1 PI-R01 contract) |
| `npx next build` | success |
| Full Playwright suite | **256 passed**, 10 skipped, 0 failed (`tmp/pir01-e2e.log`) |
| Acceptance harness rerun | theme, motion, fold, admin, mascot, frames and perf all unchanged (§10) |

The fold still measures 556 / 589 returning and 680 / 713 first visit; no asset
byte changed, so the §10.8 performance numbers stand. Nothing is pushed or
deployed.

### Remaining blockers (unchanged)

* **Physical handset verification — outstanding.** None is available in this
  workspace; everything above is Chromium at DPR 2 plus the WebKit phone
  project. Real notch insets, the collapsing URL bar, the on-screen keyboard,
  HEIC/Photos picking and the actual iOS render still need hardware.
* Codex's independent visual verdict — received by the owner; no further
  creative review is required or performed here.
* Push / deployment — not authorised.

---

## 12. Final closeout — orientation re-verification (2026-11-28)

> **SUPERSEDED 2026-11-30 — see §14.** The measurements below compare the
> shipped art against a PA03 study composited from that same art, so they
> cannot see a direction error against the owner's approved storefront. The
> direction verdict in §12.1 is withdrawn; §14 records the corrected result.

The owner's checkpoint `38497b8` predates the orientation fix. The work tree
already carries it as `349cd20`; **a build from `38497b8` still shows the
mirrored art, and `349cd20` is the delivered correction.** No further visual
change was needed, and none was made in this closeout.

### 12.1 Does the hero face the approved PA03 direction? Yes — measured

`tmp/pir01-direction-metric.mjs` finds the dark remote's centroid and the orange
fur's centroid in an image; a positive difference means the remote is on the
viewer's right, which is the PA03 direction (and the owner target's).

| Image | Remote − fur | Direction |
| --- | ---: | --- |
| Approved PA03 hero study (`02-hero/hero-light.png`) | **+93 px** | remote-right |
| Shipped source art (`hero-960…webp`) | **+58 px** | remote-right |
| Same art mirrored (the old R8 state) | **−58 px** | remote-left |
| Current build, 1440 light (screen) | **+97…+103 px** | remote-right |
| Current build, 390 light (screen) | **+35 px** | remote-right |
| Owner target sheet (`original-is02-pa03.png`, left panel) | **+123 px** | remote-right |

For the rendered builds the script also measures the **decoded art itself** on
a canvas, so the theme's stage colour cannot reach the centroids:

| Width | Theme | Art delta | Direction | CSS transform |
| ---: | --- | ---: | --- | --- |
| 390 | light | **+21 px** | remote-right | none |
| 390 | dark | **+21 px** | remote-right | none |
| 1440 | light | **+52 px** | remote-right | none |
| 1440 | dark | **+52 px** | remote-right | none |

The PA03 study, the source file, the owner target and both rendered themes at
both widths agree. The mirrored control is the only one that disagrees — it is
the direction the build had before `349cd20`. `tmp/pir01/direction-comparison.png`
shows the study, the source art and the current render side by side; viewport
screenshots for all four combinations are in `tmp/pir01/`.

**Administrator uploads are untouched:** with a real upload the hero renders
the uploaded file with an identity matrix (`matrix(1, 0, 0, 1, 0, 0)`), so the
owner's own art keeps its orientation (§11).

### 12.2 Test-isolation incident and the new requirement

The mascot upload verification in §10.3 triggered the application's own
`pruneOrphanImages`, which deleted unreferenced files older than 24 h from the
**shared** `storage/media` directory. No database row referenced them (the
fixture has no product images and no image settings), so no real data was lost,
but the fixture files are gone and cannot be restored.

**Recorded as a test-isolation incident. Requirement for the future:** every
upload/delete verification must set `NK_MEDIA_DIR` to a throwaway directory
for its own run (for example `tmp/media-verify-<run>`), assert `mediaDir()`
resolves there before uploading, and compare the file listing before and after
so a prune can never touch shared fixture media. The same rule is recorded in
`docs/quality-gates.md` under PI-R01.

### 12.3 Boundaries and status

No redesign, new artwork, feature, push or deployment. The nine-point Codex
suggestions remain unexecuted by the owner's direction, and the independent
visual review is already with the owner. The only uncommitted file remains
`docs/review/sprint-01-integrated/capture.mjs`, as before.

Gates at `349cd20` (unchanged by this documentation-only closeout): `tsc` 0,
lint 0, vitest **1,519 passed / 5 skipped / 0 failed**, `next build` success,
full Playwright **256 passed / 10 skipped / 0 failed**. Physical handset
verification remains outstanding.

---

## 13. Workstream closure — 2026-11-28

**Accepted checkpoint: `4c0369f`.** PI-R01 is accepted and the client's hero
orientation correction is complete (§12.1). The appearance at this checkpoint is
frozen: this closure changes documentation only, not a byte of UI, CSS or
artwork.

**Status: the redesign implementation workstream is closed.** No further
implementation, redesign, artwork, feature work, push or deployment is in
scope. Codex's nine-point visual refinement proposal stays closed and is not
reopened.

### 13.1 Preservation record

Everything below was present and untouched at the moment of closure:

| Item | State |
| --- | --- |
| Branch | `redesign/nong-kati-2.0` at `4c0369f` |
| Commits | `1f1a983`, `38497b8`, `349cd20`, `8759f19`, `4c0369f` (plus the history behind them) — never rewritten, rebased or squashed |
| Approved assets | `assets-source/brand/provenance/design-references/premium-art-direction-03/` incl. `02-hero/hero-{light,dark}.png` and `01-reference/original-is02-pa03.png`; no derivative or master was re-exported during closure |
| Capture guard | `scripts/capture-review-screenshots.mjs` and `docs/review/sprint-01-integrated/capture.mjs` — unchanged; the latter remains the one uncommitted file, exactly as before |
| Stash | `stash@{0}` "On release/1.2.6-slip-recheck: certification work (2dfe5af)" — untouched |
| Worktrees | all eight checkouts left in place: `monitor-housekeeping-master`, `feature/claymorphism`, `corrective-commit` (detached), `feature/hero-redesign`, `feature/navbar-buttons`, `fix/payment-duplicate-hotfix`, `feedback-ci-fix` (detached), and this branch |

No production database was written and no fixture data was changed by this
closure.

### 13.2 Release-preparation requirements

These are **not** redesign work and were not executed here. They are the gates
the owner must clear before release preparation can be authorised and signed
off. Each is recorded with its acceptance evidence so it cannot be closed on an
assumption.

| ID | Requirement | Acceptance evidence |
| --- | --- | --- |
| **RP-01** | **Physical handset verification** | Real iOS Safari and Android Chrome runs at the frozen checkpoint: hero art and framing, notch/safe-area insets, collapsing URL bar, on-screen keyboard on search/cart/checkout, photo (HEIC) upload for mascot/product images, and touch targets. Emulation (Chromium DPR 2, Playwright WebKit) is supporting evidence only and cannot close this item. |
| **RP-02** | **Media-storage isolation enforcement** | Upload/delete verification runs with `NK_MEDIA_DIR` pointed at a per-run throwaway directory, with `mediaDir()` asserted before the first upload and a before/after file listing proving no shared fixture media was pruned. Recorded as a policy in `docs/quality-gates.md` (PI-R01); enforcement must exist as code or harness check before any upload test is run again — see the 2026-11-28 test-isolation incident (§12.2). |
| **RP-03** | **Repository security review** | A scoped review of the branch before release: secret/credential scan of tracked files and history, dependency advisories, auth and permission boundaries (admin session, 2FA, uploads), API route input handling and rate limits, and confirmation that no environment values entered the tree. Findings either fixed or explicitly accepted by the owner, with the review recorded. |
| **RP-04** | **Collaboration reconciliation** | Reconcile `redesign/nong-kati-2.0` with the concurrent lines of work still checked out (`feature/claymorphism`, `feature/hero-redesign`, `feature/navbar-buttons`, `fix/payment-duplicate-hotfix`, `corrective-commit`, `feedback-ci-fix`, `monitor-housekeeping-master`) and the `stash@{0}` certification work. Confirm nothing is lost, duplicated or silently reverted, then re-run the full gates on the reconciled head. |

### 13.3 Standby

Work stops here. The next action is the owner's separate release-preparation
authorization; until then this branch remains at `4c0369f`, unpushed and
undeployed, with the working tree holding only the pre-existing
`docs/review/sprint-01-integrated/capture.mjs` modification.

---

## 14. Production visual acceptance — orientation correction (2026-11-30)

After build #672 went live, the owner's production visual acceptance raised two
discrepancies against the approved artwork: the hero mascot must **face the
headline**, and the navigation brand mark must be the **approved mascot
artwork**. Both are code-level presentation/asset fixes; no artwork, no new
image, no redesign, nothing deployed.

### 14.1 What this supersedes

§11 and §12 recorded the opposite orientation verdict and are now marked
superseded in place, unedited below their banner. They were wrong for a
structural reason, not a measurement one: the PI-R01 check compared the shipped
master with a PA03 study that had been composited **from that same master**, so
both sides carried the same direction error and the comparison could only agree
with itself. The owner's reference is the approved storefront
(`01-reference/original-is02-pa03.png`, panel 1): popcorn on the viewer's right,
remote in the viewer's left paw, gaze toward the headline. The shipped master
is the reverse of that.

### 14.2 Hero — presentation flip, opt-in at one call site

* `src/components/brand/MascotArt.tsx` — a `facesLeft` prop applies
  `-scale-x-100` **to the `<img>`**, not to the `<picture>`. The `<picture>` owns
  `mascot-wave` / `mascot-poke`; a flip on the picture would be replaced by
  those keyframes mid-animation, and a flip on a transformed parent was how the
  R8 state ended up cancelling itself.
* `src/components/home/HeroMascotPoke.tsx` — the only `facesLeft` caller.
* The admin-override branch still returns before any raster styling, so an
  uploaded mascot keeps the owner's own orientation (`matrix(1,0,0,1,0,0)`).
* `tests/storefront-stage.test.ts` — the PI-R01 contract now encodes the
  corrected direction: the hero **must** ask for `facesLeft`, `MascotArt` must
  apply the flip on the `<img>` and not on the `<picture>`, and the override
  branch must stay above it. The gate was rewritten, not weakened.

### 14.3 Navigation — wrong asset, not a styling difference

`FacebookNavbar` drew the ClayIcons `HamsterFace` SVG — the pre-raster fallback
— while the admin shell and the login card already used the approved
`mascot-base` master (rev 3). A new client component `NavBrandMark` renders the
same registry entry (`BRAND_ILLUSTRATIONS['mascot-base']`, AVIF/WebP `<picture>`,
`<HamsterFace>` only as a decode fallback) inside the existing
`.nav-brand-mark` / `.nav-brand-optical` box, so the 38 px desktop / 31 px phone
size, the 44 px menu target, the 0.5 px optical lift and the admin-override
footprint are all unchanged.

### 14.4 Measured result (local production build of the candidate)

| State | Hero art | `<img>` transform | Layout box |
| --- | --- | --- | --- |
| 1440 light, resting | `hero-960…avif` | `matrix(-1, 0, 0, 1, 0, 0)` | 364 × 364 (offset) |
| 1440 dark, resting | same | `matrix(-1, 0, 0, 1, 0, 0)` | 364 × 364 |
| 390 light, resting | `hero-352…avif` | `matrix(-1, 0, 0, 1, 0, 0)` | 140 × 140 |
| 1440 poke, t = 70 ms | same | `matrix(-1, 0, 0, 1, 0, 0)` | picture `1.021` scale + −3.95 px Y |
| 1440 reduced motion | `hero-480…avif` | `matrix(-1, 0, 0, 1, 0, 0)` | picture `transform: none`, duration `1e-05s` |
| Nav, 1440 / 390 | `mascot-base-128…avif` / `-64…avif` | — | 38 × 38 / 31 × 31, lockup 135.4 / 115.9 × 44 |

Evidence sheets: `tmp/visual/hero-before-after.png`,
`tmp/visual/nav-before-after.png` (before side = build #672),
`tmp/visual/hotfix-cloudbank-alignment.png`,
`tmp/visual/hotfix-motion-orientation.png`,
`tmp/visual/hotfix-footer-mark-compare.png`; raw captures and the geometry dump
are `tmp/visual/ev-*.png` and `tmp/visual/hotfix-facts.json`.

### 14.5 Cloud Bank V3 alignment — unchanged, and it cannot move

| Element | 1440 light | 1440 dark | 390 |
| --- | --- | --- | --- |
| Cloud Bank V3 | x 747.6, y 299, 579.6 × 214 | identical | not rendered (phone keeps the Vol. 1 pair) |
| Stage disc | x 865.4, y 107, 344 × 344 | identical | 130.7 × 130.7 |
| Hero picture (offset box) | 364 × 364 | 364 × 364 | 140 × 140 |

The bank, the disc and the stage terrain are siblings of the art slot and were
not touched; the flip changes only the drawing inside the image's own box, so
the mascot keeps its seat on the disc and the bank keeps wrapping the foot of
the scene. Measured before/after by toggling the one class in the same build:
banks and discs byte-identical, `offsetWidth/offsetHeight` 364 × 364 in both.

### 14.6 Motion and reduced motion

The flip is on the `<img>`; every animation class is on the `<picture>`, so the
orientation survives both states. Verified from computed styles and
screenshots at t = 70 ms into `mascot-poke` (the poke also drew the three
footprints and the greeting), and with `prefers-reduced-motion: reduce`, where
the global rule clamps animation to `0.01 ms` and the picture's transform is
`none` while the image keeps `matrix(-1, 0, 0, 1, 0, 0)`.

### 14.7 Footer brand mark — discrepancy confirmed, then corrected on the owner's authorization

Compared against the approved `08-footer/thank-you-footer-light.png` study and
against the header it is meant to mirror (PA-R03: "the same mark as the header"):

| | Approved reference | Current footer (#672 = hotfix) | Hotfix header |
| --- | --- | --- | --- |
| Mark | face glyph on a rounded plate | ClayIcons `HamsterMascot` SVG, no plate | `mascot-base` raster |
| Box | plate ~46 × 52 | 38 × 34.2 at x 112 | 38 × 38 |

**Discrepancy confirmed:** the footer rendered the pre-raster ClayIcons SVG
through `SiteMascot`, i.e. the same class of fault as the navigation — it is not
the approved artwork and it no longer matched the corrected header. The first
pass left the footer untouched, awaiting the owner's decision.

**Owner authorized the correction on 2026-11-30** ("Footer uses the same
approved brand mark as the navigation"), so it ships in this same hotfix:

* `src/components/brand/NavBrandMark.tsx` now also owns the admin-upload branch
  (`useMascotUrl`, the same immutable `<img>` the navbar drew) and an optional
  `size` pin. The header and the footer resolve the mark through one component,
  so the artwork, the plate-less box, the 0.5 px lift and the owner's upload can
  no longer drift apart between the two ends of the page.
* `src/components/layout/Footer.tsx` renders `<NavBrandMark size={38} />` inside
  the unchanged `.nav-brand-lockup` instead of `SiteMascot`.
* `src/components/layout/FacebookNavbar.tsx` drops its own duplicate override
  branch and renders `<NavBrandMark />` (no size pin), so the header keeps the
  responsive 38 px desktop / 31 px phone box.
* `size={38}` pins PA-R03's measured signature at every width: the footer keeps
  the size build #672 serves, so the footer composition (thank-you scene, hills,
  columns, legal row, cloud/alignment) is preserved and only the drawing
  changes. The admin-uploaded mark still wins in both places, at the same box
  and in its own orientation.

### 14.8 Regression gates on this candidate

Run on the final candidate (**stamped production build**, served by `next start
-H 127.0.0.1 -p 4200` against the isolated `nk_e2e_hotfix` database):

| Gate | Result |
| --- | --- |
| `npm run lint` (`eslint . --max-warnings=0`) | 0 warnings, 0 errors |
| `npm run typecheck` (`tsc --noEmit`) | 0 errors |
| `npm test` (`vitest run`) | **1699 passed**, 5 skipped, 0 failed (169 files passed, 2 skipped) |
| `NEXT_PUBLIC_SITE_URL=https://nongkatistore.com npm run build` | success — `BUILD_ID STc27Tyvs1JrgGJMN1RGN`, `GIT_SHA 4f3a64d…`, `BUILD_NUMBER 674`, `VERSION 1.2.6`, stamps clean |
| `npm run test:e2e` (full Playwright: chromium + android-chrome + iphone-safari, `E2E_BASE_URL` → that `next start`) | **258 passed**, **0 failed**, 10 skipped (10.0 m, 268 specs) |

Every suite is green on the artifact itself, including the CSP-nonce assertions
in `e2e/smoke.spec.ts` that failed in the earlier run only because the E2E
harness started `next dev` (whose CSP has no per-request nonce and allows
`unsafe-inline`/`unsafe-eval`). Running the suite against `next start` of the
stamped build removes the harness artefact instead of suppressing it: no spec
was skipped, weakened or retried. The suite used a throwaway loopback database
(`nk_e2e_hotfix`); the shop and production databases were not touched.

### 14.9 Release preparation (prepared, NOT deployed)

The hotfix is five source files, one new component, one new component test and
the documents that record it — committed as **`4f3a64d`** on
`redesign/nong-kati-2.0`, not pushed and not deployed:

```
src/components/brand/MascotArt.tsx          (modified — facesLeft on the <img>)
src/components/home/HeroMascotPoke.tsx      (modified — passes facesLeft)
src/components/layout/FacebookNavbar.tsx    (modified — <NavBrandMark/> only)
src/components/layout/Footer.tsx            (modified — <NavBrandMark size={38}/>)
src/components/brand/NavBrandMark.tsx       (new — mark + admin-upload branch)
tests/storefront-stage.test.ts              (modified — corrected + footer contract)
tests/nav-brand-mark.test.tsx               (new — mark, upload, fallback, 38px pin)
docs/review/premium-integration-03-implementation.md  (§14)
docs/quality-gates.md                       (PI-R01 note + NAV-BRAND gate)
```

Release path, to be executed only on the owner's authorization, through the
console procedure that shipped #672 (`docs/deploy-nodejs-console.md`):

1. ~~Commit, build, pack~~ — **done locally, not pushed**: commit `4f3a64d`,
   `NEXT_PUBLIC_SITE_URL=https://nongkatistore.com npm run build` (stamps equal
   `4f3a64d`, clean), packed with `DRY_RUN=1 SKIP_BUILD=1 bash scripts/deploy-artifact.sh`.
   The identity to verify on the host is in §14.11.
2. Ship `nk-deploy.mjs` by temporary tag, then `--check` → `--migrate` → `--apply`.
   This hotfix adds **no migration**; `--migrate` is run only to prove the
   installed schema is current, and must report nothing pending.
3. `--apply` verifies the rollback copy before it moves `.next`, touches
   `tmp/restart.txt`, and prints `APPLY-RESULT PASS`.
4. Verify live: `/api/v1/version` shows the new build number/sha, `/api/v1/health`
   healthy with rising uptime, `/` `/api/v1/products` `/api/v1/categories` 200,
   then the two 1440/390 light/dark captures against §14.4's expectations.

**Rollback candidates, corrected (2026-11-30).** The immediate rollback for this
release is the **live #672 artifact** — `yh2mJwkQu8yZc00lkG9hm` /
`192fec312890b08caa3f287bf41249222820f81b` / build number 672, v1.2.6, artifact
commit `235ab8aa9335a08263eab2481449b7f5f0125270` — captured on the host as its
own verified copy **before** `.next` is moved. `.next.rollback-20261130050303`
is **not** #672: it holds build **#576** (`JBpY7G0ckMlV7w0pMDgXV` /
`e6d41cb5…`) and is retained as the earlier recovery artifact, not as this
release's rollback. Both stay until this release is accepted.

**PIX-I05:** remains disabled. `isDeliveryTemplatesEnabled()` reads
`NK_DELIVERY_TEMPLATES`, which is unset in production; this hotfix adds no
flag, no env var and no template route, and the release steps above change no
panel environment.

### 14.10 Boundaries of this change

No artwork, master or derivative was created, re-exported or edited — every
surface, the footer included, reuses the already-approved `mascot-base` rev 3
derivative. No admin-uploaded asset, SiteSetting, payment-integrity path (slip
verification, manual transfer, reconciliation), database schema or inventory
write path was touched; the cloud bank geometry, the footer composition (only
the mark's artwork inside its 38 px box changes), FAQ, trust band, Celebrate V5 and typography are unchanged. Nothing is pushed or deployed at the
time of writing, and the Post-Release Operational Investigation stays paused.
*(Superseded by §14.12: the owner authorized the release on 2026-11-30 and #674
is live.)*

### 14.11 Verified artifact and the rollback-preservation step

The artifact was packed from the committed tree (`DRY_RUN=1 SKIP_BUILD=1 bash
scripts/deploy-artifact.sh`), so it exists locally and is **not pushed**:

| Field | Value |
| --- | --- |
| File | `deploy-bundle.tar.gz` |
| Bytes | 16,460,141 |
| SHA-256 | `922a5dbd8db800b277247590baedc9c3326b55dba02183d520f486c40722a867` |
| `BUILD_ID` | `STc27Tyvs1JrgGJMN1RGN` |
| `GIT_SHA` | `4f3a64ddda3a4977f53fa8cf8eeb3b388300b53f` |
| Build number | 674 |
| Version | 1.2.6 |
| Pack guard | stamps read back out of the tar and matched (`clean`) |

**Rollback correction (owner-reported).** `.next.rollback-20261130050303` holds
build **#576**, not #672. The immediate rollback for this release is the
*currently live* #672 build, captured as its own verified copy before `.next` is
moved. In the Plesk Node.js console, before `--apply`:

```bash
cd /var/www/vhosts/nongkatistore.com/httpdocs
mv .next.rollback-20261130050303 .next.rollback-20261130050303-576
cp -a .next .next.rollback-$(date -u +%Y%m%d%H%M%S)-672
cat .next.rollback-*-672/.next/BUILD_ID; echo; cat .next.rollback-*-672/.next/GIT_SHA; echo; cat .next.rollback-*-672/.next/BUILD_NUMBER
```

Expect `yh2mJwkQu8yZc00lkG9hm` / `192fec3…` / `672` before the swap is allowed.
#672 is this release's rollback; the `-576` copy stays as the earlier recovery
artifact. Both are retired only after this release is accepted.

**No-touch verification.** The release commit differs from its parent in nine
files only — five components, two tests, two documents:

* no entry under `prisma/` (the schema is byte-identical,
  sha256 `51cfce94…6dcd`), no `package.json` / `package-lock.json`,
  `next.config.js`, `server.js`, `server-bootstrap.js`, `.github/` or env file;
* no payment-integrity path (slip verification, manual transfer,
  reconciliation, `/api/v1/payments`, `/api/v1/admin/orders`), no inventory
  path (`/api/v1/admin/inventory`, `src/lib/inventory`), no `imageStore.ts` —
  admin-upload storage and pruning are untouched;
* **PIX-I05 stays off:** `NK_DELIVERY_TEMPLATES` is unset and the commit adds no
  reference to `isDeliveryTemplatesEnabled()` or the flag.

Production settings, panel environment variables and the database are unchanged
by this candidate; nothing was run against them.

### 14.12 Release record — #674 is live (2026-11-30)

Released on the owner's authorization through the console procedure of
`docs/deploy-nodejs-console.md` (no SSH, no scheduled task). **The visual hotfix
workstream is closed; the storefront design is frozen.**

**Source and artifact**

| Field | Value |
| --- | --- |
| Source commits | `4f3a64d` (hotfix) + `8cd4ec8` (release record), branch `redesign/nong-kati-2.0`, pushed |
| Artifact commit | `be801116299dfd648d69f79013f0eb366087f61d` on `deploy-artifact` (force-pushed) |
| Bytes / SHA-256 | 16,460,141 / `922a5dbd…22a867` — re-downloaded from the raw URL and hashed, byte-identical to the authorized artifact |
| Stamps | `STc27Tyvs1JrgGJMN1RGN` / `4f3a64ddda3a4977f53fa8cf8eeb3b388300b53f` / 674 |

The bundle was published byte-for-byte (an orphan commit over the existing tar,
not a re-pack), so the artifact the host verified is the artifact the owner
approved.

**Outgoing artifact security scan.** `gitleaks 8.30.1` over the extracted bundle:
6 findings, **all** Next.js build-time generated values inside `.next/`
(`prerender-manifest.json` previewMode signing/encryption keys,
`server-reference-manifest.json` `encryptionKey`,
`middleware-manifest.json` `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` and the two
`__NEXT_PREVIEW_MODE_*` mirrors). None is a project or operator credential; the
tar carries no `.env*`, `.dev.vars`, `.pem`, `.key`, `id_rsa` or `.git/` entry
(the two `*.map` files are Next's own edge/middleware maps).

**Production backup refreshed** before the swap:
`/var/www/vhosts/nongkatistore.com/backups/nong_kati-pre-674-20261130092149.sql.gz`,
29,668,289 B, sha256 `8e41e2dd…29edb`, `gzip -t` ok, MariaDB dump header ok, no
`.partial` left behind.

**Host preflight** (`--check`): TLS `authorized=true` (`*.github.io`, real CA),
16,460,141 B, SHA-256 matched, three stamps matched, migrations live 3 =
candidate 3 (**0 pending**), schema `51cfce94…` identical on both sides.

**Rollback candidates, verified before the swap**

| Directory | Build | Stamps |
| --- | --- | --- |
| `.next.rollback-20261130050303-576` | 576 (earlier recovery) | `JBpY7G0ckMlV7w0pMDgXV` / `e6d41cb5…` / 576 |
| `.next.rollback-20261130092533-672` | **672 (immediate rollback)** | `yh2mJwkQu8yZc00lkG9hm` / `192fec3…` / 672 |
| `.next.prev-20261130092612` | 672 (pre-swap tree, duplicate) | — |

Restore with `--rollback 20261130092533-672`. Both copies are retired only when
the next release is accepted.

**Swap:** `--migrate` reported `No pending migrations to apply.`;
`--apply` printed `APPLY-RESULT PASS STc27Tyvs1JrgGJMN1RGN /
4f3a64dd… / 674`, Prisma Client regenerated (5.22.0), `tmp/restart.txt` touched.

**Live verification**

* `/api/v1/version` → `{"buildId":"STc27Tyvs1JrgGJMN1RGN","buildNumber":674,"gitSha":"4f3a64dd…"}`
* `/api/v1/health` → `healthy`, `database: ok`, `uptime` 9.6 → 13.8 → 18.0 s (climbing)
* `/`, `/api/v1/products`, `/api/v1/categories`, `/checkout`, `/search?q=kati`,
  `/management/login` → 200
* authenticated admin: `/management/dashboard` renders live data and the sidebar
  reads `build v1.2.6 · commit 4f3a64dd… · ref master`; `/api/v1/admin/orders` 200
* visual (production measurements): header and footer both resolve
  `mascot-base-128.39074f79a3b5.avif` — header 38×38 at (24, 12.5), 31×31 at
  (72, …) at 390; footer 38×38 with `style="width:38px;height:38px"` at x 112;
  hero `<img>` `matrix(-1, 0, 0, 1, 0, 0)` at 1440 and 390, light and dark; poke
  keeps the flip while the `<picture>` scales 1.0409; reduced motion is
  `picture transform: none`, `1e-05s`, flip intact; cloud bank 747.6 / 299 /
  579.6 × 214 — the pre-deploy composition, unchanged
* **PIX-I05 stays disabled:** `/api/v1/admin/delivery-templates` → 404
  `{"error":"FEATURE_DISABLED"}`

Evidence sheets: `tmp/visual/prod/prod-sheet-themes.png`, `prod-sheet-brands.png`,
`prod-sheet-hero.png` (captured from the live site by `tmp/visual/prod-evidence.mjs`).

**Cleanup:** all `nk-deploy*.mjs` helpers removed from `httpdocs`, the temporary
helper tags deleted, no diagnostic file left reachable through the website.

**Next:** the Post-Release Operational Investigation is resumed. A separate
creative direction is being explored outside this repository; nothing about it
is implemented or assumed here.
