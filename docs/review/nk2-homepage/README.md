# NK 2.0 — homepage reference reproduction (implementation 01)

Branch `redesign/nk2-homepage-production`, worktree
`E:/งานนะจ๊ะ/2569/nong-kati-worktrees/nk2-homepage`, baseline `24fbffb`
(CR-01 baseline). Nothing is deployed.

## Local preview

```bash
# in the worktree (the preview DB is a throwaway copy of the dev database)
DATABASE_URL="$(cat tmp/preview-db.txt)" npx next start -H 127.0.0.1 -p 3101
# → http://127.0.0.1:3101
```

`/api/v1/health` reports `database: ok`. The preview database
(`nongkati_nk2_preview`) carries demo catalogue data, the approved campaign
band and four FAQ entries so the page can be judged with real content; the
development database was not touched. Recreate it with `tmp/nk2-demo-db.mjs`
and `tmp/nk2-demo-settings.mjs`.

## Client progress milestone (2026-12-03)

First presentable preview of the reference reproduction. Screenshots are in
`client/` (light colour scheme, consent dismissed, all lazy images loaded):

| File                               | What                             |
| ---------------------------------- | -------------------------------- |
| `client/desktop-1440x900.png`      | Desktop viewport, 1440 × 900     |
| `client/desktop-1440x900-full.png` | Desktop full page (1440 × 3336)  |
| `client/mobile-390x844.png`        | Mobile viewport, 390 × 844       |
| `client/mobile-390x844-full.png`   | Mobile full page (390 × 4271)    |
| `client/capture-client.mjs`        | Regenerates the four files above |

Done in this milestone: header, illustrated hero (lettering, full mascot scene,
CTA, trust chips), how-to-order steps, category band (3-up desktop, 2+1
mobile), product card styling and the 5-column recommended grid.

The promotion band, FAQ + farewell block and cocoa footer are also implemented
and visible in the captures, but this milestone only puts the five priority
sections up for review. Still outstanding: the asset-by-asset comparison round,
the spacing differences listed under “Remaining differences” below, and the
final accessibility sign-off on the new sections. Product photography in these
captures is demo seed data, not the shop's real catalogue imagery.

## Correction 01 — reference fidelity (2026-12-03)

The engineering milestone above was accepted; final visual acceptance was
withheld because the page still read as a conventional shop decorated with
hamster art. This round re-cuts the homepage against the original reference
(`b0907e23-…png`, 1024 × 1536) rather than the placement proofs.

### P0 — hero

- The rounded, shadowed hero panel is gone. The peach/strawberry environment is
  now the section itself: full bleed, no radius, no outer shadow, no inset
  hairline, and it hands straight over to the cream page.
- The layered scene was rebuilt: CSS environment gradient, polka disc, small
  television, gold ribbon/star sparkle, Hero Mascot V2 (unchanged) inside the
  disc, four clearly visible app tiles on the outer arc, Cloud Bank V3 and the
  cream foreground as a low band at the foot.
