# Integrated review set — 2026-11-26 (all 20 approved assets)

Captured from the **locally running site**, not from the artwork sheets in
`docs/review/sprint-01/`. That folder proves the twenty approved files exist and were approved; this one
shows the shop rendering **all twenty** of them, at desktop and mobile, on the six surfaces a customer
touches.

- **Branch / worktree:** `redesign/nong-kati-2.0` in the primary checkout
  (`webapp/nong-kati/nong-kati`). Everything below is committed locally; nothing pushed, deployed or
  migrated, no credentials changed, `fix/payment-duplicate-hotfix` not merged.
- **Local run:** production build against the isolated database.
  ```bash
  DATABASE_URL="mysql://root@127.0.0.1:3306/nk_e2e" npm run build
  DATABASE_URL="mysql://root@127.0.0.1:3306/nk_e2e" npx next start -H 127.0.0.1 -p 4200
  ```
  `/api/v1/health` answered `healthy` with `database: ok` before the capture run. Kill whatever owns
  port 4200 first (`Get-NetTCPConnection -LocalPort 4200 -State Listen`) — `next start` exits
  `EADDRINUSE` otherwise and the old build keeps serving.
- **Viewports:** 1280 × 900 (desktop) and 390 × 844 (mobile), device scale 1, light scheme,
  `reducedMotion: reduce` so no entrance animation inflates a measured box.

## Where each of the 20 assets is placed

`assets/manifest.md` recorded the sixteen non-Sprint-01 assets as "not scheduled" / "not authorised".
That note is superseded: this build integrates them, and each one sits where its spec describes.

| # | Asset id | Placed on | Desktop box | Mobile box |
|---|---|---|---|---|
| 1 | `hero` (rev 2) | home hero | 208 × 208 | 96 × 96 |
| 2 | `shopping` (rev 2) | home how-to card 1, mobile step strip | 52 | 24 |
| 3 | `payment` (rev 7) | home how-to card 2, mobile step strip | 52 | 24 |
| 4 | `celebrate` (rev 5) | home how-to card 3, mobile step strip | 52 | 24 |
| 5 | `mascot-base` (rev 3) | footer brand strip — the shop's identity mark | 44 | 44 |
| 6 | `sleep` (rev 2) | FAQ empty state ("ยังไม่มีคำถาม") | 190 | 163 |
| 7 | `category-streaming` | bento tile, listing filter chip, product-card / cart / checkout thumbnails, PDP banner | 48 / 20 / 124 | 20 / 86 |
| 8 | `category-music` | same surfaces | 48 / 20 / 124 | 20 / 86 |
| 9 | `category-tools` | same surfaces | 48 / 20 / 124 | 20 / 86 |
| 10 | `category-editing` | same surfaces | 48 / 20 / 124 | 20 / 86 |
| 11 | `decor-vol1-01` … 16 `decor-vol1-06` | footer decorative band (six motifs, in set order) | 28 each | 28 each |
| 17 | `decor-vol2-01` (acorn) | FAQ empty card, beside the label | 20 | 20 |
| 18 | `decor-vol2-02` (leaf) | FAQ section heading ornament | 24 | 24 |
| 19 | `decor-vol2-03` (crown) | "หมวดหมู่สินค้า" heading ornament (replaces the lucide crown) | 24 | 24 |
| 20 | `decor-vol2-04` (composite crown) | "สินค้าแนะนำ" heading ornament | 24 | 24 |

Category art also replaces the 🎮 emoji every product card, cart line, checkout summary line, quick-view
and search row used to show when a product had no admin image — the shop now answers "no photo" with the
approved illustration for that product's category (`src/components/product/ProductArt.tsx`).

Placement rules that shaped this:

- **Bento art is desktop-only (`lg`).** At 390 the standard tiles are 171 px wide with ~31 px of
  art-free label width; the art would sit under the category name. The listing's filter chips carry the
  same four illustrations at every width, so phone visitors still see them.
- **No hidden or dev-only slots.** Every placement is in the shipped page tree and visible in the
  captures; nothing is hidden with CSS to satisfy a check (the `lg` rule above is a measured layout
  constraint with a mobile equivalent on the same asset).

## The per-asset matrix

`report.json` → `assetMatrix` is the gate. One row per approved id with:

