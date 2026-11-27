# Product Frame Refinement 01 — local handoff

Status: **local only** — not pushed, not deployed, not published to either
collaboration checkout. Base checkpoint `21b634e` on `redesign/nong-kati-2.0`.

Scope: the four bounded visual gaps Codex raised after the P1–P5 Adaptive
Product Frame System. No new preset, no new artwork, no schema migration, no
commerce change, no change to global dark-mode tokens.

## What changed

| Item | File | Change |
| --- | --- | --- |
| PF-R1 control visibility | `src/components/product/WishlistButton.tsx` | The heart carries its own theme-aware matte disc (`bg-surface/85`, `dark:bg-clay-950/70`), a hairline ring and `shadow-clay-xs`. Selected state moved from `text-coral-500` (2.9:1 on white) to the semantic `text-fg-error`. Hit area, hover/active squish, disabled state and the optimistic toggle are untouched. |
| PF-R1 stacking | `ProductCard.tsx`, `SearchProductCard.tsx` | Stock badge and favourite control wrappers are `z-10`, above the decorative layer, and the badge gains the same hairline ring so it stays crisp over upper-edge decoration. |
| PF-R2 logo backing | `src/components/product/ProductFrame.tsx` | The 68% neutral plate drops from `bg-surface/70` / `dark:bg-clay-800/40` to `bg-surface/45` / `dark:bg-clay-100/10`. Geometry (68% plate, 60% image, `rounded-[22%]`) is unchanged. |
| PF-R3 dark presets | `src/lib/productFrames.ts` | `PRODUCT_FRAME_BACKGROUND_CLASS` now gives each preset its own dark matte instead of the shared `dark:bg-clay-900`. |
| Regression gate | `tests/product-frames.test.ts` | New assertion in the existing suite: the four presets may not collapse onto one dark matte. |

## PF-R3 palette (approved V3 source)

Read from each preset's approved 1254 px dark master (dominant opaque colours)
and the Concept 01 palette direction, held dark enough to keep a light logo
legible:

| Preset | Direction | Dark matte |
| --- | --- | --- |
| PF-01 Everyday | warm cocoa | `#493326` |
| PF-02 Christmas | muted festive brown | `#39332a` |
| PF-03 Songkran | muted teal | `#293d40` |
| PF-04 Loy Krathong | deep muted plum | `#352d38` |

The cascade: this map was the only owner of the surface, and all four entries
pointed at the same `dark:bg-clay-900` token, so `#4D371F` was not computed per
preset — it was one literal selected four times. Fixing it needed no token
change, no component branch and no new CSS: one entry per preset in the map the
component already reads.

Frame-local arbitrary values, not new global tokens: the brief scopes colour
changes to ProductFrame surfaces.

## Evidence (production build, isolated `nk_e2e`)

Measured on `/search` with a six-tile review grid — YouTube, iQIYI, Netflix and
Spotify (the four marks cropped from the owner-approved Concept 01 composite,
handed to the fixture as data URLs so `public/` gains nothing), one complete
promotional artwork left unframed, one product with no image so the category
fallback renders. Desktop 1280 and mobile 390, light and dark, all four presets:

- Computed frame matte: `rgb(73,51,38)` / `rgb(57,51,42)` / `rgb(41,61,64)` /
  `rgb(53,45,56)` — four distinct dark values (`#493326`, `#39332a`, `#293d40`,
  `#352d38`), unchanged light values (`#fff7ed`, `#fff1f2`, `#ecfdf5`,
  `#ffedd5`).
- Heart glyph contrast on its matte disc: 4.58:1 light, 10.18:1 dark. Stock
  badge text: 4.96:1 in both themes. Heart hit area: 44 × 44 px.
- Logo clearance inside the 68% plate: 9 px per side at 1280, 7 px at 390 — the
  60% image box never reaches the plate edge.
- Plate fill 45% / 10% of a 154.5 px (1280) and 117.7 px (390) box — a ~1.16:1
  lift on the dark matte, texture rather than a second tile.