- The redundant plush seat and popcorn props were removed from the scene (the
  approved mascot artwork's own cushion and snack stay part of the character).
- The CTA is the reference's bright golden-orange (`#ffb648 → #ef8a18`), not a
  muted brand fill.
- The three admin-managed trust badges now have their own readable region and
  a recognisable icon each (bolt, shield, headset).
- Phone art direction is independent: the mascot sits inside the circular
  backdrop (not below it), the copy keeps a protected left column, the four app
  tiles become one aligned row inside that column, the television is hidden and
  the scene is shorter.

### P0 — product cards

Short branding stage instead of a tall square, centred name and duration,
strawberry-pink price, bright pink `#f2557d` purchase button, quieter shadow and
secondary text, a heart that no longer sits on a matte plate. Five columns from
`xl`, two on phones. Prices, stock, durations, quick-view, direct add-to-cart,
wishlist, Seasonal ProductFrame and admin artwork overrides are unchanged.

### P1 — other bands

- Steps: tighter band, lighter cards, larger character art, smaller ground
  ellipse and directional arrows between the cards at both breakpoints.
- Categories: the audit found all three real catalogue groups matched the same
  streaming rule, so every tile received the identical pink CAT-01 art. The
  band now deals out the three approved environments when matches collide, adds
  each group's own motif and a recognisable app mark for the live entry
  (Netflix / Spotify / Disney+ / YouTube), and shows a larger peeking mascot.
  Names and counts remain the real catalogue values.
- Promotion: no rectangular backing or radius — the organic artwork is the
  silhouette; sleeping mascot, headline, ribbon, body and golden CTA re-laid so
  nothing overlaps at 390px.
- Farewell: larger Celebrate V5 mascot in one composition with the GT-10
  lettering, flourish and heart.
- Footer: the cocoa wave now spans the full width (`cover`, anchored top) and
  the footer keeps its compact signature + live navigation + legal row.
- Header: warm cream homepage bar, orange underline on the active destination,
  cream search well; every existing control and destination untouched.

### Verification for this round

- Viewports 1920×1080, 1440×900, 1280×900, 430×932, 390×844, 360×800:
  no horizontal overflow (`scrollWidth == clientWidth`), zero broken images,
  one console 404 for `/favicon.ico` (the project ships no favicon —
  pre-existing).
- New captures: `client/desktop-1440x900*.png`, `client/mobile-390x844*.png`,
  and `v2-<viewport>.png` / `v2-<viewport>-full.png` for the other widths.
- Section-by-section comparison against the original reference:
  `compare-reference-v2-desktop.png` (five paired bands) and
  `compare-reference-v2-mobile.png` (phone implementation against the supplied
  mobile reference crops). Correction 02 replaces both with the paired
  `compare-v3-*.png` sheets — see below.
- `npm run build` exit 0, `npx tsc --noEmit` exit 0, `npm run lint` exit 0,
  `npm test` 168 files / 1710 tests passed (4 files / 16 skipped). The two
  measurement pins that changed with this round (mascot 44%/30%, phone
  lettering 176px) and the category protected-column assertions were updated.

## What was built

One `HeroStage` scene instead of stacked sections: organic peach/strawberry
backgrounds, pink polka disc, television, plush seat, Hero Mascot V2 (which
carries its own cushion), entertainment props, app tiles, cloud bank and cream
foreground in the reference's back-to-front order, positioned in `%` for phones
and re-laid out from `md` up. Everything else is the same pattern: GT-0x
lettering and CAT-01…03 / shopping / payment / celebrate art from the
production package, with the live copy, price, CTA, category names and counts,
product grid, FAQ, farewell and cocoa footer on top as real DOM.

Art pipeline: 70 derived assets (~1.2 MB) in `public/brand/homepage/`, read
through the generated registry `src/lib/homepageArt.ts` and rendered by
`<HomeArt>` (`<img>`, lazy unless `priority`). The older hash-pinned
`brandIllustrations.ts` / `brandAssets.ts` are untouched, so CR-01's other
surfaces keep their assets.

Functional surfaces kept: auth entries, catalogue, search, cart, checkout,
payment, inventory, admin, `ProductFrame`, accessibility (live `h1`/`h2`s,
`sr-only` lettering fallbacks, 44px targets, focus states), the mascot poke
interaction, consent banner, footer links.

## Assets used

| Slot                 | Artwork                                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Hero                 | HE-01…HE-06 environment layers, Hero Mascot V2, GT-01 headline (desktop + mobile)                                             |
| How to order         | GT-05 heading, GT-06 step discs, Shopping V2 / Payment V7 / Celebrate V5                                                      |
| Categories           | GT-03 heading, CAT-01, CAT-02, CAT-03 (desktop + mobile compositions)                                                         |
| Recommended products | GT-04 heading over the live grid (5 columns at `xl`)                                                                          |
| Promotion band       | pink base + dots, Sleeping V2, sleep flourish, hearts, popcorn, clapperboard, cream cloud, GT-07 headline/ribbon, GT-08 badge |
| Farewell             | GT-10 lettering, farewell flourish, heart, mascot                                                                             |
| Footer               | cocoa palette tokens, brand lockup, wave divider                                                                              |

The band only renders while `promoBanner` is enabled, and GT-07 lettering is
used only when the owner's headline is still the approved line — edited
campaign copy always renders as text. Same for the FAQ and trust badges, which
stay admin-managed.

## Verification (this build)

- `npm run build` — exit 0 (`stamp-git-sha` says “working tree dirty” until the
  next commit; that only affects the bundle packer, which is not used here).
- `npm test` — 168 files passed / 4 skipped; 1710 tests passed / 16 skipped.
- `npx tsc --noEmit` — exit 0.
- `npm run lint` (`eslint . --max-warnings=0`) — exit 0.
- Browser capture (`docs/review/nk2-homepage/capture.mjs`, Playwright/Chromium)
  at 1280×900, 1440×900, 1920×1080, 360×800, 390×844 and 430×932:
  - no broken images, no horizontal page overflow at any viewport,
  - clipping report contains only `sr-only` headings (1px wide by design),
  - mascot poke shows and clears its greeting,
  - consent banner present and dismissible,
  - one console 404 per page — `/favicon.ico`, which the project does not ship
    (pre-existing, unrelated to this work).

Screenshots in this folder: `<viewport>-full.png` (full page),
`<viewport>-hero.png`, `-promo.png`, `-steps.png`, `-categories.png`,
`-products.png`, `-farewell.png`, `-footer.png`, `<viewport>-hero-after-poke.png`,
`<viewport>-after-consent.png`, plus `report.json` with the measured boxes.
`compare-desktop.png` and `compare-mobile.png` stack the packaged reference
proof next to the implementation for each band.

The PNGs are local review artefacts and are git-ignored (they contain demo
catalogue content), like `docs/review-2026-11-25/*.png`.

## Adjustments made against the Codex placement proofs

- Hero lettering 400 → 472 px desktop, 176 → 202 px phone.
- Hero mascot 58% → 66% of the panel on phones, 31% → 38% on desktop, pushed
  3% past the panel edge so the artwork's flat cushion crop is hidden.
- Hero panel 430 → 458 px, 468 → 500 px.
- Step art 62 → 84 px (phone), 118 → 150 px (desktop); step titles/descriptions
  enlarged on desktop; the phone steps stack disc → title → text in three
  compact columns.
- Step "ground" ellipse ends on the art box instead of hanging below the card.
- Promo band: cloud moved behind the lettering, headline/ribbon re-laid, the
  live body and CTA bottom-aligned in their own band under the ribbon; the
  phone band is 390×300 so the stacked copy never touches the artwork.
- Phone category cards drop the redundant icon chip so Thai names stay on one
  line; category titles and counts sized to the reference.
- Product buy button painted solid `#cc3a5e` (gradient removed).

## Remaining differences from the reference

- Category titles are the live Thai catalogue names and counts (the reference
  artwork shows Latin placeholders such as “Streaming / Live category copy”).
- The campaign band carries live body copy that the reference band does not
  have; it sits under the ribbon.
- The phone hero keeps the lead paragraph, starting price and the trust band as
  live content the mobile reference has no equivalent for (it is a shop, so the
  price and the CTA stay); the illustration composition itself now follows the
  supplied mobile reference.
- Not deployed, not pushed.

## Verification 02 — reference clarification (2026-12-03)

Both reference images (desktop `b0907e23-…png`, 1024 × 1536, and the 390-wide
phone composition) are the visual specification. Correction 02 does not restart
the art direction; it verifies the corrected candidate and fixes what the
verification found.

### A — which build the preview serves

`.next/GIT_SHA` is stamped by `npm run build` from a clean working tree, so the
preview cannot be an older bundle than the commit under review. The captured
run:

- `client/desktop-1440x900.png`, `client/desktop-1440x900-full.png`
  (1440 × 3336)
- `client/mobile-390x844.png`, `client/mobile-390x844-full.png`
  (390 × 4271)
- `compare-v3-desktop.png` — five paired bands, reference and candidate both
  rendered at 700 px
- `compare-v3-mobile.png` — five paired bands, reference crop and candidate
  both at 390 px (1:1, no rescaling between columns)

Bands in the mobile sheet: hero, shopping steps, categories, promotion,
farewell + footer. The reference crops are the same 390-wide slices used in
Correction 01 (`ref-hero-mobile.png`, `ref-shopping-steps-mobile.png`,
`ref-categories-mobile.png`, `ref-promotion-mobile.png`,
`ref-farewell-footer-mobile.png`).

### B — the promotional CTA (reproduced, then repaired)

Reproduced on the previous build: the button sat at `/promotions` and that path
only exists as the admin route `/management/promotions` — the storefront
answered **404**. Two separate defects were involved:

1. **Destination.** The preview's `promoBanner.ctaHref` was `/promotions`.
   Repaired to `/search` (the catalogue where campaign prices are applied);
   `tmp/nk2-demo-settings.mjs` seeds the same value now.
2. **The button could not be clicked at all.** `.nk-promo-body` was absolutely
   positioned at `left: 31%; top: 63%` and its last line covered the CTA;
   Playwright's actionability check reported “`<p class="nk-promo-body">…</p>`
   intercepts pointer events”. The desktop copy column is now a single flow
   column (body above the button), so nothing overlaps it.

Verified by a real browser click at 1440 × 900 and 390 × 844: the hit test at
the button's centre resolves to `a.nk-promo-cta-btn`, navigation lands on
`/search`, the H1 is “สินค้าทั้งหมด” and 26 product links render (screenshots
`tmp/shots/c3/promo-cta-landing-{desktop,mobile}.png`).

### C — responsive hero, 320 / 360 / 390 / 430

| Check                                          | 320             | 360             | 390             | 430             |
| ---------------------------------------------- | --------------- | --------------- | --------------- | --------------- |
| Horizontal page overflow                       | 0               | 0               | 0               | 0               |
| Mascot inside the illustrated scene            | yes             | yes             | yes             | yes             |
| Mascot centre inside the polka disc            | yes             | yes             | yes             | yes             |
| All four app tiles rendered (naturalWidth > 0) | 4/4             | 4/4             | 4/4             | 4/4             |
| Every tile inside the hero band                | yes             | yes             | yes             | yes             |
| CTA hit test                                   | `a.nk-hero-cta` | `a.nk-hero-cta` | `a.nk-hero-cta` | `a.nk-hero-cta` |
| Trust band clipped                             | no              | no              | no              | no              |

Raw boxes: `tmp/shots/c3/measure.json`; band captures
`tmp/shots/c3/hero-band-{320,360,390,430}.png`.

Fixed in this pass:

- **Floating app tiles restored.** Correction 01 had aligned them in one row
  inside the copy column, which the mobile reference does not do. They float
  around the disc again (two on its left edge, two on its right).
- **Tiles were half-hidden behind the mascot.** They lived in the scene layer
  (`z-index: 0`) while the mascot's column is `z-index: 10`, so Disney+ and
  YouTube were clipped by her cheek and cushion on both breakpoints. The four
  tiles now sit in their own layer above the mascot (below the live copy), so
  no icon is ever occluded.
- **Phone mascot 44% → 40%** so the disc's rim stays clear for the right-hand
  tiles at 320–430 px (the reference's hamster is also ~38% of the viewport
  width). Desktop stays 30%.
- **320 px horizontal scroll removed**: the promo band's `min-height: 280px`
  fought its `390/330` aspect ratio and forced the band 19 px wider than the
  viewport.
- **Trust copy could clip at 320 px**: Thai has no spaces, so the longest badge
  overflowed its column; `overflow-wrap: anywhere` is now applied to the badge
  title and description.

### D — catalogue artwork: why the fallback appears

`ProductFrame` and the admin artwork override are untouched and working. The
generic art is not a frame bug and not generated artwork:

- All **12** products in the preview catalogue have `imageUrl = null`
  (`movie-series` 6, `music` 3, `chinese-apps` 3).
- `ProductCard` therefore renders `ProductArt`, which resolves
  `categoryIllustration(categorySlug)` — the approved category illustration
  (`mascot-base` for an unmatched slug). Every Netflix, Disney+, HBO, Prime,
  WeTV and VIU card shows the same `movie-series` TV/popcorn art because they
  share one category; the three music cards share the headphones art.
- `productFrames` SiteSetting is absent, which is the documented “feature off”
  default; framed rendering starts as soon as a product has an `imageUrl`.

So the fix is catalogue data (real product artwork per product, attached by the
admin), not a code change. Nothing was generated here, and no fictional
catalogue content was added. Once Codex's branding audit lands, the integration
is: upload/publish the artwork to each product, optionally enable a frame
preset in `/management/product-frames`, and the same cards pick it up with no
component change.

### Checks for this round

- `npm run build` exit 0 (`.next/GIT_SHA` = the correction commit).
- `npx tsc --noEmit` exit 0, `npm run lint` exit 0.
- `npm test` 168 files / 1710 tests passed (4 files / 16 skipped), after the
  three `.nk-hero-mascot` pins moved from 44% to 40%.
- No broken images and no console errors on the homepage at 1440 × 900 and
  390 × 844.

### Still different from the reference (not changed in this pass)

- The campaign band's CTA label is the owner's (“ดูโปรโมชั่น”) and now points at
  the catalogue; the reference band shows a generic button.
- Steps keep their explanatory line under each title (the reference cards carry
  a title only); the live copy is admin content.
- Category tiles carry real Thai category names and counts, not the reference's
  Latin placeholders.
- Product cards show the category fallback art until the catalogue has real
  product images (§D).

## Correction 03 — catalogue artwork integration (2026-12-03)

Round 02 left the cards on category fallback because every preview product had
`imageUrl = null`. Codex's `Nong-Kati-Catalogue-Artwork` package delivered the
reviewed production set; this round binds what was verified and nothing else.

### What was integrated

- **Five verified service marks** — Netflix, Disney+ Hotstar, Spotify, YouTube,
  iQIYI — copied into `public/brand/catalogue/` (square webp, 82–256 px) and
  registered in `src/lib/catalogueArtwork.ts`. Provenance, source file names and
the gap list are in `public/brand/catalogue/README.md`.
- **Binding is data, not code.** The five preview products carry the mark in
  `Product.imageUrl`; `tmp/nk2-demo-db.mjs` (the seed) does the same, so a fresh
demo DB reproduces this. `ProductFrame` still wraps a real `imageUrl`, which
  means an administrator upload and a seasonal preset behave exactly as before.
- **Presentation.** `isCatalogueMark()` lets the card render a reviewed mark
  with `object-contain` (it is a square tile with its own padding) while
  photography and admin uploads keep `object-cover`.
- **Unverified services keep the approved fallback.** HBO GO, VIU, Prime Video,
  WeTV, Apple Music, Bilibili and Youku still show the category illustration
  (`ProductArt`). No art was generated for them and no `ProductFrame` preset was
  enabled to hide the gap.

### The category-artwork regression Codex warned about

`getCategoryImageMaps` publishes the first active product's image as a
category's representative image. `CategoryShowcase` read that field as “an
administrator replaced this category's artwork”, so the moment products got
real images the designed environment would have been suppressed.

- The showcase no longer receives or reads a product image at all
  (`src/app/page.tsx` stops forwarding it).
- The explicit override slot is renamed `artworkUrl` and renders as the tile
  badge; it is not wired to any inherited product image.
- The semantic mapping is now exact: `movie-series` → strawberry playback
  (CAT-01), `music` → the golden-peach environment with the approved
  headphones-and-note artwork, `chinese-apps` → lantern-and-blossom (CAT-03).
  Music previously fell through the shared “streaming” deal and borrowed the
  productivity calendar.
- Phone tiles: the 32 px brand chip is dropped below 768 px and the copy is
  raised above the decoration, so “หนังและซีรีส์” and the count stay on their
  lines instead of running under the mascot.

Regression coverage: `tests/catalogue-artwork-integration.test.ts`.

### Promotion destination

The preview CTA is the working `/search` destination and was not changed. The
404 it used to produce came from an administrator saving `/promotions`, which
is not a storefront route (the admin page is `/management/promotions`).
`src/lib/storefrontRoutes.ts` now classifies a saved destination, the promo PUT
handler returns a non-blocking `ctaWarning`, and
`/management/promo-banner` shows it inline. Nothing about the save is refused and
no existing custom destination is rewritten — production data was not touched.

Coverage: `tests/promo-destination-safety.test.ts`.

### Checks for this round

- `npx tsc --noEmit` exit 0, `npm run lint` exit 0, `npm run build` exit 0.
- `npm test` 170 files / 1730 tests passed (4 files / 16 skipped).
- Homepage at 1440 × 900 and 390 × 844: scrollWidth equals clientWidth, zero
  broken images, zero console errors; the three category tiles keep their
  designed art and the marks load (naturalWidth 82–256).
- Fresh captures: `desktop-1440x900{,-full}.png`, `mobile-390x844{,-full}.png`,
  `desktop-1440x900-{products,categories}.png`,
  `mobile-390x844-{products,categories}.png`, `compare-v3-{desktop,mobile}.png`.

### Preview smoke tests (127.0.0.1:3101 only)

| Flow | Result |
| --- | --- |
| Product grid renders | pass — 12 cards |
| Quick view | not reachable — every demo product is single-variant, so the card offers the direct buy button instead of “เลือกราคา” |
| Add to cart | pass — toast “เพิ่มลงตะกร้าแล้ว”, `nk_cart:v2` = 1 line |
| Cart quantity ± | pass — 1 → 2 → 1, subtotal follows |
| Remove from cart | pass — drawer returns to its empty state |
| Checkout entry | pass — wizard opens at “ชำระเงิน”; no order submitted |
| Wishlist | pass (guest path) — heart sends a signed-out visitor to `/account/login?next=` |
| Promotional CTA | pass — `/search`, 26 results, no 404 |
| Category navigation | pass — `/category/movie-series`, 6 cards |
| Product search | pass — “ผลการค้นหา”, 1/1 for netflix |
| Mascot interaction | pass — poke reveals the greeting bubble |

Known preview-data limits, reported rather than worked around:

- The checkout page's own preview call answers `400 OUT_OF_STOCK` for the demo
  product because a demo variant has stock but no sellable codes; the cart,
  drawer and wizard still work. Payment is closed in this environment anyway
  (“ช่องทางชำระเงินยังไม่เปิดให้ใช้งาน”).
- Wishlist persistence needs a signed-in customer; no preview account was used.
- `/cart` does not exist in this app (the cart lives at `/checkout`); the 404 it
  returns is not linked from the storefront.

### Outstanding

- Licensing/usage confirmation for the five service marks is the owner's call.
- HBO GO, VIU, Prime Video, WeTV, Apple Music, Bilibili and Youku still have no
  verified product artwork.
- Visual acceptance of this round remains with ChatGPT and the project owner.

## Re-running the captures

## Correction 05 — approved typography integration (2026-12-03)

Playpen Sans Thai (600–700) + Anuphan (400–700) replace the earlier Kodchasan +
Anuphan assignment. Both faces are self-hosted copies of Codex's
`typography/production-v1` package (`public/brand/fonts/nk2/v1/`, digests pinned
in `tests/typography-integration.test.ts`), served once each; the SIL OFL
notices travel with them. The catalogue work from correction 04 (ten products
with reviewed artwork, HBO GO + Apple Music on the approved fallback) is part of
this build.

### What was integrated

- **One scope class, storefront only.** `.nk-type` sits on the storefront shell
  (`main`, navbar, mobile drawer, announcement strip). `<body>` and
  `/management` are untouched, so the admin UI keeps Mitr + Noto Sans Thai
  Looped — no admin restyle, no second font loader.
- **Role tokens from `TYPOGRAPHY.md`**, in rem: hero lead 16/24 px, steps 14/18,
  categories 16/19, promo 16/18, CTA 15/17, product names 15/16, prices 19/22,
  body 15/16, trust 14/15, meta 13/14, nav/FAQ 15/16, footer 13/14. Nothing was
  shrunk to fit an existing container; the two places that grew into a
  collision were resolved by moving the decoration, not the type (below).
- **฿ stays on Anuphan.** Playpen Sans Thai has no U+0E3F, so the display stack
  falls through to Anuphan; prices and delivery lines are set directly in
  Anuphan with tabular lining numerals.
- **CTA tokens exactly as verified:** golden-orange
  `#ffb648 → #f79a2b → #ef8a18` with `#421f17` labels (hover
  `#ffc45a → #faaa38 → #f39722`) for the hero and promo buttons;
  strawberry-pink `#f2557d` with `#381b14` labels (hover `#fb6d91`) for every
  purchase button. Measured in the browser: hero ink `rgb(66,31,23)`, buy ink
  `rgb(56,27,20)` on `rgb(242,85,125)`.
- **Approved hero copy preserved** with clause-level wrapping: `ดูหนัง` and
  `ฟังเพลง` are unbreakable, the desktop pause is a class-toggled `<br>`, and
  literal spaces keep `ฟังเพลง และอีก` from running together when the break is
  hidden. Measured: 4 lines at 320 px, 3 at 360/390/430, 2 from 768 px up.
- **Two clearance fixes the larger type forced:** the promo band's tag moved
  beside the copy column on desktop (56%) and 2% higher on phones so it never
  sits on the campaign body; and the phone promo cloud now stacks *behind* the
  sleeping mascot (z 2), so her face and body stay unobscured. GT-01…GT-10
  artwork, the hero layout and the mascot are otherwise untouched.
- **200% text reflow.** Decorative art that bleeds past its clip (polka disc,
  GT ribbon, category character) now clips on the inline axis at the storefront
  scope, so no width produces horizontal scrolling at 200% root text.

### Typography + font-loading verification

`docs/review/nk2-homepage/typography-verification.json` (11 runs: 320/360/390/
430 at 100% and 200%, plus 1280/1440/1920).

| Check | Result |
| --- | --- |
| Faces declared | 2 × `@font-face`, `font-display: swap`, one file per family |
| Requests per page load | 1 × Playpen (224,012 B), 1 × Anuphan (64,788 B), both 200 |
| Families resolved | hero/steps/category/CTA = "NK Playpen Thai"; product/price/body/nav/footer = "NK Anuphan" |
| Hero lead lines | 4 @320, 3 @360/390/430, 2 @1280/1440/1920 — matches the package's specimen |
| `ฟังเพลง` isolation | never — the clause keeps `และอีก` on its line |
| Horizontal overflow | none at any of the seven widths, 100% or 200% text |
| Layout shift (cold load) | 0.001 desktop; 0.15–0.23 on phones across runs, of which the web fonts account for ≈0.015 (the same load with the woff2 files blocked measures 0.138 — the rest is the client-side announcement strip pushing the page down once it hydrates) |
| Thai tone marks | render inside the line box at every width; no clipped ascenders in the captures |
| Admin UI | unchanged: Mitr + Noto stack, no `.nk-type` in the management tree |

### Checks for this round

- `npx tsc --noEmit` 0, `npm run lint` 0, `npm run build` 0.
- `npm test` 171 files / 1745 tests passed (4 files / 16 skipped), including the
  new `tests/typography-integration.test.ts` (12 tests: faces, digests,
  licences, scope, roles, CTA tokens).
- Homepage at 1280/1440/1920/360/390/430: no overflow, no broken images, zero
  console or page errors.
- Preview smoke suite 12/12 (grid, cart add/qty/remove, checkout entry,
  wishlist, promo CTA, category nav, search, mascot).
- Fresh evidence: `client/desktop-1440x900{,-full,-products,-categories}.png`,
  `client/mobile-390x844{,-full,-products,-categories}.png`,
  `compare-v4-{desktop,mobile}.png`, `typography-verification.json`.

### Outstanding

- Fonts are self-hosted but not preloaded: `app/layout.tsx` still preloads the
  four Mitr/Noto faces because the admin UI needs them, and adding 289 KB of
  storefront fonts to every admin load was not worth it. Cold load measured at
  ~1.2 s to network idle with `swap`.
- Rights clearance for the ten catalogue marks remains the owner's call.
- Visual acceptance of this round remains with ChatGPT and the project owner.

## Correction 04 — supplemental catalogue artwork (2026-12-03)

Round 03 integrated five square marks and left seven cards on the category
illustration. Codex's `Nong-Kati-Catalogue-Artwork-Supplement` delivered five
publisher-issued **upright cards**; this round binds them and nothing else.

### What was integrated

- **Five publisher cards** — Prime Video, WeTV, Bilibili, YOUKU, Viu — copied
  byte-identically from the package's `web/` folder into
  `public/brand/catalogue/` (512 × 288, transparent outer gutter, square app
  icon centred on the canvas). SHA-256 of every file matches the package's
  `asset-manifest.csv`.
- **A second registry, not a widened first one.** `CATALOGUE_CARD_MARKS` in
  `src/lib/catalogueArtwork.ts` lists the cards; `isCatalogueMark()` still
  answers only for the square tiles. A card therefore keeps the normal
  `object-cover` treatment (the package specifies the cover crop for the
  230 × 122 desktop and 177 × 104 phone wells), while the square marks keep
  `object-contain`. No component or `ProductFrame` change was needed.
- **HBO GO and Apple Music keep the approved fallback.** The handoff is
  explicit: Thai HBO GO moved to Max in November 2024 and no clean authorised
  standalone source exists, and Apple's guidelines do not cover reseller card
  artwork. Nothing was generated to fill those two.
- **No logo was extracted from the seasonal product photos** in
  `public/products/`; those stay seasonal artwork, as the handoff requires.

The preview catalogue is now 10 cards with reviewed artwork and 2 with the
category illustration. The seed (`tmp/nk2-demo-db.mjs`, local-only because
`tmp/` is gitignored) and the preview database were both updated; no production
data was touched.

### Checks for this round

- `npx tsc --noEmit` exit 0, `npm run lint` exit 0, `npm run build` exit 0.
- `npm test` 170 files / 1733 tests passed (4 files / 16 skipped) — includes the
  widened `tests/catalogue-artwork-integration.test.ts` (16 tests: registry,
  card files, cover-vs-contain, fallback chain, category mapping).
- One stale gate in `tests/cr01-final-direction.test.ts` was corrected: it still
  pinned the phone category copy column at 68%, which correction 03 had already
  widened to 74% to clear the mascot. The assertion now pins the shipped value.
- Preview `next start` on 127.0.0.1:3101 answers 200 for `/api/v1/health`
  (`database: ok`) and serves all five cards as `image/webp`.
- Homepage at 1280, 1440, 1920, 360, 390 and 430 px: no horizontal overflow, no
  broken images, no console or page errors; 5-column desktop and 2-column phone
  grids unchanged.
- Fresh captures: `client/desktop-1440x900{,-full,-products,-categories}.png`,
  `client/mobile-390x844{,-full,-products,-categories}.png`.

### Outstanding

- Rights (not identity) for all ten marks are the owner's clearance call;
  Amazon's trademark rules in particular scope its permission to authorised
  uses.
- HBO GO and Apple Music remain on the approved fallback.
- Typography integration is on hold until the final font choice is approved.
- Visual acceptance of this round remains with ChatGPT and the project owner.

```bash
E2E_BASE_URL=http://127.0.0.1:3101 node docs/review/nk2-homepage/capture.mjs
```

---

## Correction 06 — mobile CLS at first paint (2026-12-03, after build 688)

### What was actually moving

The 0.15–0.23 phone CLS was attributed to the announcement strip. It was not:
the preview database has no `announcement` SiteSetting at all, so that strip
renders nothing. The movement was the **cookie-consent banner**. On phones it is
in flow at the top of the document and was mounted only after hydration, so the
first paint was 124 px shorter than the final one and everything below it moved
down: `main` 53 → 177 px, measured with a 50 ms sampler.

An enabled announcement added a second, smaller insertion of the same kind:
with a test announcement in the DB the same load measured 0.212.

### What changed

1. **The announcement is read on the server.** `getAnnouncement()` now runs in
   the root layout's `Promise.all` and reaches the bar through
   `AnnouncementProvider`; the bar keeps one API refresh (equal payloads are
   ignored) and still falls back to its own fetch when rendered without the
   provider, so `tests/announcement-bar.test.tsx` is unchanged. An enabled strip
   is now part of the first paint.
2. **The consent answer is a cookie.** `nk_cookie_consent=1` is written next to
   the existing localStorage record, and the layout decides from it whether the
   banner exists at all — no banner in the HTML for a visitor who has answered,
   banner in the HTML for one who has not, so neither case changes the page
   height after hydration. `data-consent-open` is likewise rendered on `<html>`
   by the server, so the phone taskbar yields from the first frame. Visitors who
   answered before this change are migrated on their next visit (one load shows
   the banner for a moment, then it is hidden and the cookie set).
3. **The webfont swap no longer re-wraps the chrome.** The two approved faces
   are preloaded on storefront routes only (`x-nk-path` from the middleware keeps
   them off `/management`), and `nk-typography.css` now declares
   `NK Playpen Fallback` / `NK Anuphan Fallback` — Tahoma at `size-adjust`
   98 % / 97 %, the ratio measured between the fallback's Thai advances and the
   approved faces. Before this, a badge or the announcement copy re-wrapped when
   the font landed and moved 400–800 px of page by one line (0.08–0.15 CLS in the
   401–474 px band). Nothing about the rendered type changes: the fallbacks are
   only in play while the woff2 files are still arriving.

### Measured (cold load, Chromium, `docs/review/nk2-homepage/cls-announcement-*.json`)

Three cold loads per cell; each file keeps every value, the median and the max
alongside the status codes (all 200).

Announcement disabled — the shipping configuration:

| Width | before (build 688) | after, first visit (median / max) | after, returning (median / max) |
| --- | --- | --- | --- |
| 320 | 0.155 | 0.0107 / 0.0107 | 0.022 / 0.022 |
| 390 | 0.149 | 0.0003 / 0.0192 | 0.000 / 0.0132 |
| 430 | 0.11–0.29 (noisy) | 0.0131 / 0.0186 | 0.000 / 0.0148 |
| 1440 | 0.001 | 0.0013 / 0.0013 | 0.000 / 0.000 |

Announcement enabled with a deliberately long test message (worse case — it
wraps at every phone width):

| Width | before (build 688) | after, first visit (median / max) | after, returning (median / max) |
| --- | --- | --- | --- |
| 320 | 0.212 | 0.0104 / 0.0106 | 0.000 / 0.0152 |
| 390 | 0.217 | 0.0193 / 0.0193 | 0.0134 / 0.0134 |
| 430 | not measured before | 0.0187 / 0.0187 | 0.0149 / 0.0149 |
| 1440 | not measured before | 0.0014 / 0.0014 | 0.000 / 0.0013 |

- **Legacy visitor** (localStorage consent, no cookie — the one-time migration
  load): 0.11–0.16, then the cookie is set and the next load is in the returning
  column. Nothing is lost: the answer itself is unchanged.
- **Two reservations make the top of the page height-stable**, both invisible
  once the fonts have landed: `min-height: 2lh` on the consent copy (it already
  occupies two lines at 320–390 px, so only the widest phones are affected —
  they now start at that height instead of shrinking 21 px when the 600 face
  loads) and the metric-matched font stand-ins. Before them the same build
  measured 0.1613 at 430 px on a first visit, reproducibly.
- Behaviour checks: accept flow stores both records, removes the banner, restores
  the taskbar, and the next load has no banner in the HTML (`accept-flow` rows in
  the JSON, `bannerVisibleAfterReload: false`). Returning visitors never see the
  banner in the DOM. `/management` gets neither the banner nor the font preloads.

### Baseline

Build 688's captures are preserved untouched in
`docs/review/nk2-homepage/baseline-build688/` (with `BUILD.txt`), and are the
independent visual QA baseline for this change. The post-fix captures in
`client/` were regenerated from the same preview; the typography, artwork and
composition are identical: same pixel dimensions (390x844, 390x4488 full page,
1440x900, 1440x3402), and a channel-by-channel comparison of the RGBA buffers
differs on about 0.1 percent of the pixels (antialiasing only, max delta 185 on
a handful of glyph edges). The one intended visual difference is the consent
banner: it is painted in the first frame instead of after hydration, and on the
widest phones it now starts at two lines of copy (the reservation above) rather
than growing into them.

## Correction 07 — hero composition (seated mascot, prop density, trust strip)

Scope: the two composition gaps the final acceptance review names first, on the
build-688 baseline (nothing else in the scene was restyled).

- **Seated, not floating.** The mascot's approved square export already carries
  her cushion, so the fix is placement and scale: `.nk-hero-mascot` is 42% of
  the phone scene at 47%/17% (was 40% at 55%/15%) and 34% of the desktop scene
  at 50%/11% (was 30% at 54%/8%). Her cushion now crosses the polka disc's lower
  edge instead of sitting entirely inside it, and the two overlap on purpose.
- **Backdrop proportion.** The disc grew to 54% of the phone scene (was 52%,
  now starting at 46%) and 38% on desktop (was 34%), so the character reads as
  part of the environment rather than as a portrait in a bubble.
- **Illustration density restored.** The hero scene paints the reference's
  props again — two popcorn buckets (one on the cushion, one at the right foot
  on desktop), loose popcorn, the gold star, the gold ribbon and the accent
  marks — all below the mascot and above the disc, so the layers interlock.
- **Smaller foreground clouds.** Cloud Bank V3 is 100 px on phones (was 118) and
  124 px on desktop (was 136), and the cream foreground clips at 82% instead of
  70%, so the closing wave frames the scene instead of swallowing the cushion.
  The protected copy column (`.nk-hero-copy`, 52% phone / 46% desktop) is
  unchanged, so no decoration enters the text region.
- **Compact trust strip.** The card was three stacked paragraphs; at 8.5/9.5 px
  with 18 px icons and two clamped detail lines it is now one compact row (the
  full text stays in the DOM — only the box is clamped — and md+ still shows all
  of it). Business facts, natural Thai wrapping (`overflow-wrap: anywhere`) and
  the `<ul>` semantics are untouched; no guarantee was added.

Verification: `npx tsc --noEmit` 0, `npm run lint` 0, `npm run build` 0,
`npm test` 172 files / 1751 passed / 16 skipped, smoke 12/12 against build 692.
The composition gates that pin the mascot scale (`tests/cr01-final-direction`,
`tests/storefront-stage`) were updated to the new 42% / 34% values — they still
fail if the scale is changed without the matching scene.

Still open from the acceptance brief (not part of this correction): category
decorations (P3), product-card corners / media separation / button iconography
(P4), the promo-FAQ-farewell recomposition (P5) and the compact footer (P6).

## Correction 08 — cards, farewell and footer

The rest of the acceptance brief's composition items that did not need new
artwork:

- **Product card (P4).** Corner radius drops from `rounded-2xl` to `rounded-xl`
  (the reference's squarer tile), the artwork stage is now `#fffdf8` with a
  `#f1e0cb` hairline so media and copy read as two surfaces, catalogue marks are
  clamped to a 64px box (`max-h-[64px]`) so a tall logo no longer looks larger
  than a wide one, and the buy / choose-price CTAs finally carry the shopping-bag
  icon they were missing. `ProductFrame` itself is untouched, and no purchasing
  logic changed.
- **Farewell (P5).** The celebrate mascot grows from 128 to 152 px on phones and
  184 to 210 px on desktop, the band's top padding and column gap tighten
  (`pt-0`, `gap-4`) so the FAQ, farewell and footer stop spacing apart, and the
  pink heart moves in beside her instead of floating in the corner.
- **Footer (P6).** The cream wordmark plate is gone: the approved GT-02 mark now
  sits directly on the cocoa band, so the footer opens with the brand block the
  reference draws rather than with a card. Every link, target size and legal row
  is unchanged.

Not done in this pass: **P3** (category compositions). A peeking-hamster
composition for Music and semantically-correct app branding per category cannot
be produced from the approved art set without either new artwork or reusing the
Streaming hamster, which is the duplication the brief asks to remove — that one
needs an art decision, not a CSS change. The promo band (P5's first bullet) is
also unchanged: its lettering, ribbon and CTA already sit in one composition and
the recomposition the brief describes is a design change, not a spacing fix.

Verification: `npx tsc --noEmit` 0, `npm run lint` 0, `npm run build` 0,
`npm test` 172 files / 1751 passed / 16 skipped, smoke 12/12, captures
regenerated (`docs/review/nk2-homepage/*-{hero,products,farewell,footer}.png`).

## Correction 09 — branded scrollbar (storefront only)

Native CSS only: no scrolling library, no wrapper element, no `scrollbar-gutter`
— keyboard scrolling, wheel/trackpad behaviour and the browser's own scroll
mechanics are untouched, so nothing about accessibility or layout changed.

- **Scope.** `src/app/layout.tsx` puts `nk-store` on `<html>` for storefront
  routes and `nk-admin` for `/management` (the same `storefront` flag that
  already decides the font preloads). Scrollbar paint has to live on the root
  scrolling element, so this class is the scope. Verified: `/` renders
  `class="nk-store"`, `/management/login` renders `class="nk-admin"` with no
  scrollbar rules applied.
- **Tokens.** `src/styles/tokens.css` gained four names in both theme blocks —
  `--scrollbar-thumb`, `--scrollbar-thumb-hover`, `--scrollbar-track`,
  `--scrollbar-size: 10px`. Cozy Day `#F2557D` / `#DF416B` on `#F9E5D9`; Movie
  Night `#E5A16C` / `#F6B982` on `#4D3026`. The theme toggle already flips
  `data-theme`, so no extra wiring.
- **Engines.** Chromium and Safari take the `::-webkit-scrollbar` path (10px,
  `border-radius: 999px`, `:hover` colour); Firefox takes `scrollbar-width:
  thin` + `scrollbar-color` inside `@supports (-moz-appearance: none)`, which no
  Chromium build parses — setting those two in Chromium would switch it off the
  pseudo-element path and lose the hover state and the radius.
- **Phones.** All of the above sits behind
  `@media (min-width: 768px) and (pointer: fine)`, so touch devices get the UA's
  overlay scrolling with no scrollbar CSS at all (probe at 390px: width `auto`,
  transparent track and thumb).
- **Panels.** `.drawer-scroll` (storefront drawer) and the new `.nk-scroll`
  (cart drawer, quick-view modal) get the same treatment at 10px.
- **Forced colors.** `@media (forced-colors: active)` hands the bar back to the
  OS: `scrollbar-color: auto`, auto width, `Canvas`/`CanvasText`, radius 0.

Measured on the rebuilt preview (Chromium 1xx, 1280×800): gutter is exactly
10px in both themes (was the UA's 15px — vertical only, no horizontal
overflow: `scrollWidth − clientWidth = 0`), thumb `rgb(242, 85, 125)` /
`rgb(229, 161, 108)`, track `rgb(249, 229, 217)` / `rgb(77, 48, 38)`, radius
`999px`. `docs/review/nk2-homepage/scrollbar-{light,dark}.png` are the captured
edges. Firefox's own rendering was not exercised (no Gecko in this workspace);
its block is the standard, feature-gated pair.

## Correction 10 — independent QA closure (build 688 review)

The independent review ran against **build 688**; several of its findings were
already closed by corrections 06–09 (server-rendered announcement, compact trust
strip, seated hero mascot, footer wordmark plate, branded scrollbar). What
remained is closed here.

### P0-1 — 320px promo overlap

`PromoBanner` no longer positions the ribbon over the copy. On a phone the band
is a stack of protected rows — graphic headline, graphic ribbon, live paragraph,
CTA — and the band's height is driven by that content (`min-height: min(330px,
84vw)` in place of the fixed 390/330 ratio). The positioned ribbon is phone-
hidden (`.nk-promo-ribbon-abs`) so only one ribbon can ever paint; desktop keeps
its original absolute composition. No font size was reduced, no live copy hidden
and no artwork disabled.

Geometry (real Chromium, rebuilt preview, default copy — overlap in px):

| width | ribbon/body | headline/ribbon | body/CTA | band height | CTA click | page overflowX |
| --- | --- | --- | --- | --- | --- | --- |
| 320 | 0 | 0 | 0 | 307 | `/search` | 0 |
| 360 | 0 | 0 | 0 | 304 | `/search` | 0 |
| 390 | 0 | 0 | 0 | 320 | `/search` | 0 |
| 430 | 0 | 0 | 0 | 341 | `/search` | 0 |

Same probe with a 143-character administrator body and a 21-character CTA label:
0 overlap at all four widths, CTA inside the band, every click lands on
`/search`. With the copy scaled to 200% text (`.nk-promo-body` and the CTA at
`200%`): still 0 overlap, CTA still inside the band and still clickable, no
horizontal overflow — the band grows (1135–1472 px tall) instead of colliding.

### P0-2 — announcement hydration shift

Already fixed in correction 06 (the strip is server-rendered from the setting and
the consent banner is cookie-decided before paint); this run measures the current
build rather than the 688 build the review captured. Announcement **enabled**
(3 reps, median; `mainTop` stable within a load):

| width | first visit | returning | first visit, fonts blocked |
| --- | --- | --- | --- |
| 320 | 0.0003 | 0.0193 | 0.0000 |
| 390 | 0.0003 | 0.0134 | 0.0046 |
| 430 | 0.0187 | 0.0149 | 0.0000 |

Announcement **disabled** (the preview default): 0.0146 / 0.0036 / 0.0000 at
320, 0.0136 / 0.0132 / 0.0046 at 390, 0.0165 / 0.0153 / 0.0000 at 430. No state
exceeds 0.02, so the review's 0.1379 (main content moving y=53 → y=177.19) does
not reproduce on this build, and a disabled strip reserves no empty space (its
element is absent from the DOM, not hidden with a height).

### Remaining visual corrections

- **Shopping steps** — the approved characters grew (112 → 128 px phone, 188 →
  204 px desktop) and the card padding shrank, so the art fills each card.
- **Chinese category** — `appTileFor` used to fall back to the YouTube mark for
  any unmatched catalogue, which is why "แอปจีนยอดนิยม" carried a YouTube badge.
  A group with no semantically correct approved app mark now returns `null` and
  the chip shows that group's own approved motif (the Chinese lantern); the
  corner motif is skipped in that case so the lantern is not painted twice.
- **Promo mascot** — lifted (`bottom: -10% → -3%`, 48 % wide) and the band clips
  its paint, so her pillow no longer sits on the FAQ heading.
- **Farewell** — flourish, lettering, mascot and heart are one zero-gap block.
- **Footer** — `nk-type` is now on the `<footer>` itself, which is what the audit
  measured: description, links and legal row all compute to
  `"NK Anuphan", "NK Anuphan Fallback", Tahoma, sans-serif` (was Noto Sans Thai
  Looped), and the band's padding/gap were reduced.

### PIX-I05

Effective state on this workspace is **OFF**: `isDeliveryTemplatesEnabled()`
evaluated through the app's own module in the same shell environment returns
`false` (`NK_DELIVERY_TEMPLATES` is unset, so `readBooleanFlag` defaults to off),
and the unauthenticated admin route answers `401 {"error":"UNAUTHENTICATED"}`
before any flag branch — exactly what the guest probe saw, which is why a guest
request cannot establish the flag.

### Verification

`npx tsc --noEmit` 0 · `npm run lint` 0 · `npm run build` 0 · `npm test` 172
files / 1751 passed / 16 skipped · smoke 12/12. Captures regenerated:
`{desktop-1440x900,mobile-390x844}-{hero,steps,categories,products,promo,
farewell,footer}.png`, `client/`, and `mobile-320x800-promo.png` for the
narrow campaign evidence. No push, no deploy.

## Correction 11 — client mobile navigation (header + taskbar)

The client's highlighted reference made the phone header and taskbar a P0. The
reference image itself was not attached to this assignment; the structure was
taken from the request text plus the mobile comparison sheet in the independent
review package (`mobile-comparison.jpg`), and the original mobile design remains
the visual target.

### Header (Task A)

Phone order, verified at 320/360/390/430 by measuring the live bar:

| width | wordmark | search | cart | menu |
| --- | --- | --- | --- | --- |
| 320 | x=16 w=89 | x=164 | x=212 | x=260 |
| 360 | x=16 w=89 | x=204 | x=252 | x=300 |
| 390 | x=16 w=99 | x=234 | x=282 | x=330 |
| 430 | x=16 w=99 | x=274 | x=322 | x=370 |

- The menu moved from the left to the far right; the tablet/small-laptop button
  stays on the left (it stops at `md`), so nothing changes above 768 px.
- The circular icon plates are gone on phones: `[data-nav-surface='stage']
  [data-nav-actions] :is(button, a)` keeps its outline only from md up, so the
  three marks are bare 44×44 targets. Cart keeps its live quantity badge.
- Background: on `/` the phone bar takes `.nk-nav-hero` — the hero's own cream
  top (#FDF1E4 plus the pink glow that starts behind it), no bottom border, no
  shadow — so the header reads as the first band of the scene. Other routes and
  desktop keep the existing bar.
- Notifications (the coupon bell) now renders from md up, and phones reach the
  same content through the drawer's new "โค้ดส่วนลดและการแจ้งเตือน" row
  (`/account/coupons`). Support also has a drawer row. No route was removed.

### Taskbar (Tasks B/C)

Five equal-width items — หน้าหลัก (Home) · สินค้า (Grid) · โปรโมชั่น (Tag) ·
ช่วยเหลือ (Headset) · บัญชี (User). The acorn and paw marks are no longer
navigation icons.

Measured: item widths 64/64/64/64/64 at 320, 72 at 360, 78 at 390, 86 at 430;
labels single-line; bar background `rgb(255,250,241)`; active
`rgb(234,88,12)`, inactive `rgb(140,109,70)`; labels compute to
`"NK Anuphan", "NK Anuphan Fallback", Tahoma, sans-serif`; bar height 53 px plus
`var(--nk-safe-bottom)` and the left/right insets; `overflowX = 0` at every
width.

Destinations, clicked for real:

| item | href | result |
| --- | --- | --- |
| หน้าหลัก | `/` | `/` |
| สินค้า | `/search` | `/search` |
| โปรโมชั่น | `/#promo` | `/#promo` (in-page campaign band, never a 404) |
| ช่วยเหลือ | `/account/login?next=%2Faccount%2Fsupport` (guests) · `/account/support` (signed in) | `/account/login?next=%2Faccount%2Fsupport` |
| บัญชี | `/account/login` or `/account/dashboard`; admin session → dashboard/profile chooser | `/account/login` |

Active state is path-aware and hash-aware, so `/#promo` is active only on that
target. `id` comes from `PROMO_ANCHOR_ID`, not a literal attribute (design-token
gate R6).

### Other

- 320 px hero: the two left app tiles moved to the disc edge (base 48% → 54%/51%)
  because at 320 they crossed the 52% protected copy column.
- Gate `G7` was rewritten to the new invariant: if the bell is phone-hidden, the
  drawer must carry a coupon route (it does).
- CLS after the change (announcement off): 320 = 0.0146 / 0.0270 / 0.0000,
  390 = 0.0192 / 0.0132 / 0.0000, 430 = 0.0186 / 0.0153 / 0.0000 (first visit /
  returning / fonts blocked). No regression, all ≤ 0.10.

Evidence: `docs/review/nk2-homepage/mobile-nav/` (header and taskbar strips plus
full viewports at 320/390/430, the first-visit consent state and the desktop
1440 control). `npx tsc --noEmit` 0, `npm run lint` 0, `npm run build` 0,
`npm test` 171/172 files and 1750/1751 tests — the one failure was
`tests/order-status-labels.test.ts` hitting its 15 s timeout under load and
passing 5/5 when run alone. Smoke 12/12.

## Correction 12 — promotional band recomposed to the approved reference

The approved reference drawing — not the shipped arrangement — is the target for
this band, so the composition was rebuilt around it at both breakpoints. Same
assets, same type, same CTA colours, same administrator-configured content; only
the placement changed.

### Desktop / tablet (≥768)

- She sleeps on her pillow at the far left, on the cream cloud shelf, with the
  sleep marks above her head instead of floating over the lettering.
- GT-07 desktop lettering sits centred over the band (`left 27% / width 46%`),
  the graphic ribbon hangs directly beneath it, and the live campaign sentence
  then the CTA stack under the ribbon on the same axis — the reading order the
  reference draws.
- GT-08 badge top-right, clapperboard bottom-right with the popcorn pile beside
  it, hearts near the lettering, all under the copy layer.
- The ribbon is a FLOW row above the sentence, not a positioned overlay. The
  copy column is bottom-anchored, so it grows upward; a two-line sentence at
  768–1100 px rose into a positioned ribbon (measured: ribbon 266–403 px wide at
  y 100–131, sentence starting at y 124). In flow the gap is real at every
  width: 768 → ribbon ends 116, sentence starts 124; 1440 → ribbon ends 162,
  sentence starts 170.
- `aspect-ratio: 1240/268` plus a `min-height` also forced a min-WIDTH
  (250 × 1240/268 = 1157 px) and overflowed every tablet; the band height is now
  `clamp(250px, 21vw, 268px)`. Band width at 768 = 720 px, at 1024 = 976 px,
  `overflowX = 0`.

### Phone (320–430)

- Left: the sleeping mascot on her pillow and cloud, roughly half the band.
  Right: GT-07 two-line lettering, the ribbon tucked under its right end, then
  the live sentence and the CTA — four protected rows in flow, so the ribbon and
  the owner's copy cannot cross at any width or text scale.
- The lettering starts below the blob's wavy top edge (`padding-top: 18px`) so
  no stroke rides the cream, and is right-aligned inside a 76 % column.

Measured at 320/360/390/430: ribbon↔sentence overlap 0 px, sentence↔CTA overlap
0 px, `overflowX = 0`, CTA still resolves to `/search`; band height 296–353 px
(295–352 px with a 143-character campaign sentence). With the sentence and CTA
at 200 % text the rows grow to 526–610 px with the same 0 px overlaps.

### Unchanged

Playpen Sans Thai and Anuphan, the GT-01…GT-10 set, the mascot and catalogue
artwork, the orange gradient CTA, `hasPromoBannerCta` / destination safety, the
admin's headline fallback (real text whenever the headline is not the approved
line) and the PIX-I05 switch. No artwork was generated.

Evidence: `docs/review/nk2-homepage/promo/` (`promo-{320,360,390,430,768,1024,1440}.png`
and `probe.json`). `npx tsc --noEmit` 0, `npm run lint` 0.

## Correction 13 — targeted category artwork integration (targeted-v1)

Codex's targeted package (`assets-source/brand/category-artwork/targeted-v1`)
ships two precomposed scenes and two catalogue badges. They are integrated by
semantic group, not by slug string, so a renamed or child category keeps the
right card.

| group | environment | representative mark |
| --- | --- | --- |
| streaming (`movie-series`) | unchanged CAT-01 strawberry pink, art-only character + playback motif | Netflix |
| music (`music`) | `cat-04-music-*` — golden peach, headphones, mascot, cream clouds | Spotify (`badge-spotify.webp`) |
| chinese (`chinese-apps`) | `cat-05-chinese-apps-*` — rose pink, lantern + blossom motif, mascot | Bilibili (`badge-bilibili.webp`) |

- Ten new files, content-hashed into `public/brand/homepage/` and registered in
  `src/lib/homepageArt.ts` (70 → 80 ids; `tests/brand-assets.test.ts` pins the
  count, byte sizes, dimensions, alpha and hash).
- Layout order is still pink → peach → pink, guaranteed by `GROUP_ART` plus the
  slug planner (`categoryArtGroup`), and every card keeps its live route, name
  and count — no catalogue data was touched.
- Streaming keeps its CAT-01 treatment; the Chinese chip is now Bilibili and the
  lantern lives inside the scene as decoration, so nothing fabricated appears.

### Placement

- Phone: two small cards then the full-width third card (unchanged grid), the
  full mobile scene `cover`-fitted and anchored right; below 170 px of card
  width (the 320 px two-up case) the transparent `*-corner` takes over with
  `object-fit: contain` at the bottom right — the package's own 320 proof rule.
- Tablet (768–1023): the three cards are taller than the export is wide, so the
  desktop corner cut is used, bounded to the right 40 % of the card.
- Desktop (≥1024): the full desktop scene, `cover`, right-anchored. A cover crop
  only ever removes the clear left 60 %.
- Badge/title/count is one ordered stack: 26 px mark above the name on the
  narrowest cards, 32 px beside it once the card passes 280 px, 38 px beside it
  from 768 px up. `text-wrap: pretty` plus the measured font sizes keep each
  live title on one line at every width (12/13/14.5/19 px), which removed the
  mid-word Thai breaks ("เพลงและมิ|วสิก").
- The administrator `artworkUrl` slot is unchanged in priority and now sits at
  `z-index: 3` so an uploaded image is never hidden by a scene.

Measured at 320/360/390/430/768/1440: `overflowX = 0` everywhere, one-line
titles, single-line counts, card heights 112/132, badge 26/32/38 px. CLS with
the announcement off is unchanged from Correction 11 (320 0.0193/0.0270, 390
0.0192/0.0132, 430 0.0186/0.0149; fonts blocked 0). `npx tsc --noEmit` 0,
`npm run lint` 0, smoke 12/12.

Evidence: `docs/review/nk2-homepage/categories/categories-{320,360,390,430,768,1440}.png`.

## Correction 14 — Movie Night parity, taskbar polish, readability (2026-12-04)

Build 699 was approved for a light-mode demonstration. The dark capture showed
the composition was authored in Cozy Day only: literal cream surfaces stayed
cream while the storefront ink tokens flipped to their night values, so several
panels had light text on light ground or cocoa text on cocoa ground. This
correction is the night half of the same composition — no geometry, no type
family, no approved image and no destination was changed.

### Task A — Movie Night surfaces

Every literal that carried live text was paired with a night twin. Values come
from the existing forest of tokens (`--bg-nav`, `--bg-surface`, `--fg-*`,
`--clay-*`) wherever a token already existed.

| Surface | Before (dark) | After (dark) |
| --- | --- | --- |
| Header bar | literal `#fff7ec` + light inset line | `var(--bg-nav)` `#33251d` + `--stage-nav-line` |
| Header nav label | `clay-300` on `#fff7ec` — **1.27:1** | `clay-300` on `#33251d` — **10.91:1** |
| Section lettering (GT-03/04/09/10) | cocoa `#36170e` art on `#38291f` — **~1.1:1** | re-inked champagne (`.nk-heading-art` filter) |
| Step card | `#fffcf5` white slab | `#4a3426` raised cocoa + `#5f4633` hairline |
| Step platform (`.step-hill`) | `#4a3728` — same value as the new card (a hole) | `#7a5334` caramel shelf + 1 px highlight |
| Step title / body | cocoa on cream | `10.96:1` / `6.70:1` |
| Product stage | `#fffdf8` white plate | `#f8eddd` warm parchment + `#e3d1b9` divider |
| Product title | `#4c2b1c` on `#4a3426` — **1.08:1** | `#fdf0e2` — **10.35:1** |
| Product meta / was / wishlist / “ดูสินค้า” | cocoa-family literals | `#e0c7ad` / `#c0a08a` / `#c3a084` / `#5a4433`+`#f7e6d1` |
| FAQ card | `clay-800` `#6b4f2e` (a step lighter than every other card) | `#4a3426` + `clay-100` question ink |
| FAQ answer | `--nk-text-secondary` cocoa on cocoa | `#eadcc3` via the night ink block |
| Footer | already token-driven | unchanged; re-measured 9.37:1 body / 15:1 links |
| Phone taskbar | `bg-surface-base` + `clay-200` labels | already correct; now captured in both themes |
| Drawer | `bg-surface-base` + `fg` roles | already correct; now captured in both themes |

The missing pieces were two, and both are one-line-shaped:

1. **The header's cream was a literal**, declared in `globals.css` for
   `[data-nav-surface='stage']` with no dark twin — `tokens.css` already
   published the night stage surface, nothing read it.
2. **The typography roles declared their ink once** (`--nk-text-primary`,
   `--nk-text-secondary`, `--nk-text-price`) on `.nk-type`. A night block now
   re-declares those three. `--nk-text-promo` is deliberately excluded: the
   promo sentence sits on the approved pink band in both themes.

The hero is deliberately still the approved light scene: its lettering, disc,
app tiles and mascot are fixed artwork, and re-keying the scene would be a
redesign of an approved composition. The header above it is now cocoa, so the
bar reads as chrome and the hero as a lit scene.

Gate: `tests/theme-parity-movie-night.test.ts` (M1–M7) pins each pair at the
source level; the rendered counterpart is the six-theme capture below.

### Task B — client mobile navigation polish

The highlighted reference was not attached to this assignment either; the list
in the brief was implemented literally and no destination was touched.

| Refinement | Before | After |
| --- | --- | --- |
| Inactive icon + label | `clay-700` `#8c6d46` — **3.4:1** at 10 px | `#5b3726` chocolate — **7.6:1** |
| Active icon | peach outline | filled golden-orange `#f7941d` (`fill="currentColor"`) |
| Active label | `peach-600` — **3.3:1** | `#a8431a` — **5.9:1** |
| Phone header | cream `#fdf1e4` + corner pink glow | pink band `#ffe7f0` → `#fdf1e4`, plus the `#ffc9dd` corner |
| Cart badge | 20 px circle, label always carried a count | hidden when empty (label drops the parenthetical), 18 px min pill with a 99+ cap and a ring matched to the bar |

Promotion stays the reference tag mark (lucide `Tag`); the change it needed was
the ink contrast above, not a different glyph. Destinations and active-state
logic are unchanged (`/#promo` still comes from `PROMO_ANCHOR_ID`).

### Task C — readability

- **Trust strip.** Three ~90 px columns at 320 px were the reason for the 8.5 px
  type and the two-line `-webkit-line-clamp`, and the clamp cut real copy (the
  7-day replacement window, the 24-hour delivery term) mid-sentence. On phones
  the strip is now a list — icon, title, complete description, one badge per
  row, unclamped — at 13/12 px. From 768 px it returns to the reference's three
  columns at 12/10.5 px, also unclamped. Verified by `scrollHeight` scan: no
  trust title or description is clipped at 320/360/390/430/768/1440.
- **Product marks.** Every catalogue mark now sits in one optical box —
  `max-h-[58px] max-w-[86%]`, `object-contain`, no padding — so a wide wordmark
  can no longer outscale an icon mark on the same row. Proportions and the
  approved artwork are untouched; the gate in
  `tests/catalogue-artwork-integration.test.ts` was updated to the new box.

### Verification

- `npx tsc --noEmit` 0 · `npm run lint` 0 · `npm run build` 0.
- Full suite green (see the run log beside this file); the new parity gate is 8
  tests, and the catalogue gate still asserts the mark contract.
- Two-theme sweep at 320/360/390/430/768/1440: `scrollWidth === clientWidth`
  everywhere (no horizontal overflow), no console errors, no clipped trust copy.
- Dark contrast spot-checks after the fix: nav 10.91, product title 10.35, step
  title 10.96, step body 6.70, FAQ question ~11.4, footer 9.37/15.
- Not measured this round: CLS. The trust strip is taller on phones, but it is
  server-rendered in its final height, so it cannot shift after paint; the 699
  matrix was not re-run.

Evidence: `docs/review/nk2-homepage/final/` —
`desktop-1440-{light,dark}.png`, `mobile-390-{light,dark}.png`,
`mobile-320-{light,dark}.png`, `taskbar-{light,dark}-390.png`,
`drawer-{light,dark}-390.png`.

## Correction 15 — promotional band composition (Build 700)

The owner kept the individual artwork but rejected the arrangement: in both
themes the band read as separate pieces sharing a pink rectangle rather than as
one illustrated scene. Nothing was redrawn — every change below is layout, size
and stacking on the approved assets.

### What was structurally wrong

- The desktop lettering and ribbon were **positioned paint** in the scene layer
  while the sentence and the CTA were a second, independently anchored column:
  the "group" was four elements that only happened to line up at 1440.
- The scene layers were sized by their file boxes, not by their drawings. The
  pink blob's own silhouette (measured from the PNG alpha: its top edge runs
  y 24–45 and its bottom edge y 191–244 inside a 268 px band) sits well inside
  those boxes — so the mascot's pillow, the cream cloud, the popcorn and the
  board all hung past the blob and were cut flat by the band's rectangular
  frame. On cream that cut is invisible; on cocoa it is four hard edges.
