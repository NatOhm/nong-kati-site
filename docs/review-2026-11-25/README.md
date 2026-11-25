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

**These four PNGs are local artifacts, not repository content (decided 2026-11-25).** They were tracked for
one local commit; the application repository is public, and a full-page capture of the catalogue carries
business-specific product names, prices and stock counts. The binaries are therefore untracked and ignored
(`docs/review-2026-11-25/*.png`, `.gitignore`): the files stay on the workstation, regenerate with
`scripts/capture-review-screenshots.mjs` against `next start` on `127.0.0.1:4200`, and only this README —
procedure, numbers and the backlog table — is versioned. Nothing was published: the commit that carried
them was local and never pushed, and no history was rewritten.

**Regenerated 2026-11-25 after the browser-fixture work, from the same local build** (`next start` on
`127.0.0.1:4200`). The four images are byte-for-byte reproducible in layout but not in the footer counter:
`จำนวนสินค้า / สต็อก` is read live from the local MariaDB, and another agent session writes to that same
local database, so the four captures in one pass logged 38/382, 38/390, 38/389 and 39/390 seconds apart.
The layout, surfaces and copy are identical; treat the counter as local data, not as a design element.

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

### Remediation — applied 2026-11-25, backlog cleared

The twelve failures were fixture defects, not product defects, and they were fixed at the fixture:
**no assertion, timeout, threshold or project selection was changed** (the only spec edit is the `/search`
URL the long-press check opens, explained below).

| Step | Change | Result |
|---|---|---|
| Catalogue fixture | `scripts/seed-e2e-catalog.mjs` run against the local database — it creates `hbo-max-7-4k-4`, which the specs always named | all 15 `/product/hbo-max-7-4k-4` cases pass (the 9 recorded failures plus 6 that already passed) |
| Keyboard (P1) | No code change: with a real product page the `Tab` walk reaches `เพิ่มลงตะกร้า`, the drawer opens, 40 Tabs stay inside `role="dialog"`, Escape closes it and focus returns to the header trigger | `responsive-a11y:227` passes on chromium — **there was no focus-trap defect to fix** |
| Long-press (P2) | Seeded `e2e-sold-out` (featured, one variant, zero gift codes) so a stocked catalogue can still render the stock-0 card, and the spec opens `/search?q=e2e-sold-out` — the catalog sinks sold-out products below every purchasable one (`byAvailability` wraps every sort), so rank can never be relied on for this card | `ios-safari:121` passes on android-chrome + iphone-safari; the CTA does carry `user-select: none` from the global `a, button, [role='button']` rule and the stylesheet does declare `-webkit-touch-callout: none`, so no CSS gap existed |
| Full re-run | `contrast`, `landmarks`, `responsive-a11y`, `ios-safari` on chromium + android-chrome + iphone-safari, production build on `127.0.0.1:4200` | **127 passed · 10 skipped · 0 failed (4.8 m)** — previously 115 / 10 / 12 (11.5 m) |

Both fixtures are local-database only (`seed-e2e-catalog.mjs` loads `.env.local` the way the Playwright
config does); nothing touched a production database. The sold-out fixture is deliberately **not featured**
— a featured fixture would head the homepage's newest-featured grid and land in every screenshot taken
afterwards — and it is query-addressed, so it is deterministic without changing what a customer sees on
page 1 of `/search`. The seed also reuses an existing category instead of creating one: a new category tile
adds a row to the homepage grid (measured: 2229 px became 2349 px until the tile was removed).

A follow-up worth considering when the walk is touched: `tabUntil()` still treats "focus reached
`<body>`" as a broken order. That is right for a loop that should stay inside a dialog, but on a page with
fewer focusable nodes than the 40-Tab budget it fires before the target. Distinguishing "the page has no
more focusables" from "focus left the dialog" would make the failure message honest — it is a stricter
test, not a weaker one. Not changed here.