- Unchanged geometry: card 227.2 × 355.9, frame 227.2 square (1280);
  173 × 301 / 173 square (390); horizontal overflow 0 in every combination.
- Responsive source selection unchanged: 256w on desktop, 192w at 390, 512w at
  390 @ DPR 2.
- Overlay failure (all `/brand-frames/**` aborted): overlay absent, product
  image and alt text intact, card geometry unchanged.
- Global disabled: 0 framed tiles, 0 `/brand-frames/` requests.
- Real header-toggle theme switch: card 227.2 × 355.9 and frame 227.2 before and
  after, overlay `…-light-256w` → `…-dark-256w`, matte `rgb(255,247,237)` →
  `rgb(73,51,38)`.
- Shared URL reuse: four framed tiles → 1 distinct overlay URL, 1 network
  request (21,218 B).
- Seven established widths (320/360/390/430/768/1280/1440), PF-01 light and
  PF-04 dark: overflow 0 at every width; overlay 192w ≤ 390, 256w at 430 and at
  1280/1440, 512w at 768 where the 45vw slot is widest.

Screenshots live in the gitignored `tmp/product-frames-review/shots-refinement/`
(`grid-<preset>-<viewport>-<theme>.png`, `plate-soft-*`, `plate-unbacked-*`,
`overlay-failure-1280-dark.png`, `disabled-1280-light.png`,
`theme-toggle-after.png`).

Fixture provenance: the four marks are crops of the owner-approved Concept 01
composite (`app-compatibility-light.png`), taken 4 px inside each slab so the
composite's own cream plate is not carried along, rounded-masked and passed to
the isolated fixture as data URLs — no file is added to `public/`, no product
image is overwritten, and every seeded value is restored afterwards. One card
label is deliberately mismatched: search ranking puts the fourth framed slot on
the Bilibili product, so the iQIYI mark renders under a Bilibili label.

## Checks run

- `npx tsc --noEmit` — 0 errors.
- `npx eslint . --max-warnings=0` — 0 warnings.
- `npm run build` — exit 0.
- `npm test` — full Vitest suite: **1425 passed / 5 skipped / 0 failed**
  (145 files passed, 2 database-race suites skipped by design).
- `npm run build` re-run after the palette change — exit 0, stamp
  `6fab08e…-dirty` (dirty only from the preserved `capture.mjs` guard).
- Database: every write went through `tmp/product-frames-review/frame-db.mjs`
  (`NK_DB_URL` must match `/nk_e2e/`, `SELECT DATABASE()` asserted, synthetic
  fixtures only, prior state backed up and restored). After the run the
  `productFrames` settings row is absent again and no active product carries a
  seeded `imageUrl`.

## Preserved

- `21b634e` remains the base; this refinement is a separate, later commit.
- `docs/review/sprint-01-integrated/capture.mjs` is still modified by design and
  is not part of any commit here.
- No native master, no WebP derivative and no brand illustration was edited.
- Neither collaboration checkout was touched. The earlier Product Frame
  handoff remains in `collab-repo` as local commit `103c92f`, unpublished.

## Open items

- The plate is measured, not eyeballed: `bg-surface/45` over the light matte and
  `clay-100/10` over the dark one are ~1.02:1 and ~1.14:1 local lifts, i.e. a soft
  slab rather than a second card. Unbacked captures are in the same folder if the
  owner prefers none at all.
- The cropped marks keep the composite's own 1 px highlight edge on two of the
  four icons; it is part of the approved raster, not of the storefront image.

- Selected (wishlisted) heart state and authenticated screens were not captured:
  the isolated database has no admin account.
- Only the `/search` and catalogue-card surfaces were exercised; the
  unframed-by-design product detail page is unchanged.
- If the owner prefers the plate removed entirely rather than softened, the
  single class string in `ProductFrame.tsx` is the only change needed.