- `derivatives` and `derivativesOk` — every shipped file answered `200` at exactly the byte count the
  registry declares (120 files: 20 assets × 3 widths × AVIF + WebP, in two registries);
- `frames` — each captured frame where that image **decoded** (`naturalWidth > 0`) into a non-zero
  rendered box, with its rendered width;
- `desktop` / `mobile` — true when at least one such frame exists at that width.

The run is rejected if the registry does not cover exactly 20 ids, if any derivative is missing or has the
wrong length, or if any id never renders at desktop **or** never renders at mobile.

| Check | Result |
|---|---|
| Approved assets covered | 20 / 20 |
| Derivatives resolving to declared bytes | 120 / 120 |
| Assets rendering at desktop width | 20 / 20 |
| Assets rendering at mobile width | 20 / 20 |
| HTTP status of every surface | 200 (12/12) |
| Horizontal overflow, either width | 0 px on all 12 |
| `<img>` that decoded to nothing | 0 |
| Placeholders, asserted per frame and per width (glyph, inline SVG in an image slot, `src`, `alt`, `data-placeholder`) | 0 / 0 (see below) |
| Console errors | 0 |
| Uncaught page errors | 0 |
| Failed requests (Next prefetch aborts excluded and listed) | 0 |
| Responses ≥ 400 | 0 |

### How "zero placeholders" is proved

The harness does not infer it. `measure()` walks the rendered DOM of every frame and records a
`placeholders` list plus `placeholderCount`, so `report.json` states the number per frame and per width
(`placeholders.perFrame`, `placeholders.byViewport`, `placeholders.total`). Five rules, all read from the
live DOM:

- **glyph stand-ins, generalized** — an element whose entire trimmed text is **one grapheme** whose base
  codepoint is in the astral pictographic range (U+1F000 and up) and matches `\p{Extended_Pictographic}`.
  There is no glyph list: any emoji stands in, including ones this project has never used. Text is
  segmenter-split, so `🖼️` (pictograph + variation selector) is one grapheme and matches, while a glyph
  inside a sentence does not;
- **inline SVG in an image slot** — an `<svg>` inside `<figure>`, `<picture>`, `[role="img"]`, or one of the
  `aspect-*` boxes that hold product/banner artwork, and not inside a button, link, `[role="button"]` or
  label. That is the positional discriminator: the site's own icons (lucide, ClayIcons mascot faces, nav
  marks) live in buttons and headings, not in artwork slots;
- **`src`** empty, blank, or pointing at a `placeholder` / `todo` file;
- **`alt`** carrying a TODO / unavailable / coming-soon / no-image marker;
- **`data-placeholder`** present as an attribute.

**Why the glyph rule is bounded at U+1F000.** This markup legitimately puts single symbols in elements:
`▶` (U+25B6) and `♫` (U+266B) in the hero's app badges, `−` (U+2212) in the quantity stepper, `✓` and `→`
inside Thai copy. All are BMP typography — text-presentation glyphs the design uses as characters — so the
range test leaves them alone, and `Intl.Segmenter` keeps a glyph inside a sentence out of scope. Measured
on `/`, `/search`, a PDP and the confirmation page: **0 hits**, while `🎮` (what used to sit on every
product card), `🖼`, `📷` and an arbitrary `🦖` all match.

**Exclusions, stated rather than implied.** `alt=""` is not flagged — every approved illustration is
decorative and `aria-hidden`, so an empty alt is the correct markup. `class="…placeholder:text-…"` is not
flagged — it is a Tailwind variant on form fields, which is why the attribute rule tests the
`data-placeholder` attribute exactly rather than a class substring. A single BMP symbol used *as* artwork
(`▶` alone in a box where a picture belongs) is not caught by the glyph rule; the page has no such slot
today, and the check a reader can run is
`[...document.querySelectorAll('body *')].filter(e => !e.children.length && ['▶','♫','−'].includes(e.textContent.trim()))`
— three hits on the homepage, all inside the hero badge or the stepper.

The gate can be shown to fail, for each class it claims. `NK_CAPTURE_PLANT` injects one stand-in into
every page before measurement; the plant lives only in that process:

