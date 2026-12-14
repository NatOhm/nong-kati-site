# Storefront catalogue — data corrections (Package C)

Status: identified 2026-12-14 against Build 766. **Not yet applied to
production** (Package C may not touch the production database). The steps below
are the supported admin corrections; no application rule needs to change.

## Finding 1 — a test product is customer-facing

Measured on production over plain HTTP reads on 2026-12-14:

| Surface | Result |
| --- | --- |
| `/search` (all products) | `kati test` is listed, ฿1.00 |
| `/product/kati-test-booc` | HTTP 200, `<title>kati test — ซื้อบัตรออนไลน์</title>`, description `kati test only` |
| Homepage featured band | `kati test` is one of the featured cards |
| Announcement strip | `kati test only — กดซื้อเลย!` links to that product |
| `heroPrices` anchor | ฿1.00, because it is the cheapest featured variant |

The application is behaving exactly as configured: the record has
`Product.isActive = true` and `Product.isFeatured = true`, so every public
reader (homepage, `/search`, `/recommended`, sitemap, product page) publishes
it. This is **production data**, not an application defect, so the correction
is administrative:

1. Admin → สินค้า → `kati test` → clear **เผยแพร่ / isActive** (and
   **แนะนำ / isFeatured**). The record, its variants and its audit history stay
   in the database; the product page answers 404, which is the supported
   behaviour for an unpublished product, and it leaves the sitemap because
   `getAllProductSlugs` filters on `isActive`.
2. Admin → ตั้งค่า → ประกาศ (announcement) → turn the strip off or replace the
   copy. The stored announcement still points at that slug, so leaving it on
   would send customers to a 404.
3. Optional, same screen: the featured band and the hero price anchor use the
   remaining featured products. After the change the anchor is the cheapest
   featured variant of a real product.

No product name, slug or ID is hardcoded anywhere in the application, and this
package adds no such special case.

## Finding 2 — "เฉพาะที่มีของ" looked broken

`/search?available=1` returned exactly one product: `kati test`, which is the
only variant in the whole shop with both a nominal stock above zero and an
available `GiftCode`. The filter is therefore correct — it agrees with
`sellableStock(nominal, available codes)`, which is the number checkout
enforces — but with the test product as the only sellable item, the filtered
view read as a malfunction.

Correcting Finding 1 removes the confusing result. The real count of sellable
products is then visible as-is, and the sellable check in the production
monitor already reports it ("sellable — N unit(s) across X/Y published")
without any manual step.

One genuine application defect was found next to it and is fixed in this
package: the category page's availability toggle carried the current page
number across the filter (`/category/x?page=3&available=1`), so filtering from
a later page of a full listing landed on an empty page of a shorter listing,
which then said "ยังไม่มีสินค้าในหมวดหมู่นี้". The toggle now restarts at page 1.

## Rules that did not change

- `sellableStock` stays the single min() implementation for storefront stock.
- Availability ordering still leads every catalogue sort.
- Checkout eligibility, pricing tiers, promotions and wallet rules are
  untouched by this package.
