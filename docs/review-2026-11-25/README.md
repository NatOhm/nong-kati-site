# Refined homepage — review set, 2026-11-25

Screenshots and the recorded test backlog handed over for the owner's visual acceptance of the
redesign branch (`redesign/nong-kati-2.0`). Nothing here is approved artwork, and nothing here
integrates artwork: the shipped SVG mascots are still what the page renders.

## The four images

All captured from the **production build already on disk** (`next start`, `BUILD_ID E8kPbxr…`) on
`127.0.0.1:4200`, Chromium via Playwright at `deviceScaleFactor: 1`, so the pixel sizes are the CSS
sizes. `scripts/capture-review-screenshots.mjs` regenerates them; it scrolls the page once first so
every entrance animation has fired before the shutter.

| File | Size (px) | What it shows |
|---|---|---|
| `refined-desktop-full.png` | 1440 × 2229 | Full page, light, desktop |
| `refined-mobile-full.png` | 390 × 3292 | Full page, light, phone width |
| `refined-390x844-light.png` | 390 × 844 | Viewport, light, phone |
| `refined-390x844-dark.png` | 390 × 844 | Viewport, dark, phone |

**Two things are deliberately not in the capture, and both are artifacts of stitching, not of the page:**

- The full-page images hide `position: fixed` elements. A bottom-fixed bar is painted at the viewport
  offset in a stitched capture, which put the cookie-consent strip in the middle of the page (it did in the
  first pass). The consent strip is in normal flow at phone width, so `refined-mobile-full.png` shows it
  where it really sits, and the two 390-wide viewport images show the fixed phone taskbar too.
- The header stays: it is `sticky`, and a sticky header paints at its document position, so hiding
  `fixed` nodes only is the rule the script encodes.

Numbers on the page in these captures (category counts, totals) are the local database's, not
production's.

## What is accepted, and what is still pending

Accepted by the owner on 2026-11-25: the ScrollReveal screenshot root-cause investigation, the corrected
full-page capture procedure (this document + the script), the polka texture refinement, the neumorphism
refinement, the dark-mode surface improvements, the desktop hero balance, the adaptive category grid, the
mobile viewport regression gates, and the TypeScript / unit-test / build results.

**Final visual acceptance is pending** — these images and the brand artwork have not been signed off.
No artwork is approved, optimized or integrated; `mascot-base` revisions 2 and 3 remain local candidates.

## Browser-suite backlog — 12 pre-existing failures, recorded separately

Reproduced on this branch today with the same four storefront specs and the same count as the recorded
first run: **115 passed · 10 skipped · 12 failed** (`contrast`, `landmarks`, `responsive-a11y`,
`ios-safari`; chromium + android-chrome + iphone-safari). None of the twelve is a styling regression from
the refinement work, and **no assertion, timeout or threshold was relaxed to get here**.

| Group | Count | Test | Observed failure | Root cause |
|---|---|---|---|---|
| Catalogue fixture | **9** | `responsive-a11y.spec.ts:108` — `renders with chrome, h1 and no overflow`, at tablet portrait / tablet landscape / laptop × 3 projects | `header cart trigger missing` — the page is the 404 route, so there is no header cart button | `/product/hbo-max-7-4k-4` exists only in `scripts/seed-e2e-catalog.mjs` / `prisma/seed-nongkatistore.ts`; the local catalogue has `hbo-max-7-4k` |
| Keyboard focus | **1** | `responsive-a11y.spec.ts:227` — `add to cart via Enter, then cart drawer: focus-trapped, Escape closes, focus restored` (chromium) | `focus escaped <body> after 42 Tabs while looking for add-to-cart button` | Same missing fixture: on the 404 page the buy button does not exist, so the Tab walk runs out of focusables and wraps to `<body>` |
| Long-press | **2** | `ios-safari.spec.ts:121` — `tappable controls disable the iOS long-press callout, selectable text keeps it` (android-chrome + iphone-safari) | `waiting for getByRole('link', { name: /ดูสินค้า/ }) … Timeout 30000ms` | The `ดูสินค้า` CTA is rendered only by the sold-out card branch; the seeded catalogue has no sold-out variant on `/search` |

### Prepared remediation (not applied in this change)

Ordered by the requested priority — keyboard accessibility first — and each step keeps the existing
assertion rather than loosening it.

1. **Keyboard (P1).** Fix the fixture, not the assertion: give the specs the slug the seed actually
   creates (one shared constant, so a rename cannot drift again) or seed `hbo-max-7-4k-4` as an alias.
   Then re-run `responsive-a11y:227`. If focus still escapes on a real product page, the defect is real and
   the fix belongs in the cart drawer's focus trap (`aria-modal` dialog, Tab cycle inside, focus returned
   to the trigger on close) — the test already asserts exactly that behaviour.
2. **Long-press (P2).** Seed one sold-out variant so `/search` renders a `ดูสินค้า` card, then re-run
   `ios-safari:121`. The `-webkit-touch-callout: none` assertion stays as written; if the card's CTA turns
   out not to carry the rule, that is a genuine CSS gap to fix in the card, not a test to soften.
3. **Catalogue routes (P3).** Prove the 9 failures are fixture-only by checking the same three viewports
   against `/product/hbo-max-7-4k` — that page passes today — and then make the slug single-source. No
   assertion in that test changes; only which product it opens.

A follow-up worth considering when the walk is touched: `tabUntil()` currently treats "focus reached
`<body>`" as a broken order. That is right for a loop that should stay inside a dialog, but on a page with
fewer focusable nodes than the 40-Tab budget it fires before the target. Distinguishing "the page has no
more focusables" from "focus left the dialog" would make the failure message honest — it is a stricter
test, not a weaker one. Not changed here.