```bash
# an emoji this project has never used — proves the rule is not a glyph list
NK_CAPTURE_PLANT="🦖" node docs/review/sprint-01-integrated/capture.mjs
# → ok: false, 12 problems "desktop/home: 1 placeholder(s) [glyph]" … both widths

# an inline SVG planted in a real image slot
NK_CAPTURE_PLANT="svg" node docs/review/sprint-01-integrated/capture.mjs
# → ok: false, 12 problems "desktop/home: 1 placeholder(s) [svg]" … both widths
```

Run it without the variable for the real set — the committed report is from that run.

## What is in the set

Twenty-two PNGs: a viewport frame (what a visitor sees on arrival, chrome included) and a full-length
frame for every surface that scrolls. The full-length frame hides the fixed header and mobile taskbar —
a stitched full-page screenshot paints `position: fixed` chrome once at whatever scroll offset it
happens to be in, which lands it mid-document and reads as an overlap that is not there.

| Surface | Route | Desktop | Mobile |
|---|---|---|---|
| Homepage / hero | `/` | `desktop-home-viewport.png`, `desktop-home-full.png` | `mobile-home-viewport.png`, `mobile-home-full.png` |
| Product listing | `/search` | `desktop-listing-viewport.png`, `desktop-listing-full.png` | `mobile-listing-viewport.png`, `mobile-listing-full.png` |
| Product detail | `/product/hbo-max-7-4k-4` | `desktop-detail-viewport.png`, `desktop-detail-full.png` | `mobile-detail-viewport.png`, `mobile-detail-full.png` |
| Cart | drawer, opened from the navbar | `desktop-cart-viewport.png` | `mobile-cart-viewport.png` |
| Checkout / payment entry | `/checkout`, after the contact step | `desktop-checkout-viewport.png`, `desktop-checkout-full.png` | `mobile-checkout-viewport.png`, `mobile-checkout-full.png` |
| Order confirmation | `/orders/14040061-46bd-42e1-b4f4-6f9b6863b526` (NK-2026-000017, completed, codes delivered) | `desktop-confirmation-viewport.png`, `desktop-confirmation-full.png` | `mobile-confirmation-viewport.png`, `mobile-confirmation-full.png` |

## Regenerating

```bash
# 1. build + serve (the two commands above), wait for /api/v1/health → "healthy"
# 2. capture
DATABASE_URL="mysql://root@127.0.0.1:3306/nk_e2e" node docs/review/sprint-01-integrated/capture.mjs
```

The script rewrites `report.json` and prints `ok: false` with a `problems` list if anything is red. It
parses both registries (`src/lib/brandAssets.ts`, `src/lib/brandIllustrations.ts`) for the derivative
list, so a renamed or added file is picked up without editing the script.

**Artwork pipeline.** `tmp/make-brand-derivatives.mjs` cuts the sixteen new derivatives from the masters
in `assets-source/brand/generated/` (alpha trim + 5% margin, AVIF + WebP, content-hashed filenames) and
writes `tmp/brand-derivatives-16.json`; `tmp/make-brand-registry.mjs` turns that into
`src/lib/brandIllustrations.ts`. `tests/brand-assets.test.ts` pins all 120 files.

**Local data.** The cart is seeded through `localStorage` (`nk_cart:v2` plus the matching
`nk_cart_session` key, otherwise the provider rejects it as a foreign session) with two real variants
from `nk_e2e` (`cmwx1dnnq…` ฿25 and `cmwx1dnr9…` ฿89). Checkout is a real order creation, so each run
expires the previous orders created under `review-capture@nong-kati.test` and tops those two variants'
stock back up — only rows with that review email are touched. Each run leaves one new
`pending_payment` order behind; the next run expires it.

**Confirmation page** uses completed order `NK-2026-000017` from the isolated database, so the codes
shown are real delivered codes from that fixture, not placeholders.

## Known limits

- The shop owner's admin mascot override still wins over `MascotArt` (hero and the three step cards) —
  as designed; the override is empty locally, so the approved rasters are what the frames show.
- `sleep` appears in the FAQ empty state, which only exists while no FAQ entries are configured (true in
  `nk_e2e`). With FAQs configured the pose is not placed anywhere else yet.
- Category art is chosen by a keyword map (`src/lib/categoryArt.ts`) over the category slug and, for cart
  lines without one, the product name. A new category whose slug matches none of the four keywords falls
  back to no illustration (cards) or the base mascot (cart/checkout thumbnails).
