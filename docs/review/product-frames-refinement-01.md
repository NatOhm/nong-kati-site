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
| PF-01 Everyday | warm cocoa | `#4a3421` |
| PF-02 Christmas | muted festive brown | `#4a2f26` |
| PF-03 Songkran | cool muted teal | `#213c3d` |
| PF-04 Loy Krathong | deep muted plum | `#3f2b3a` |

Frame-local arbitrary values, not new global tokens: the brief scopes colour
changes to ProductFrame surfaces.

## Evidence (production build, isolated `nk_e2e`)

Measured on `/search` with a six-tile review grid — four distinct marks, one
complete promotional artwork left unframed, one product with no image so the
category fallback renders. Desktop 1280 and mobile 390, light and dark, all
four presets:

- Computed frame matte: `#4a3421` / `#4a2f26` / `#213c3d` / `#3f2b3a` — four
  distinct values in dark, unchanged light values (`#fff7ed`, `#fff1f2`,
  `#ecfdf5`, `#ffedd5`).
- Heart glyph contrast on its matte disc: 4.58:1 light, 10.18:1 dark. Stock
  badge text: 4.96:1 in both themes. Heart hit area: 44 × 44 px.
- Plate fill 45% / 10% of a 154.5 px (1280) and 117.7 px (390) box — a ~1.16:1
  lift on the dark matte, texture rather than a second tile.
- Unchanged geometry: card 227.2 × 355.9, frame 227.2 square (1280);
  173 × 301 / 173 square (390); horizontal overflow 0 in every combination.
- Responsive source selection unchanged: 256w on desktop, 192w at 390, 512w at
  390 @ DPR 2.
- Overlay failure (all `/brand-frames/**` aborted): overlay absent, product
  image and alt text intact, card geometry unchanged.
- Global disabled: 0 framed tiles, 0 `/brand-frames/` requests.

Screenshots live in the gitignored `tmp/product-frames-review/shots-refine/`.

## Checks run

- `npx tsc --noEmit` — 0 errors.
- `npx eslint . --max-warnings=0` — 0 warnings.
- `npm run build` — exit 0.
- `npm test` — full Vitest suite: **1425 passed / 5 skipped / 0 failed**
  (145 files passed, 2 database-race suites skipped by design).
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

- Selected (wishlisted) heart state and authenticated screens were not captured:
  the isolated database has no admin account.
- Only the `/search` and catalogue-card surfaces were exercised; the
  unframed-by-design product detail page is unchanged.
- If the owner prefers the plate removed entirely rather than softened, the
  single class string in `ProductFrame.tsx` is the only change needed.
