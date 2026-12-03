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

| File | What |
| --- | --- |
| `client/desktop-1440x900.png` | Desktop viewport, 1440 × 900 |
| `client/desktop-1440x900-full.png` | Desktop full page (1440 × 3907) |
| `client/mobile-390x844.png` | Mobile viewport, 390 × 844 |
| `client/mobile-390x844-full.png` | Mobile full page (390 × 5220) |
| `client/capture-client.mjs` | Regenerates the four files above |

Done in this milestone: header, illustrated hero (lettering, full mascot scene,
CTA, trust chips), how-to-order steps, category band (3-up desktop, 2+1
mobile), product card styling and the 5-column recommended grid.

The promotion band, FAQ + farewell block and cocoa footer are also implemented
and visible in the captures, but this milestone only puts the five priority
sections up for review. Still outstanding: the asset-by-asset comparison round,
the spacing differences listed under “Remaining differences” below, and the
final accessibility sign-off on the new sections. Product photography in these
captures is demo seed data, not the shop's real catalogue imagery.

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

| Slot | Artwork |
| --- | --- |
| Hero | HE-01…HE-06 environment layers, Hero Mascot V2, GT-01 headline (desktop + mobile) |
| How to order | GT-05 heading, GT-06 step discs, Shopping V2 / Payment V7 / Celebrate V5 |
| Categories | GT-03 heading, CAT-01, CAT-02, CAT-03 (desktop + mobile compositions) |
| Recommended products | GT-04 heading over the live grid (5 columns at `xl`) |
| Promotion band | pink base + dots, Sleeping V2, sleep flourish, hearts, popcorn, clapperboard, cream cloud, GT-07 headline/ribbon, GT-08 badge |
| Farewell | GT-10 lettering, farewell flourish, heart, mascot |
| Footer | cocoa palette tokens, brand lockup, wave divider |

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
  have; it sits under the ribbon, so the band is ~10 px taller.
- The phone hero is ~100 px taller than the reference crop because it keeps the
  lead paragraph, starting price and trust chips as live content.
- Not deployed, not pushed.

## Re-running the captures

```bash
E2E_BASE_URL=http://127.0.0.1:3101 node docs/review/nk2-homepage/capture.mjs
```
