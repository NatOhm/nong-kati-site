# Integrated review set — 2026-11-26

Captured from the **locally running site**, not from the standalone artwork sheets in
`docs/review/sprint-01/`. That folder proves the twenty approved files exist and were approved; this one
shows what the shop actually renders with the approved artwork wired in.

- **Branch / worktree:** `redesign/nong-kati-2.0` in the primary checkout
  (`webapp/nong-kati/nong-kati`). Committed as the two commits that carry `src/app/page.tsx` and
  `src/app/checkout/page.tsx`; nothing pushed, nothing deployed.
- **Local run:** production build against the isolated database.
  ```bash
  DATABASE_URL="mysql://root@127.0.0.1:3306/nk_e2e" npm run build
  DATABASE_URL="mysql://root@127.0.0.1:3306/nk_e2e" npx next start -H 127.0.0.1 -p 4200
  ```
  `/api/v1/health` answered `healthy` with `database: ok` before every capture run.
- **Viewports:** 1280 × 900 (desktop) and 390 × 844 (mobile), device scale 1, light scheme,
  `reducedMotion: reduce` so an entrance animation cannot inflate a measured box.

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

`report.json` holds the numbers behind every claim below: per-surface HTTP status, horizontal overflow,
decoded/broken image counts, rendered brand-asset boxes, console errors, uncaught errors, failed
requests, and responses ≥ 400.

## Artwork: what actually renders

The approved artwork is integrated on the homepage only — the hero and the three step slots — and that
is the whole implemented surface. Rendered boxes, measured in the captures:

| Asset | Desktop | Mobile | File served |
|---|---|---|---|
| `mascot-hero` (rev 2) | 208 × 208 | 96 × 96 | `/brand/hero-208…` / `/brand/hero-96…` |
| `mascot-shopping` (rev 2) | 52 × 52 | 24 × 24 (step strip) | 56 w derivative (`/brand/shopping-56…avif`) |
| `mascot-payment` (rev 7) | 52 × 52 | 24 × 24 (step strip) | 56 w derivative (`/brand/payment-56…avif`) |
| `mascot-celebrate` (rev 5) | 52 × 52 | 24 × 24 (step strip) | 56 w derivative (`/brand/celebrate-56…avif`) |

All **24 shipped derivatives** — 4 assets × 3 widths × AVIF + WebP — were requested over HTTP in the same
session and answered `200` with the exact byte count the registry declares (`report.json` → `assets`).

**Only four of the twenty approved assets have an implemented slot.** `mascot-sleep`, the four category
illustrations and the ten decorative compositions are approved but not scheduled: `assets/manifest.md`
records them as "not scheduled (category work is a later, separately authorised phase)", and its
category-decoration section is explicitly "planned architecture — not implemented, not authorised".
Nothing in this capture set pretends otherwise; the listing, detail, cart, checkout and confirmation
surfaces carry no approved raster today.

### Fixed in this pass

1. **A phone showed no approved artwork below the hero.** The compact step strip (below `sm`) drew the
   old `HamsterFace`/`HamsterWorried`/`HamsterCelebrating` SVGs while the three cards above `sm` used the
   approved rasters. The strip now renders `MascotArt` at its measured 24 px slot (`sizes="24px"`), so
   shopping/payment/celebrate appear at both widths.
2. **Every guest checkout logged a 401.** `/checkout` asked `/api/v1/wallet` for a balance on every
   visit; the session cookie is `httpOnly`, so a guest cannot be recognised client-side and the request
   always answered 401 — a failed-resource error in the console on the payment screen. It now asks
   `/api/v1/auth/me` first (200 + `{ customer: null }` for a guest) and only fetches the balance when
   someone is signed in.

## Integrity gate

The capture script fails the set if any of these is true, and the committed run is clean:

| Check | Result |
|---|---|
| HTTP status of every surface | 200 (12/12) |
| Horizontal overflow, either width | 0 px on every surface |
| `<img>` that decoded to nothing | 0 |
| Console errors | 0 |
| Uncaught page errors | 0 |
| Failed requests (excluding Next.js prefetch aborts) | 0 |
| Responses ≥ 400 | 0 |
| Brand derivatives resolving to their declared bytes | 24 / 24 |

## Regenerating

```bash
# 1. build + serve (the two commands above), then wait for /api/v1/health → "healthy"
# 2. capture
DATABASE_URL="mysql://root@127.0.0.1:3306/nk_e2e" node docs/review/sprint-01-integrated/capture.mjs
```

The script rewrites `report.json` and exits non-zero in spirit (`report.ok === false`) with a
`problems` list if anything is red. It is self-contained: the derivative list is parsed out of
`src/lib/brandAssets.ts`, so a renamed or added derivative is picked up without editing the script.

**Local data.** The cart is seeded through `localStorage` (`nk_cart:v2` plus the matching
`nk_cart_session` key, otherwise the provider rejects it as a foreign session) with two real variants
from `nk_e2e`. The cart keys are `review-1`/`review-2`; the two variants are `cmwx1dnnq…` and
`cmwx1dnr9…` (HBO Max 7 วัน 4K, ฿25 / ฿89). Checkout is a real order creation, so each run:
expires the previous orders created under `review-capture@nong-kati.test` and tops those two variants'
stock back up. Only rows with that review email are touched. Each run therefore leaves one new
`pending_payment` order behind — expected, and the next run expires it.

**Confirmation page** uses the completed order `NK-2026-000017` from the isolated database, so the codes
shown are real delivered codes from that fixture, not placeholders.