- The supporting sentence rendered at 18 px/600 in Playpen: the
  `.nk-promo-body` size in `globals.css` never applied because the typography
  layer's `.nk-type .nk-promo-body` wins on specificity. On a phone it broke
  into three short ragged lines at half the band's width.

### What changed

| | Before | After |
| --- | --- | --- |
| Lettering width | 541 px painted (43.6% of the band) | 418 px (33.7%) — the reference's own third |
| Phone lettering | 203 px (54%) | 139 px (37%) |
| Ribbon | absolute paint on desktop, flow row on phones | the same in-flow lockup row at both breakpoints, 3 px under the lettering |
| Support sentence | 18 px display face, 3 ragged lines at 50% on a phone | 12 / 12.5 px, balanced, two lines over 74% |
| CTA | 46 px, its bottom on the blob's edge | 42 px, 8 px inside the curve at both breakpoints |
| Band height | 268 desktop / `min(352px, 92vw)` phone | 285 desktop (the reference band's 4.35:1) / 340 phone |
| Scene placement | file boxes, 5–28 px past the blob | painted shapes, inside the curve |

- One flow column (`lettering → ribbon → sentence → CTA`) at both breakpoints,
  so a longer admin sentence pushes the button instead of landing on it. The
  dead absolute `.nk-promo-ribbon-abs` layer is gone.
- The mascot, the cream shelf under her, the popcorn and the board are placed
  by their painted bounds: the cloud reads as ground behind her pillow, the
  pile leans on the board's lower left, and all four bottom out inside the
  blob. The badge stays a sticker that may cross the shoulder, as the
  reference draws it.
- Phone heights are flat: `min(352px, 92vw)` gave a 320 px phone a 294 px band,
  exactly where the button already sits lowest — the scene lost 58 px and the
  mascot had to go under the CTA. 340 px keeps the rows protected at 320 and
  leaves the scene its own third.

### Preserved

Approved artwork (no re-export, no new file), Playpen Sans Thai + Anuphan, the
golden-orange CTA gradient and its ink, the admin headline/body/CTA and its
destination, the `/#promo` anchor, the protected copy rows and the 320 px
no-overlap fix.

### Verification

- `npx tsc --noEmit` 0 · `npm run lint` 0 · `npm run build` 0 · `npm test`
  173 files / 1759 passed / 16 skipped.
- Geometry dump of every layer at 1440 / 1024 / 768 / 390 / 320 in both themes:
  no layer's box crosses the band, and no painted shape crosses the blob's
  curve except the badge's intended sticker overlap.
- Captures at 1440 / 390 / 320 in both themes with no console errors.
- Not measured this round: CLS. The band's height is static CSS and the section
  is server-rendered.

Evidence: `docs/review/nk2-homepage/final/` —
`promo-{1440,390,320}-{light,dark}.png`,
`promo-before-after-{1440,390}-{light,dark}.jpg` (before = build `2b609bf`),
`promo-reference-{1440,390}.jpg` (approved reference above, this build below).
## Correction 16 — farewell composition (Build 709)

The owner rejected the band above the footer: the thank-you lettering, the
mascot, the pink doodle and the tiny heart read as four separate floating
objects with a lot of empty cream around them. Nothing was redrawn — all four
approved assets are the same files, and the footer band itself is untouched.

### What was structurally wrong

- The four pieces were a **vertical stack inside a full-width column**: a 320 px
  lettering with a 210 px mascot directly under it, filling 341 px of a 551 px
  column. That column was 341 px tall beside a 248 px FAQ, so the band carried a
  125 px empty strip under the accordion, and the stack read as one narrow
  ribbon floating in the middle of the band's right half.
- The two accents were **absolute to the column, not to the artwork**. The
  doodle sat at the column's very left edge — 115 px left of the lettering at
  1440, 80 px at 390 — and the heart at `right: 10% / bottom: 18%`, ~200 px right
  of the mascot's centre and 61 px above the composition's bottom. Both hung in
  space: on a phone the doodle was above-left of the first line and the heart
  below-right of the mascot, so the four parts spanned the full 366 px at three
  different heights.
- The composition then ended in its own padding (32 px desktop / 8 px phone),
  so the block never closed on anything: cream under the FAQ, cream beside the
  text, cream under the mascot.

### What changed

| | Before | After |
| --- | --- | --- |
| Grouping | lettering stacked above the mascot, accents on the column's edges | lettering **beside** the mascot, accents attached to the artwork |
| Column use (1440) | 320 px content in a 551 px column | 522 px cluster (lettering 308.5 + gap 16 + mascot 198.4) |
| Composition height | 341.6 / 245.2 / 245.2 px (1440 / 390 / 320) | 205.5 / 135.2 / 109.3 px |
| Farewell band height | 373.6 / 499.2 / 522.4 px | 280.2 / 389.2 / 386.6 px |
| Empty strip under the FAQ (1440) | 125.4 px | 32 px (the section's own `pb-8`) |
| Doodle | absolute at the column's left edge, 17–22% of the column | underline under the lettering's second line, 42% of the lettering at `top: 90%` |
| Heart | `right: 10% / bottom: 18%`, 28 px, ~200 px from the mascot | beside the mascot's head, at the mascot end of the text↔mascot gap (`left: 55%` desktop / 53% phone), 22 px desktop / 16 px phone |
| Total page height (1440) | 3405 px | 3312 px |

- The lettering and its doodle are now one `.nk-farewell-lockup`, so the swoosh
  is positioned against the lettering box at every width instead of against the
  column that only happened to look right at 1440.
- The lettering and the mascot are **proportional** (56% / 36% of the column):
  the cluster keeps its ratio from 320 to 1440 without a second breakpoint, and
  the mascot stays the tallest element at every width — the reference's own
  hierarchy, where the text supports the mascot.
- The grid is bottom-aligned on `md+` (`md:items-end`), so the mascot's feet and
the accordion's last row share one baseline: the cluster sits on the band's
floor, next to the footer, instead of floating in the middle of it.
- No new files and no re-crops: `gt-10-thank-you`, `gt-10-farewell-flourish`,
  `he-04-pink-heart` and the `celebrate` mascot are the approved assets.

### Preserved

Approved artwork, Playpen Sans Thai + Anuphan, the cream/cocoa palette, the
`nk-heading-art` dark re-ink of the lettering, the `sr-only` heading
"ขอบคุณที่สนับสนุนครับ จาก น้องกะทิ", the FAQ accordion and its admin rows. The
footer is untouched: `nk-footer-wave` keeps its 64/96 px and its `cover` crest,
and the measured hand-off is unchanged — 0 px farewell→stats and 0 px
stats→wave at 1440, the 64 px taskbar spacer at 390.

### Verification

- `npx tsc --noEmit` 0 · `npm run lint` 0 · `npm run build` 0 · `npm test`
  173 files / 1759 passed / 16 skipped.
- Geometry dump at 1440 / 1024 / 768 / 390 / 320 in both themes: the doodle's
  box stays inside the composition's bottom edge, the heart stays in the
  lettering↔mascot gap without crossing the mascot's box, and the lettering stays
  inside its column.
- Final candidate built from the committed HEAD after `rm -rf .next`:
  `/api/v1/version` reports `gitSha` = HEAD with no `-dirty` suffix,
  `buildNumber` = `git rev-list --count HEAD` (709) and `version` 1.2.6, and
  `/api/v1/health` reports `database: ok`.
- Captures at 1440 / 390 / 320 in both themes taken from that running build, no
  console errors.
- CLS measured on a cold load with a `PerformanceObserver` on layout-shift
  entries (`hadRecentInput` excluded) after walking the whole page, twice on
  the candidate: 0.000–0.056 over 1440 / 390 / 320 in both themes. It moves run
  to run with the hero carousel and lazy images; every measurement is inside the
  0.1 "good" band, and the farewell band itself contributes nothing — it is
  static CSS sized in percentages.
- Functional smoke: `/`, `/api/v1/products`, `/api/v1/categories`, the FAQ
  disclosure, the `#promo` anchor and the taskbar links.

Evidence: `docs/review/nk2-homepage/final/` —
`farewell-{1440,390,320}-{light,dark}.png`,
`farewell-before-after-{1440,390}-{light,dark}.jpg` (before = build `f3883f6`).

### Superseded by the painted scenes

`e382138` ("Integrate the approved Cozy Day and Movie Night artwork") replaced
this component composition — and correction 15's promo composition — with one
painted scene per band and breakpoint (`nk-v2-farewell-scene`,
`nk-v2-promo-scene`, `public/brand/homepage-v2/*`) plus the real GT-10 lettering
on top. So the markup and the geometry table above describe the band between
`286ad45` and that commit, not HEAD. The correction's goals survive in the
painted version — one cluster, the lettering beside the mascot, the doodle under
it, hearts at the mascot, a compact phone band — and the images in `final/` are
the pre-`e382138` captures; the acceptance run's captures of the painted bands
live with that run's artifacts, not here.

## Build integrity — the stale stamp on the Build 700 candidate (2026-12-04)

Independent inspection of the Build 700 candidate found branch HEAD `2b609bf`
while the compiled bundle and the running preview both reported
**BUILD_NUMBER 699 · SHA 5a6c752-dirty**. Nothing in the source was wrong: the
served `.next` was.

- `next start` serves whatever is on disk in `.next`; it has no idea which commit
  the working tree is on. `scripts/stamp-git-sha.mjs` writes `.next/GIT_SHA`
  (`git rev-parse HEAD`, plus `-dirty` when `git status --porcelain` is not
  empty) and `.next/BUILD_NUMBER` (`git rev-list --count HEAD`) **at build
  time**, and `/api/v1/version` reads those files off the running deployment's
  disk on purpose — the panel env var is the thing that goes stale.
- So `699 / 5a6c752-dirty` is an honest report of an older build: compiled when
  HEAD was `5a6c752` with uncommitted changes in the tree (the `-dirty` suffix),
  never replaced. `2b609bf` is commit 700 by `rev-list --count`, so the number
  could never have matched the `.next` that preview was serving. The visual work
  in `2b609bf` was on disk the whole time; the process simply was not serving it.
- The correction is procedural, not code: commit first, then
  `rm -rf .next && npm run build`, then start, then compare
  `/api/v1/version.gitSha` with `git rev-parse HEAD` and `buildNumber` with
  `git rev-list --count HEAD`. A `-dirty` suffix, or a number that is not HEAD's
  commit count, means the process is serving a build that does not match the
  candidate — rebuild before capturing acceptance evidence.
- Verified on this candidate: `gitSha` equals the commit this section ships in
  with no suffix, `buildNumber` `709` = `git rev-list --count HEAD`, `version`
  `1.2.6`, database ok.

## Correction 17 — header/navigation fidelity (Build 710)

The owner's review of the homepage header: it did not look like the drafted
band. The bar read as a toolbar — too tall, the lockup pushed in from the page
edge, and every header action sitting in its own outlined circular plate —
while the draft draws a flat cream band, a tighter lockup, destinations on a
wider rhythm and two bare line marks at the right.

The draft band was measured instead of guessed at. Its labels sit **35–41 px**
apart at 1440 (column-run scan of the reference band in
`compare-reference-v2-desktop.png`), its active destination is the label in
warm orange over a thin rule on the label's own width, and its actions are a
magnifier, a hairline and a cart with a badge — no containers.

### What changed (1440)

| | before | after |
|---|---|---|
| bar height | 64 px (65 with the border) | **58 px** (59) |
| lockup | 120×46 at x 58 | **110×42 at x 35** |
| page inset | `clamp(28px, 4vw, 70px)` | **`clamp(16px, 2.4vw, 36px)`** |
| destination box | 45 px tall, `px-4 py-2.5` | **41 px, `px-4 py-2`** |
| label to label | 44 px | **37–38 px** |
| header actions (1440) | 8 of 8 with a 1 px outline + fill | **0 of 8 — bare marks** |
| between magnifier and cart | — | **1×22 px hairline** |
| active destination | pink pill / inset bar + short `::after` | **orange label, 2.5 px rule on the label width** |
| hover on a destination | sunken pill + 2 px lift | **colour only** |
| band's bottom edge | `inset 0 -1px 0` hairline | **none — the bar runs into the hero** |

The bar is one height at every width (58 px from `md`, 56 px below it), so the
stretched `md:h-16` step is gone. The lockup keeps its designed 42 px rather
than the 46 px the hero block used to force. Destinations keep their 16 px
padding — the flex gap does the tightening — so the active rule still lands on
the label's own ink.

`nk-nav-divider` is new and appears only where the magnifier does (the homepage
at `xl`, where the desktop search field steps aside). The active/hover
treatment is scoped to `.nk-nav-links` rather than the stage, so `/search`
shows the same rule as the homepage instead of falling back to a pill.

### Preserved

Every destination, href, `aria-current` rule and the `/search`-with-category
inert state; the search field and its suggestions; the cart badge and drawer;
notifications, support, profile, theme and motion controls; the phone drawer and
its 44×44 menu target; focus rings (the actions lose paint, not their
`outline`); dark mode. No DOM was reordered — one decorative `<span>` was added.

### Verification

- `npx tsc --noEmit` 0 · `npm run lint` 0 · `npx vitest run` 173 files /
  1758 passed / 16 skipped (unchanged), run on `4f5da25` (the last code
  commit before this log entry).
- Build **712**, whose stamp is `59c6b83` with `buildNumber` 712 = `git
  rev-list --count HEAD`; `.next/GIT_SHA`, `git rev-parse HEAD` and
  `/api/v1/version.gitSha` all agree and the tree was clean when the stamp was
  written. `59c6b83` differs from the checked code commit only by this log
  entry, so the bundle it stamps is the bundle those checks cover.
  `/api/v1/health` healthy, database ok.
- Captured at 1440 · 768 · 390 · 320 in both themes: bar 59/59/57/57 px, no
  console errors, no 4xx/5xx on the homepage, `/api/v1/products` and
  `/api/v1/categories` 200.
- Behaviour smoke: hovering a destination leaves the box transparent with no
  transform; the magnifier focuses with a 2 px outline at 44×44; the cart opens
  its drawer; the phone menu is 44×44 and opens the drawer; the divider is
  1×22 px at 1440 and `display:none` at 390.
- Evidence: `tmp/acceptance-captures/navbar/` — `compare-1440-light.jpg`
  (draft / before / after), `compare-1440-dark.jpg` (before / after / `/search`
  active), `compare-390.jpg` (before / after light / after dark), plus the raw
  `final-*` captures.

### Known, out of scope for this correction

- Our four destinations are `สินค้าทั้งหมด · สินค้าแนะนำ · รายการโปรด ·
  คำสั่งซื้อ` — none of them is `/`, so the homepage bar shows **no active
  destination** while the draft marks `หน้าแรก`. The treatment is implemented
  and visible wherever a destination matches (`/search` is captured); adding a
  home entry would change the client's label set and is left as a decision.
- The draft's band carries a peach/pink tint that runs into the hero art; the
  stage bar stays the flat cream `#fff7ec` it already had, which is within 1–2
  levels of the hero's `#fdf1e4` top. Tinting it belongs with the artwork pass
  Codex is still delivering.
- At 768–1279 the menu affordance keeps the concept's matte plate
  (`[data-nav-surface='stage'] .nav-matte`), so the tablet bar shows one
  outlined control where the phone and desktop show none. That plate was drawn
  deliberately and the draft has no tablet view; removing it is a decision, not
  a measurement.
- Opening the phone drawer still prefetches `/account/coupons`, which 404s.
  Pre-existing and unrelated to this change (no header markup or paint involved).

## Correction 18 — shopping-step artwork, five-destination bar, optical product cards (Build 715)

The brief asked for the approved alpha artwork, the draft's five-item desktop
navigation, consistent product cards and a polish pass, delivered as a
candidate for independent visual acceptance. Nothing was pushed or deployed.

### Artwork — the six alpha cutouts (`v2-shopping-steps-alpha-r1`)

- All six transparent WebPs from `assets-source/brand/v2-shopping-steps-alpha-r1`
  were copied into `public/brand/homepage-v2/` and checked against
  `replacement-manifest.json` (sha256 per file); the six files they supersede
  were deleted, so no build serves the old painted plates. `src/lib/homepageV2Art.json`
  carries the three new intrinsic sizes (500×420, 500×479, 500×437).
- The mascot is anchored to the card's lower edge — `background-position: center
  bottom` with no bottom padding — so the character stands on the card. There is
  no plate, ground ellipse or frame: the alpha is the only ground.
- Phone: the art is `flex: 1 1 auto` with `min-height: 62px`, so it grows into
  the gap the tallest sibling's copy leaves instead of stranding empty card
  below it. Measured at 390: cards 117×182, art 111×62 / 111×84 / 111×84.
- Desktop: art `flex: none`, 48% of the card, `clamp(96px, 11.4vw, 152px)`; the
  copy column is 52%. Measured at 1440: three cards 387×164, art 169×152.
- Copy stays live text at 10 px (phone) / 13 px (desktop), titles 12 / 18 px.

### Desktop bar — the draft's five destinations

`NAV_ITEMS` is now `หน้าหลัก · สินค้าทั้งหมด · วิธีการสั่งซื้อ · คำถามที่พบบ่อย ·
ติดต่อเรา`, with `jump` flags for the two in-page destinations (`/#steps`,
`/#faq`; the ids live on wrappers in `src/app/page.tsx` because gate R6 forbids
literal ids in `src/components/**`).

- Active state: a hash jump is never "active"; on `/` `หน้าหลัก` renders
  `#c05a24` with a 2.5 px `#f2913a` underline (measured at 1440: labels at
  x = 430, 525, 651, 771, 917 / 90–115 px wide, no collisions; at 1280 labels
  run 286→865; the bar is hidden at 768, as before).
- The destinations the draft drops (`สินค้าแนะนำ`, `รายการโปรด`, `คำสั่งซื้อ`,
  `โค้ดส่วนลด`, `ช่วยเหลือ`) stay reachable: an `xl`-only `เมนูเพิ่มเติม` control
  opens the existing drawer, which lists all ten entries (measured: one button,
  drawer opens with 10 labels). Account, wishlist, notifications, theme
  switching, search, support and cart are untouched.

### Product cards — one optical height

- `isCatalogueCard()` (`src/lib/catalogueArtwork.ts`) splits the two artwork
  kinds. Square marks are full-bleed at 100%; the 16:9 publisher cards are
  drawn at 214/512 width and 74.3% height, so both land on a 76 px optical
  icon (62 px on phones) without stretching. Measured at 1440: 207×104 card
  boxes, 198×76 marks, 84×76 fallbacks — one height across the row.
- Movie Night's media plate was a near-white `#f8eddd` square that read as a
  bright patch in the night theme. It is now warm parchment `#e4cbaa` with a
  radial gradient, and fallbacks no longer paint their own backdrop
  (`ProductArt surface="stage"`), so the card surface supplies the ground.
- Official artwork, fallbacks, admin overrides, prices and stock semantics are
  unchanged.

### Polish

Trust-strip density (`gap: 4px`, padding `7px 10px`, `margin-bottom: 8px`), step
card proportions (above), section rhythm around the steps band, footer density,
category text clearance and promo copy clearance. Playpen Sans Thai + Anuphan,
the approved CTA colours and the branded scrollbars are as approved.

### Verification (build 715, `f942f50`)

Compiled identity: `.next/GIT_SHA` = `git rev-parse HEAD` =
`f942f509c7be1b69accb155517da58b52b6fd792`, `BUILD_NUMBER` 715 =
`git rev-list --count HEAD`, `/api/v1/version` reports the same sha and build
number, `/api/v1/health` is `healthy` with `database: ok`, and the tree was
clean when the stamp was written (`EXIT=0`).

This log entry and the `candidate-v3/` images sit in the commit that
follows the build; they change no source file, so the bundle on the preview is
still that `f942f50` build.

Sixteen captures — eight widths × both themes, one fresh context each:

| width | light CLS | dark CLS | overflow | broken images | 4xx/5xx |
| ----- | --------- | -------- | -------- | ------------- | ------- |
| 320 | 0.0099 | 0.0079 | 0 px | 0 | 0 |
| 360 | 0.0024 | 0.0088 | 0 px | 0 | 0 |
| 390 | 0.0124 | 0.0124 | 0 px | 0 | 0 |
| 430 | 0.0065 | 0.0111 | 0 px | 0 | 0 |
| 768 | 0.0001 | 0.0011 | 0 px | 0 | 0 |
| 1280 | **0.1344** | **0.1365** | 0 px | 0 | 0 |
| 1440 | 0.0211 | 0.0213 | 0 px | 0 | 0 |
| 1920 | 0.0218 | 0.0118 | 0 px | 0 | 0 |

The only "clipped" nodes the audit reports are `sr-only` labels (1 px, clipped
by design) — no visible text is cut at any width.

Behaviour smoke on the same build: the bar renders five destinations in order
with `aria-current="page"` on `หน้าหลัก` and the orange active colour; the
`เมนูเพิ่มเติม` control (1 button) opens the drawer with all ten entries; the
cart opens its drawer; the FAQ exposes four questions and toggles
`aria-expanded` false→true; the hero and section CTAs point at `/search` (4)
and two product routes; `/#steps` lands with the band's top at 96 px, i.e.
clear of the 56–57 px sticky bar; no console errors in that run.

Code checks re-run on the delivered tree: `npx vitest run
tests/catalogue-artwork-integration.test.ts` 15/15 passed (the optical-size
contract rewritten for the 76/104 px boxes), `npx tsc --noEmit` 0, `npm run
lint` 0. The R6 (no literal ids in components) and catalogue gates stay green.

### Skipped tests — why 25 in 708 and 16 in 712

`git diff --stat f5d556e..HEAD -- tests` is empty, so no test file changed
between the two builds. The 16 current skips are the intentional ones
(admin-concurrency 4, coupon-cap concurrency 1, giftcode 5, retire-detached 2,
admin-training 4). The extra 9 are environmental: `deploy-artifact-selftest`
(8) and `release-identity` (1) guard themselves with
`describe.skipIf(!HAS_BASH)` / the same probe, where `HAS_BASH` is
`spawnSync('bash', ['-c', 'exit 0'])`. The 708 run was launched from a shell
without Git Bash on `PATH`; the 712 run had it. Nothing regressed — the 708
number is a skip that happens when the bash-dependent tests cannot run.

### Differences from the approved r1 proof

The proof renders in `assets-source/brand/v2-shopping-steps-alpha-r1/proofs/`
show the composition the artwork was approved on. Rendering them above the
delivered band (`reference-steps-*.png`) shows three things that differ on
purpose or by inheritance:

- **Mascots sit flush on the card's bottom edge.** The proof leaves roughly a
  6 px gap under each character; the brief asked for the mascot anchored to the
  lower edge with no plate, so the delivered card closes on the artwork. The
  proof's gap is the only place the two diverge in placement.
- **The gutter arrows are orange, not brown.** `.nk-step-arrow` is `#f2913a`
  (`#ffb066` at night) with a 16 px stroke-3 glyph — the PA-05 rules that
  predate this correction. The proof draws thinner dark-brown arrows at the
  card's mid-height. This was not changed here: it is an existing token, and
  moving it is a colour decision for the reviewer, not a placement fix.
- **Card height follows the tallest sibling.** The proof sizes each card to its
  own copy; the delivered grid stretches all three to one height (117×182 at
  390, 387×164 at 1440), which is what keeps the band's baseline straight and
  lets the phone art absorb the spare space.

### Known, and left as decisions

- **1280 CLS 0.134** (both themes). The hero's copy line reflows 426→389 px at
  t ≈ 902 ms when the web font swaps in; it is desktop-only, present before
  this correction, and the phone widths the brief budgets for are ≤ 0.021.
- **320 step copy**. At 320 the three card columns give the copy 77 px at 10 px
  type, and the longest run in card 1 (`หน้าร้านของเรา`, ~100 px) cannot fit, so
  it breaks inside the word. There is no overflow or clipping, and at 390 the
  same copy wraps at word boundaries. Fixing it means either type below legible
  size or a one-per-row phone composition — both are layout decisions, not
  polish.
- **Desktop step cards** keep the tallest sibling's height, so cards 2 and 3
  carry empty space under one-line copy; the mascot fills the space at the
  bottom of the card. Shortening them would misalign the printed band.
- **One intermittent console error**: a single `Minified React error #418`
  appeared in one of the sixteen audit runs (1280 light) and did not reproduce
  in six focused reloads of the same width and theme. Recorded rather than
  explained; it is not attributable to a component in this change.
- Opening the phone drawer still prefetches `/account/coupons`, which 404s —
  pre-existing and unrelated to the header markup.
- **Nothing was pushed or deployed**, and PIX-I05 stays off: the flag reads
  `NK_DELIVERY_TEMPLATES`, defaults to `false`, and no config or workflow in the
  worktree sets it.

### Evidence — `docs/review/nk2-homepage/candidate-v3/`

- `compare-nav-1440.png` — the 4-destination build-714 bar above the delivered
  5-destination bar (orange active item visible).
- `compare-steps-390.png` — old plate steps above the alpha cutouts at 390.
- `compare-steps-1440.png` — the same band at 1440, before / after.
- `compare-plate-light.png`, `compare-plate-dark.png` — the product media
  plate before / after in both themes (night plate no longer near-white).
- `evidence-cards-1440.png` — the product grid at 1440 in both themes.
- `evidence-nav-1440-1280.png`, `evidence-320-both-themes.jpg`,
  `evidence-390-both-themes.jpg` — width evidence in both themes.
- `reference-steps-390-light.png`, `reference-steps-390-dark.png`,
  `reference-steps-1440-light.png`, `reference-steps-1440-dark.png` — the
  approved r1 proof above the delivered band at each width and theme.
---

## Correction 19 — desktop CLS, narrow cards, mascot voice, placement audit, hydration hunt

**Candidate:** build 717 · `e815ded58f55d5a426b76ca4b47b464a7bb17638`
(`/api/v1/version` and `.next/GIT_SHA` agree; health `healthy`, database `ok`).
This log commit is documentation and evidence only — the compiled stamp is the
code commit above, as in the previous candidate.
Build 715's integration milestone is unchanged — the six approved alpha cutouts,
the five-item bar, the optical product cards and the night parchment plate are
all still the delivered ones. Nothing was pushed or deployed.

### A · Desktop CLS — root cause was `ch`, not the font

The hero lead carried `max-inline-size: 24ch`. `ch` is the advance of `0` in the
**first face of the stack**, so the measure itself changed when the display face
landed: 308 px in the Tahoma fallback, 427 px in Playpen Thai. Sampled every
40 ms on build 715 at 1280 light:

| t | face | lead measure | lead height | hero | #steps |
|---|---|---|---|---|---|
| 0 ms | fallback (7 faces ready) | 308 px | 112 px | 555 px | y 614 |
| 186 ms | Playpen Thai (8th face) | 427 px | 74 px | 525 px | y 584 |

One line less in the lead shortened the copy column by 37 px, so the hero lost
30 px and every section below it moved up — the recorded 0.1344 / 0.1365.

The measure is now `17.8em`, which is exactly the approved settled width
(17.8 × 24 px = 427 px) and is identical in every face, because `em` depends on
font-size only. No typography, size, weight, line-height, colour or hero
composition changed. No other `ch` measure exists in the storefront CSS.

CLS after the fix (cold context per run, both themes, the audit's scroll walk):

| width | Cozy Day | Movie Night | before (light / dark) |
|---|---|---|---|
| 320 | 0.0003 | 0.0170 | 0.0099 / 0.0079 |
| 360 | 0.0031 | 0.0031 | 0.0024 / 0.0088 |
| 390 | 0.0181 | 0.0003 | 0.0124 / 0.0124 |
| 430 | 0.0001 | 0.0138 | 0.0065 / 0.0111 |
| 768 | 0.0001 | 0.0001 | 0.0001 / 0.0011 |
| **1280** | **0.0018** | **0.0018** | **0.1344 / 0.1365** |
| 1440 | 0.0000 | 0.0000 | 0.0211 / 0.0213 |
| 1920 | 0.0007 | 0.0007 | 0.0218 / 0.0118 |

Worst case is 0.0181 — under the 0.05 preference, not just the 0.10 target.

### B · Narrow step cards

Three columns stay at 320 and the 10 px copy size is untouched. The 15 px the
copy was missing come from the band's side padding (12 → 6), the gutter
(8 → 4) and the card's inner padding (8 → 4) at `< 360 px` only:

| | before | after |
|---|---|---|
| card width | 93 px | 100 px |
| copy measure | 77 px | 90 px |
| card 1 last line | `เรา` alone | `ร้านของเรา` |

`line-break: loose` + `text-wrap: pretty` on the card copy let Thai break at its
own word boundaries and keep a single trailing word off its own line. All three
descriptions keep their complete live wording — no character was cut or
reworded. Cards remain equal height (203 px at 320, grid `items-stretch`) and
the artwork stays anchored to the lower edge (measured 1 px gap on all three).

Gutter arrows are now a thin chocolate `#7c4a2a` in Cozy Day and warm cream
`#ffe1bd` in Movie Night, with `strokeWidth` 3 → 2, matching the reference
connector.

### C · Mascot voice

Nong Kati is male. The poke dialogue was the only feminine-ending mascot copy in
the codebase (`นะคะ` appeared exactly once, in `HeroMascotPoke`):

- `อรุณสวัสดิ์นะคะ ☀️` → **`อรุณสวัสดิ์ฮะ ☀️`**
- `ราตรีสวัสดิ์นะคะ 🌙` → **`ราตรีสวัสดิ์ฮะ 🌙`**

Playful interaction takes ฮะ; the farewell lettering already said
`ขอบคุณที่สนับสนุนครับ จาก น้องกะทิ` and is unchanged. No global replacement was
run — a grep for `นะคะ`/`ค่ะ` across `src` now returns only the comment that
documents this rule, so no customer or administrator copy was touched.

### D · Hero and farewell placement — CSS or artwork?

Each reported concern was measured before anything was changed:

| concern | verdict | evidence |
|---|---|---|
| Hero artwork cropping / zoom | **artwork** | `background-size: 100% auto`: the 1500×578 light scene (1540×610 dark) is scaled to width and letterboxed, never cropped, up to 1.28× at 1920. At 1920 the light scene ends 22 px above the section edge. The tighter dark framing is baked into the night artwork. |
| App tiles crossing artwork | **CSS** | Disney+ sat at `right: 4%` (1166–1243 px at 1440) on the mascot's ear/cheek — the character box ends at 1224. YouTube sat on the popcorn bucket. |
| Greeting bubble | **CSS, correct** | Anchored to the mascot box's bottom edge; measured 111 × 30 px at (904, 424), inside the hero, no clipping in either theme. Only its copy changed (C). |
| Farewell space | **artwork + one CSS size** | The band's height is the scene's own 1440×360 ratio; the cream field and the wave that crosses the mascot's feet are baked into the approved art. |
| Farewell lettering size | **CSS** | `min(18%, 290px)` → `min(20%, 330px)`, the reference's 20 % of band width (256 px at 1280, 330 px at 1920). Placement unchanged. |
| Footer transition | **CSS, correct** | The wave meets the footer directly; no seam, gap or stray band at any audited width. |

The two CSS fixes: Disney+ moved to `left: 91.5%` (1280: 1171–1240, clear of the
mascot box that ends at 1088) and YouTube to `left: 91%; top: 56%` (1280:
1165–1233 at y 326–396, clear of the bucket), rebuilding the reference's
right-hand column — Disney+ over the TV's lower edge, YouTube beneath it.

**Reported for Codex, not changed:** the approved hero scene is composed tighter
in Movie Night than in Cozy Day (2.525 vs 2.595 ratio, larger character in the
same band), so the same CSS scale reads as more zoom at night; and the farewell
mascot's feet are drawn behind the wave crest, so no CSS placement can show them
fully.

### E · React #418 — investigated, not reproduced

The error was not accepted as "fixed by six reloads". What was run:

- **16 audit loads** (8 widths × 2 themes, cold context each): 0 errors.
- **18 deep loads at 1280** — returning light/dark, first visit, and first visit
  / returning under 4× CPU throttling, with a different motion preference every
  third run: **0** `#418`, 0 hydration warnings, 0 page errors.
- **Server HTML vs hydrated DOM**: every rendered text node compared (207 nodes).
  Identical. The only differences were Next's inline flight payload scripts
  (per-request nonce and the consent-derived banner state), which React does not
  hydrate as UI.
- **Code paths that could diverge**, each checked: theme (`ThemeProvider` renders
  `defaultTheme` first and adopts the stored/system value in an effect;
  `theme-init.js` only writes `<html>` attributes, which `suppressHydrationWarning`
  covers), consent (decided server-side from the cookie — verified: first visit
  `data-consent-open="1"` and banner in both server HTML and DOM; returning
  visitor absent in both), cart (state starts `null`, storage read post-mount),
  campaign clock (server `initialNow` passed as the first client value),
  announcement (server-read), notifications (fetched post-mount), reduced motion
  (state starts `false`, `matchMedia` read in an effect).

No root cause could be reproduced or found in those paths, so it stays recorded
as **unexplained, not resolved**. The one other console message the audit can
provoke is pre-existing and unrelated: opening the phone drawer still prefetches
`/account/coupons`, which 404s.

### F · Verification (build 717)

- `npm run build` → 0 (`.next/GIT_SHA` `e815ded…`, `BUILD_NUMBER` 717).
- `npx tsc --noEmit` → 0. `npm run lint` → 0.
- `npm test` → **177 files, 1758 passed, 16 skipped, 0 failed** (the skips are
  the four integration suites that need a live database or bash).
- Storefront smoke: nav order exactly
  หน้าหลัก|สินค้าทั้งหมด|วิธีการสั่งซื้อ|คำถามที่พบบ่อย|ติดต่อเรา with
  `aria-current="page"` and `rgb(192,90,36)` on หน้าหลัก; utility drawer opens
  with its 11 destinations; cart drawer opens; FAQ has 4 questions and toggles
  `aria-expanded` false → true; hero and promo CTAs both `/search`;
  `#steps` anchor lands at 96 px under the sticky bar; poke greeting reads
  `อรุณสวัสดิ์ฮะ ☀️` inside the hero.
- First visit vs returning: banner present → accepted → gone, cookie set, CLS
  0.0181 before and after the accept; returning visitor gets no banner and CLS
  0.0134. Announcement is disabled and absent in both.
- Overflow 0 px, broken images 0, failed requests 0 at every width and theme.
  The audit's only "clipped" hits are the product subtitles' intentional
  `line-clamp-1` ellipsis.
- PIX-I05 stays off (`NK_DELIVERY_TEMPLATES` unset).

### Evidence — `docs/review/nk2-homepage/candidate-v4/`

- `hero-1440-light.jpg`, `hero-1440-dark.jpg`, `hero-390-light.jpg` — the app
  tiles clear of the character and the popcorn, both themes.
- `steps-320-light.jpg`, `steps-390-light.jpg`, `steps-1440-light.jpg`,
  `steps-1440-dark.jpg` — the card copy at 320/390 and the band at 1440.
- `nav-1440-light.jpg`, `nav-390-light.jpg` — the five-destination bar with the
  orange active item, and the phone header.
- `promo-1440-light.jpg`, `promo-390-light.jpg`, `farewell-1440-light.jpg`,
  `farewell-1440-dark.jpg`, `farewell-390-light.jpg` — promotion and farewell.
- `full-1280-light.jpg`, `full-390-light.jpg`, `full-320-dark.jpg` — whole-page
  desktop and phone.
- `compare-hero-tiles-1440-light.jpg`, `compare-steps-320-light.jpg`,
  `compare-farewell-1440-light.jpg` — build 715 above, this candidate below.
