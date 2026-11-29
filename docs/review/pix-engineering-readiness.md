# PIX engineering readiness — consolidated implementation plan

**Status:** PIX-I01, PIX-I02 and PIX-I03 authorized and implemented on
2026-11-29 (see §11, §12 and §13). PIX-I04–I05 remain unimplemented; no
migration, production access, push or deployment was performed. Awaiting owner
review before PIX-I04.

| Item | Value |
| --- | --- |
| Branch | `redesign/nong-kati-2.0` |
| Checkpoint reviewed | `b79e602` (I01), `757817b` (I02, I03) |
| Working tree | only the pre-existing `docs/review/sprint-01-integrated/capture.mjs` modification, plus this document and the committed PIX-I01 change set |
| Frozen surface | the accepted redesign (`4c0369f` appearance) — untouched by this plan |
| Review inputs | Codex engineering handoff; PIX-01B isolated aggregate/schema evidence; PIX-02–04 concept package; PIX-R01 workflow package |

The research packages are review inputs, not files in this repository: no PIX
document exists under `docs/`. Every existing-component claim below is therefore
verified against the code at `b79e602`, with file references, so the plan can be
checked rather than trusted.

---

## 1. Baseline facts the plan builds on

### 1.1 The stock equation, as it exists today

| Term | Where it lives | Meaning |
| --- | --- | --- |
| **Nominal stock** | `ProductVariant.stock` (`prisma/schema.prisma:74`) | A hand-editable integer. Written from three places: the product editor (`PUT /api/v1/admin/products/[id]`), the inline table cell (`PATCH /api/v1/admin/variants/[id]`), and the inventory restock (`POST /api/v1/admin/inventory`). |
| **Ready inventory** | `COUNT(GiftCode WHERE status='available' AND variantId=…)` | The real deliverable rows, encrypted (`codeEncrypted` + `nonce` + `keyVersion`). |
| **Base sellable quantity** | `sellableStock(stock, codes)` = `max(0, min(stock, codes))` — `src/lib/stock.ts` | The single number the storefront, the product page, the pricing resolver and `/api/v1/internal/sellable-health` already agree on (`src/lib/data.ts:353`, `:601`; `src/lib/sellableHealth.ts`). |
| **Hold-adjusted availability** | **does not exist** | See §1.2. |

Admin surfaces show the two inputs but never the derived number: the products
list returns `stock` only (`products/route.ts`, GET), the inventory list returns
`stock` and `codesAvailable` per variant, and the dashboard sums raw `stock`
(`src/lib/data.ts:968`). So a product can show "มีสินค้า" on one screen and zero
sellable units on another — exactly the confusion PIX-01A described.

### 1.2 There are no holds today — and that is the load-bearing fact for PIX-I01

* `GiftCode.reservedAt` exists in the schema but **no code writes it**: a
  repository-wide search for `reservedAt` returns zero hits outside
  `prisma/schema.prisma`.
* `POST /api/v1/orders` writes **no** stock and **no** `GiftCode`, but it is not
  purely a reader: `createOrderInner` (`src/api/orders.ts:468–508`) subtracts a
  derived hold inside its Serializable transaction and refuses the order that
  would oversell. The hold is Σ`OrderItem.quantity` for `pending_payment`
  orders created strictly after `now − order_payment_timeout_minutes`. It is
  still not a reservation — no row is written, and `GiftCode.reservedAt` stays
  null. **This corrects the first draft of this document**, which described the
  submit path as validation-only.
* `previewOrder` (cart/order preview) is deliberately optimistic and does not
  subtract the hold; the catalogue and `/api/v1/internal/sellable-health`
  advertise gross base sellable. That asymmetry is existing behaviour, not a
  defect, and PIX-I01 changed none of it.
* Codes are claimed **inside fulfilment**, at payment confirmation, by a guarded
  `updateMany` on `status: 'available'` (`src/lib/fulfilment.ts:179`, `:192`).
  If the pool is short the paid order is parked in `pending_manual_fulfilment`
  (`fulfilment.ts:268–276`) — the oversell path already exists and is deliberate.
* Unpaid orders are killed by `src/lib/orderExpiry.ts` after the configured
  `order_payment_timeout_minutes` window (clamped 1 min … 24 h, default 30).

**Consequence:** "hold-adjusted availability" cannot be read from a column. It
must be *computed* (strict `>`, matching checkout):

```
pendingUnpaidDemand(variant) = Σ OrderItem.quantity
                               where order.status = 'pending_payment'
                                 and order.createdAt > now - paymentWindow
estimatedAvailable(variant)  = max(0, baseSellable - pendingUnpaidDemand)
```

That is a pure read-model: **no migration, no new writer, no change to
reservation semantics.** PIX-I01 does not change what customers can buy — the
catalogue keeps advertising base sellable and checkout keeps its existing
submit-time deduction. The computed quantity is labelled **pending unpaid
demand** and the deduction an **estimate**, not reserved or guaranteed stock
(`src/lib/availability.ts`). D2 confirmed this boundary.

### 1.3 Permissions and their current boundaries

`src/types/auth.ts` defines `products:read|write|publish|delete` and
`inventory:read|upload|void|export|reveal`, plus a route→permission map used by
`tests/admin-authz-matrix.test.ts`.

Verified gaps that the PIX batches will touch:

* `DELETE /api/v1/admin/products/[id]` requires **`products:write`**, while
  `products:delete` exists and is granted to `super_admin` only — and is used by
  nothing. Any new "quick" destructive action must not quietly inherit the wider
  permission (see D1).
* The paste route requires `products:write`, not `inventory:upload`
  (`src/types/auth.ts:171`), while manual restock requires `inventory:upload`.
  Two different permissions for the same act of adding stock.
* Masked inventory listing is gated on `inventory:read`; plaintext reveal is
  `inventory:reveal` (super-admin only). `maskCode` (`src/lib/crypto/giftCode.ts:176`)
  is the boundary implementation.

### 1.4 Reusable UI and client primitives (no new design language needed)

| Need | Existing component |
| --- | --- |
| Modal surface | `src/components/feedback/Modal.tsx`, `Dialog.tsx` |
| Side/bottom sheet | `src/components/feedback/Drawer.tsx` (focus trap, Escape, body scroll lock, `side="bottom"`) |
| Destructive confirm with server-reason rendering | `src/components/feedback/DeleteConfirmDialog.tsx` + `useDeleteFlow` |
| Feedback banners / toasts | `src/components/admin/OperationalSurface.tsx` (`StatusBanner`), `feedback/Toast.tsx`, `SuccessToast.tsx` |
| List chrome | `src/components/admin/ListToolbar.tsx`, `DataTable.tsx` |
| Inputs | `src/components/ui/{Input,Select,Toggle,Checkbox,RadioGroup,Button,IconButton,Badge}` |
| Admin HTTP + CSRF | `adminFetch` / `adminJson` (`src/lib/adminSession.ts:87,103`), `x-csrf-token` (`src/lib/adminCsrf.ts:31`) |
| Role-aware gating | `useAdminIdentity()` + `ROLE_PERMISSIONS` (pattern already used in `management/inventory/page.tsx:165`) |

Note: the product editor is **not** built on `Drawer` — it is a page-local
`fixed inset-0 z-[80]` panel (`management/products/page.tsx:993`). PIX-I04 should
migrate the quick surfaces onto the primitives so the existing
`tests/admin-drawer-a11y.test.tsx` and `tests/fixed-positioning-guard.test.ts`
contracts cover them.

### 1.5 Persistence and migration state

Provider `mysql` (`prisma/migrations/migration_lock.toml`), two migrations
(`20261115000000_baseline`, `20261117093000_giftcode_available_requires_variant`),
applied with `prisma migrate deploy`. **PIX-I01 … PIX-I04 require no migration.**
PIX-I05 does, and is not implemented here.

---

## 2. PIX-I01 — Stock availability clarity

### 2.1 Existing reusable components and APIs

* `sellableStock` (`src/lib/stock.ts`) — the definition of base sellable; reuse,
  never re-derive.
* `GET /api/v1/admin/inventory` — already returns `variants[].stock` and
  `variants[].codesAvailable`, so only the derived fields are missing.
* `GET /api/v1/admin/products` — already returns every variant; add derived
  fields in the same response.
* `GET /api/v1/internal/sellable-health` + `summarizeSellable` — the gross
  definition is pinned there and must stay gross.
* `StockBadge` (`src/components/product/StockBadge.tsx`) — customer-facing; not
  changed by this batch.
* `held` has no source today; the projection is new but read-only.

### 2.2 Required API changes

| Endpoint | Change | Notes |
| --- | --- | --- |
| `GET /api/v1/admin/inventory` | Additive: per variant `held`, `sellable`, `nominalStock` (alias of `stock`), `readyInventory` (alias of `codesAvailable`), `updatedAt`; per product `held` and `sellable` totals | Two extra queries total, not per row: one `orderItem.groupBy` for holds, one existing `_count` |
| `GET /api/v1/admin/products` | Additive: per variant `codesAvailable`, `held`, `sellable` | One grouped `giftCode` count + one grouped `orderItem` sum for the whole page |
| No new public endpoint | — | Customer-facing numbers must not change in I01 |

New pure module `src/lib/availability.ts`:

```ts
export interface AvailabilityInput {
  stock: number;          // nominal
  codesAvailable: number; // ready inventory
  held: number;           // Σ unpaid-order quantity, window-bounded
}
export interface Availability {
  nominalStock: number; readyInventory: number;
  baseSellable: number;   // sellableStock(stock, codes)
  held: number;
  sellableNow: number;    // max(0, baseSellable - held)
}
```

The hold projection itself lives in one place, `src/lib/holds.ts`:
`heldByVariant(variantIds, windowMinutes)`, using `orderItem.groupBy({ by: ['variantId'], where: { order: { status: 'pending_payment', createdAt: { gte: cutoff } } } })`
with the cutoff derived from `PAYMENT_TIMEOUT_SETTING_KEY` in
`src/lib/orderExpiry.ts` — one window definition, shared with the sweep, so the
screen and the expirer can never disagree.

### 2.3 Migration requirements

None. No column is added, no backfill, no data write.

### 2.4 Security and concurrency risks

| Risk | Assessment |
| --- | --- |
| Cross-tenant leakage | None — both endpoints already require `products:read` / `inventory:read`; the projection reads only `quantity`, never customer identity. |
| Permission boundary | The hold count reveals demand volume to `inventory:read` staff. Acceptable (same class as `stock`); no per-customer data exposed. |
| Stale reads | The projection is read-only and bounded by `createdAt`; a hold that expires mid-render is at most one window old. |
| Expiry race | A hold counted at `t` may be expired at `t+1s`. Tolerable because the number is advisory; it is *not* used to block checkout. |
| N+1 / performance | Must be a page-level groupBy; a per-variant query would add 39 round trips on the inventory page against a remote MySQL (`~200 ms` each, per the `data.ts:584` note). |
| Silent contract change | The gross definition is pinned by `tests/prod-health-monitor.test.ts` and `tests/sellable-stock.test.ts`; refactoring `sellableStock` call sites is how the monitor gets muted. Do not touch them. |

### 2.5 Regression coverage

Existing: `tests/sellable-stock.test.ts`, `tests/catalog-stock-ordering.test.ts`,
`tests/prod-health-monitor.test.ts`, `tests/inventory-variants-shelf.test.ts`,
`tests/low-stock`-related dashboard assertions, `e2e/management.spec.ts`.

New:

1. `tests/availability.test.ts` — pure arithmetic: `min` clamp, negative/overflow
   guards, held > base → 0, held with no codes → 0, window boundary.
2. `tests/holds.test.ts` — projection: only `pending_payment`, only inside the
   window, groups by variant, ignores cancelled/expired/paid orders, ignores
   detached (`variantId: null`) lines.
3. `tests/db/hold-availability.test.ts` — real MariaDB (**the synthetic
   positive unpaid-order hold the assignment requires**), see §7.

### 2.6 Implementation dependencies

None. This batch can land first and is independently shippable.

### 2.7 Acceptance criteria

* Inventory page shows, per package: **nominal / ready / base sellable / held /
  sellable now**, with one Thai explanation line; the numbers agree with
  `sellableStock` for every row (no second implementation).
* With a synthetic `pending_payment` order for 2 units of a package holding 10
  stock / 10 codes: nominal 10, ready 10, base 10, held 2, sellable now 8.
* After the expiry sweep runs on that order: held 0, sellable now 10, and one
  `StockMove`/order-status trail exists — with **no** stock value changed by I01
  itself (I01 performs zero writes; assert the variant's `stock` and `updatedAt`
  are unchanged by page loads).
* The storefront still advertises base sellable; `/api/v1/internal/sellable-health`
  output is byte-identical in shape.
* Existing stock numbers are never rewritten (§8, D3).

---

## 3. PIX-I02 — Quick product management

### 3.1 Existing reusable components and APIs

* `POST /api/v1/admin/products` already accepts a **variants array** with
  `label, price, stock, cost, memberPrice, dealerPrice, isActive`, plus
  `name, categoryId, sku, description, shortDescription, imageUrl, isFeatured,
  tagIds`. Quick Add is a UI over this, not a new write path.
* `PUT /api/v1/admin/products/[id]` already reconciles variants **by id**
  (keeps ids, creates new rows, purges dropped ones via `purgeVariantsInTx`) and
  writes `StockMove` deltas — the "targeted variant updates preserving variant
  IDs" requirement mostly exists.
* `PATCH /api/v1/admin/variants/[id]` — in-place price/cost/tier/stock edit with
  `StockMove`; the right primitive for Quick Edit's single-package save.
* `POST /api/v1/admin/upload` — image upload returning a served path.
* `POST /api/v1/admin/products/publish` — bulk visibility flip (unchanged).
* `purgeProduct` / `purgeVariantsInTx` (`src/lib/catalogPurge.ts`) — the guard
  set a duplicate/copy must never bypass.
* Editor UI: `ProductEditor` (`management/products/page.tsx:823`) for field
  layout; `Modal`/`Drawer` for the new quick surfaces.

### 3.2 Required API changes

| Endpoint | Change | Reason |
| --- | --- | --- |
| `POST /api/v1/admin/products` | Harden: pre-check SKU uniqueness → `409 SKU_TAKEN` instead of a Prisma `P2002` 500 (there is no `P2002` handling anywhere in the product routes); cap `variants` (≤ 50) and text field lengths; accept `isActive` explicitly so a quick add can be created as a draft | Quick Add writes through this |
| `PATCH /api/v1/admin/products/[id]` | **New**: partial product update; `variants` entries are `{id, …fields}` updates/creates **only** — a missing row is *not* deleted (unlike PUT) | Quick Edit must never silently purge a package |
| `POST /api/v1/admin/products/[id]/duplicate` | **New**: transactional copy | "Safe duplication with zero inventory" |
| `DELETE /api/v1/admin/products/[id]` | Permission decision (D1) — require `products:delete` or document why not | Quick row actions must not widen rights |
| `GET /api/v1/admin/products` | Additive derived fields (§2.2) | Quick screens need them |

`duplicate` contract:

* copies product fields, `tagIds`, `isActive: false` (draft), variants with
  `stock: 0`, `isActive` preserved per source variant, `sortOrder` preserved;
* copies **no** `GiftCode`, no `CodeUploadBatch`, no `StockMove`, no
  `InventorySnapshot`, no `OrderItem` linkage — zero inventory, zero history;
* new `slug` = `<source-slug>-copy` (+ numeric suffix on collision), `sku: null`;
* writes one `AuditLog` row (`action: 'product.duplicate'`, source id in
  metadata, count of variants copied, no code text);
* failure modes: `404 NOT_FOUND`, `409 SLUG_CONFLICT` after retry budget.

Publication/draft behaviour made explicit: `Product.isActive` stays the only
publication flag. A quick-added product is a **draft** (`isActive: false`) unless
the operator ticks "เผยแพร่ทันที"; a duplicate is always a draft. No new column,
so no migration and no split brain between two flags.

### 3.3 Migration requirements

None. `slug`/`sku` uniqueness and `updatedAt` already exist.

### 3.4 Security and concurrency risks

| Risk | Detail / mitigation |
| --- | --- |
| Duplicate copying inventory | If duplication copied `GiftCode` rows it would double-sell the same credentials. Contract §3.2 forbids it; acceptance asserts 0 codes and 0 batches. |
| Duplicate copying images | `imageUrl` is a shared served path; deleting the source product's image must not break the copy. Two options: share the path (documented) or re-upload. Recommend **share + document**, no copy of bytes, and never run a prune that considers shared references orphaned. |
| SKU collision → 500 | Current POST lets a unique violation escape. Pre-check + catch `P2002` → `409`. |
| Quick Edit vs full editor | PUT's "dropped rows are removed" semantics are destructive; a quick form that posts a partial array through PUT would delete packages. Hence the new PATCH. Reuse of PUT by the quick surface is a defect, not a shortcut. |
| Stale variant writes | Quick Edit can overwrite a concurrent price/stock change. Send `expectedUpdatedAt` per variant; server compares inside the transaction → `409 STALE_VARIANT`. `ProductVariant.updatedAt` exists (§1.5). |
| `VARIANT_NOT_FOUND` class | Already enforced in PUT (a row id from another product is rejected, `:392`). PATCH must repeat that check, not assume it. |
| Destructive quick action | Deleting from a row menu with `products:write` means a catalogue editor can hard-delete products (history is detached, not destroyed). Resolve D1 before shipping the row menu. |
| Audit gap | Product create/update currently write no `AuditLog` (only publish/purge/restock do). Quick actions raise the write rate; add `product.create`, `product.update`, `product.duplicate` audit rows. |

### 3.5 Regression coverage

Existing: `tests/catalog-purge.test.ts`, `tests/admin-authz-matrix.test.ts`,
`tests/client-feedback-fixes.test.ts`, `tests/admin-list-surface.test.tsx`,
`tests/inventory-variants-shelf.test.ts`, `e2e/management.spec.ts`.

New: `tests/product-duplicate.test.ts` (copy shape, zero inventory, no code/batch
rows, slug/sku handling, audit row), `tests/product-quick-edit.test.ts` (PATCH
never deletes, stale `updatedAt` → 409, foreign variant id → 409), plus the
authz matrix entries for the two new routes.

### 3.6 Implementation dependencies

* PIX-I01's derived fields (for the availability line inside the quick screens) —
  or ship I02 with `sellableStock` computed client-side from `stock` +
  `codesAvailable` and upgrade in I01. Recommended: I01 first.
* **RP-02 (media isolation) must be code, not policy, before any upload is
  exercised through the quick form.** §9.
* D1 (delete permission) before row-level destructive actions ship.

### 3.7 Acceptance criteria

* Quick Add creates a product with three package rows in one modal; response
  carries all three variant ids; the product appears in the list with correct
  totals; when "เผยแพร่ทันที" is off it exists as a draft and is invisible to the
  storefront (`GET /api/v1/products` and the product page 404 until published).
* Quick Edit edits one package's price and leaves every other variant's `id`,
  `stock` and `updatedAt` untouched — verified by comparing ids before/after.
* Duplicating a product with 10 codes and 10 stock yields a draft with 10 stock
  copied as **0**, 0 codes, 0 batches, and the source product unchanged
  (row-for-row equality on stock/codes/isActive).
* A duplicate SKU is rejected with `409 SKU_TAKEN` and Thai copy, not a 500.
* Two concurrent Quick Edits with the same `expectedUpdatedAt`: exactly one 200,
  one 409, and one `StockMove`/price change — no lost update.

---

## 4. PIX-I03 — Quick inventory management

### 4.1 Existing reusable components and APIs

* `src/lib/bulkRecords.ts` — `parseBulkRecords`, `routeBulkRecords`,
  `countBulkRecords`, `bulkErrorMessage`. Shared by the dialog's live preview and
  the route, deliberately, so client and server cannot drift.
* `POST /api/v1/admin/stock/bulk` — preview (`apply:false`, returns plaintext
  `plans[].codes`) and apply (`encryptCode` + `hashCode` + `CodeUploadBatch` +
  `StockMove` + `writeAuditLog`, one transaction per variant). Already supports
  `variantId` pinning, which is the "explicit package selection" primitive.
* `BulkStockDialog` (`management/products/BulkStockDialog.tsx`) — format radios,
  separator chips, drag-drop, live distribution chips, preview cap 50.
* `VariantCodesDialog` — per-variant stored-account browsing (masked).
* `POST /api/v1/admin/inventory` — atomic delta restock with `StockMove`.
* `maskCode`, `encryptCode`, `hashCode`, `keyVersion` — the serialization and
  masking primitives; **reuse, do not extend the crypto surface**.
* `POST /api/v1/admin/stock/bulk-void` — batch undo by `batchId` (preserve).

### 4.2 Required API changes

| Endpoint | Change |
| --- | --- |
| `POST /api/v1/admin/stock/bulk` | Additive only: `previewMasked?: boolean` → `plans[]` carries `preview: string[]` (masked) and `count`, no plaintext; `raw` length cap (1 MiB) and record cap (5 000); per-record caps (≤ 100 lines, ≤ 4 000 chars); `expectedStock?: number` for stale-write protection; `createMany({ skipDuplicates: true })` so a racing duplicate cannot 500. Old request/response shapes unchanged. |
| `POST /api/v1/admin/stock/record` | **New** single-record add: `{ variantId, record, structured?: {fields…}, idempotencyKey? }`. Delegates to a shared lib function extracted from the bulk route, so there is one writer. Returns `{ stockAfter, masked }` — never the plaintext. |
| `POST /api/v1/admin/inventory` | Fix the clamp race (§4.4) without changing the contract |
| `GET /api/v1/admin/inventory` | Additive: `variants[].updatedAt`, `held`, `sellable` (§2.2) |

Structured entry by delivery method is **client-side composition only**: the
operator's optional fields (delivery type, extra repeatable fields) are joined
into the same text record the raw path produces, then encrypted by the existing
serializer. No schema, no enum, no column — a structured record and a pasted one
are indistinguishable to the DB, which is what keeps PIX-I05 (templates) from
being a prerequisite.

Validation is server-side and shared with the preview endpoint (one function,
`validateRecord(record, deliveryMethod?)`):

* non-empty, ≤ caps, no NUL/control characters except `\n`/`\t`;
* destination syntax by delivery method: email (`x@y.tld`), URL (`https://`),
  username/handle (no whitespace), free text (length only);
* rejects a record that is only whitespace or a single separator;
* returns a per-record reason code so the dialog can mark exactly the bad row
  (never a whole-paste rejection for one bad line).

### 4.3 Migration requirements

None. `GiftCode`, `CodeUploadBatch`, `StockMove` and `AuditLog` already carry
everything needed; idempotency rides on the existing `codeHash` unique index plus
`skipDuplicates`.

### 4.4 Security and concurrency risks

| Risk | Detail / mitigation |
| --- | --- |
| Plaintext echo | The preview endpoint returns plaintext codes today. Masked preview becomes the default for the new surfaces; plaintext stays only for the legacy dialog path (operator already has it in the textarea). Never log a record; the bulk route already logs counts only. |
| Decryption boundary | After a successful add the UI must not display the record. No reveal without `inventory:reveal`. |
| Permission mismatch | Paste requires `products:write`; manual restock requires `inventory:upload`. Pick one (recommend `inventory:upload` for the new single-record route, `products:write` kept on bulk for compatibility) and record it in the authz matrix. |
| Duplicate paste under race | Pre-check then `createMany` is TOCTOU; a concurrent identical paste throws on `codeHash`. `skipDuplicates` + count reconciliation makes re-paste a no-op (existing intent, `stock/bulk/route.ts:99`). |
| `stockAfter` lie | The bulk route computes `stockAfter = variant.stock + rows.length` from a pre-read value, then increments. A concurrent restock or sale makes the recorded `stockAfter` wrong — the same class of defect fixed in fulfilment (`tests/fulfilment-stock-clamp.test.ts`). Fix: `update({ data: { stock: { increment: n } }, select: { stock: true } })` *after* the inserts, and record the returned value. |
| Negative-stock clamp race | `POST /api/v1/admin/inventory` decrements, then unconditionally writes `0` if negative — a concurrent restock between the two statements is erased. Use a conditional floor (`updateMany … where stock < 0`) exactly as fulfilment now does. |
| Unbounded input | No size/record cap on `raw` today: one request can hash and encrypt an arbitrarily large paste inside a transaction. Add the caps above. |
| Audit | Every write path must keep its `inventory.restock` audit row; the single-record route adds one with `accountsAdded: 1`, never the record. |
| CSRF / auth | All new calls go through `adminFetch`/`adminJson` (`x-csrf-token`); no new auth mechanism. |

### 4.5 Regression coverage

Existing: `tests/bulk-stock-records.test.ts`, `tests/inventory-bulk-void.test.ts`,
`tests/giftcode-available-invariant.test.ts`, `tests/admin-stored-accounts.test.ts`,
`tests/inventory-orphans.test.ts`, `tests/admin-restock-howto.test.ts`,
`tests/admin-concurrency.test.ts`, `tests/db/slip-attempt-race.test.ts` (pattern).

New: `tests/record-validation.test.ts` (destination rules, caps, per-record
reason codes), `tests/stock-bulk-compat.test.ts` (legacy request/response shape
unchanged; masked preview never includes plaintext), `tests/db/stock-write-race.test.ts`
(two concurrent pastes → both accounted, `stockAfter` monotone and truthful; a
concurrent restock is not erased by the negative clamp).

### 4.6 Implementation dependencies

* PIX-I01's `held`/`sellable` fields for the row context (optional).
* The captured-record format must not change, or PIX-I05's "historical delivery
  compatibility" claim weakens. Freeze the serialization here.
* Existing bulk workflows (`stock/bulk`, `stock/bulk-void`, `ImportDialog`,
  `BulkPricingDialog`) stay reachable and unchanged — the new panel is additive.

### 4.7 Field-specific constraint from the assignment

"Masked delivery preview" must be produced server-side. A client-only mask would
be cosmetic: the server already knows the record, so masking must happen where
the plaintext lives (the route), and the response must carry only the masked
form plus counts.

### 4.8 Acceptance criteria

* From an inventory row: pick product → pick package → paste one record → see a
  masked preview → save. The success message shows the new sellable count; the
  textarea is cleared; the record is never echoed back.
* Structured entry by delivery method produces a record that is byte-identical
  to pasting the same text, and it decrypts to the same expected string.
* A record with a malformed destination is rejected for **that record only**
  (others still land), with a per-row reason; nothing is partially written for a
  rejected record.
* Stale write: a save carrying `expectedStock` that no longer matches returns
  `409 STALE_STOCK` and performs no write.
* Re-pasting the same paste is a no-op (0 added, `duplicates` reported), never a
  500.
* Bulk paste of 500 records still works with the pre-I03 dialog (same shape,
  same outcome); `stockAfter` in the history equals the variant's actual stock
  after concurrent activity.
* One `GiftCode` row, one `StockMove`, one audit row per accepted record.

---

## 5. PIX-I04 — Client workflow efficiency

### 5.1 Existing reusable components and APIs

* `Modal`, `Drawer` (`side="bottom"`), `DeleteConfirmDialog`/`useDeleteFlow`,
  `StatusBanner`, `Toast`/`SuccessToast`, `useFocusTrap`.
* Row menus already exist on the products table: publish toggle, stock paste,
  stored codes, edit, delete (`management/products/page.tsx:653–721`). The
  inventory table has inline draft editing plus the same dialogs.
* `adminJson` error messages are upper-snake codes; `bulkErrorMessage` shows the
  established Thai-first mapping pattern — new surfaces must follow it (the
  charter forbids raw codes on screen).

### 5.2 Required API changes

**None.** I04 is client behaviour over I01–I03 endpoints, except:

| Behaviour | Mechanism |
| --- | --- |
| Save & Add Another | Reuse the same POST; no server change. Must clear `sku` (unique) and rely on the existing auto-suffixed slug. |
| Retain non-sensitive values | Client state: category, tags, package labels, price/cost shells, image — cleared: paste textarea, any credential field, SKU. |
| Clear credentials after success | Only after a confirmed 2xx with a count; on error the text stays so nothing is retyped. |
| Direct row actions | Existing endpoints; ensure `products:delete` decision (D1) is applied before exposing delete in a row menu. |
| Responsive modal/drawer | `Modal` on ≥ md, `Drawer side="bottom"` below; existing primitives already handle focus/scroll. |

### 5.3 Migration requirements

None.

### 5.4 Security and concurrency risks

| Risk | Detail / mitigation |
| --- | --- |
| Retained credentials | "Retain reusable information" must exclude every secret-ish field. A retained password/2FA field across "Add Another" is a confidentiality defect, not a convenience. |
| Double submit | Save & Add Another invites a double click; disable while in flight and rely on the server's unique constraints (SKU, `codeHash`) as the backstop. |
| Focus / a11y | Migrating the editor onto `Drawer` must keep the pinned contracts (focus enters, Tab cycles, Escape closes, focus returns, body locked). |
| Responsive layout | Fixed-position panels on iOS safaris are covered by `tests/fixed-positioning-guard.test.ts`; the bottom drawer must not be hidden by the keyboard. |
| Unsaved-changes loss | Closing the quick surface with typed data should confirm — losing a half-typed 20-record paste is the failure mode this batch exists to prevent. |

### 5.5 Regression coverage

Existing: `tests/admin-drawer-a11y.test.tsx`, `tests/admin-list-surface.test.tsx`,
`tests/fixed-positioning-guard.test.ts`, `tests/admin-operational-surface.test.tsx`,
`e2e/responsive-a11y.spec.ts`, `e2e/touch-targets.spec.ts`, `e2e/management.spec.ts`.

New: `tests/quick-add-flow.test.tsx` (state reset matrix: which fields survive,
which are cleared; submit disabled in flight), `tests/quick-inventory-flow.test.tsx`
(masked preview render, per-row error mapping, textarea retained on failure).

### 5.6 Implementation dependencies

I01 → I02 → I03 must exist first; I04 is a UI pass over their endpoints. RP-01
is not a blocker for implementation but is a blocker for claiming phone
verification (§9).

### 5.7 Acceptance criteria

* "บันทึกแล้วเพิ่มต่อ" saves and returns to a form with category/tags/package
  shells intact, SKU empty, and no credential text.
* Focus lands on the first field of the reopened form; Escape closes with a
  confirmation when data is dirty; focus returns to the row button.
* At 390 px the quick surfaces are bottom drawers, fully visible with the
  keyboard open, with 44 px touch targets; at 1440 px they are centred modals.
* Row actions are permission-gated exactly as the server gate (no button that
  would 403), and every action's failure shows Thai copy, never a raw code.
* The dedicated workspaces (`/management/products`, `/management/inventory`,
  bulk dialogs) remain reachable and unchanged for advanced work.

---

## 6. PIX-I05 — Persistent delivery templates (proposal only)

**Not implemented. Requires separate approval.** The technical proposal must
answer, at minimum:

* **Storage:** `DeliveryTemplate` (name, productId/variantId binding nullable,
  `deliveryMethod`, `isArchived`, `createdById`, timestamps),
  `DeliveryTemplateVersion` (templateId, version int, field schema JSON,
  instructions text, `publishedAt`, immutable once published),
  `DeliveryTemplateField` (versionId, key, label, type, required, order,
  validation regex/limits). Immutable versions are the compatibility mechanism.
* **Versioning:** every edit creates a new version; codes store the rendered
  plaintext at upload (today's behaviour), so no historical delivery depends on
  a template. Deleting a template never touches stored codes.
* **Permissions:** propose `templates:read|write|publish` (new role entries) or
  reuse `products:write` — owner decision; masking rules unchanged.
* **Reusable instructions:** per product/package, shown in the paste panel, never
  encrypted, never containing credentials.
* **Custom field definitions:** drive the I03 structured composer; the output is
  still one text record, so I03's serializer stays the only writer.
* **Historical compatibility:** no retro-rendering; GiftCodes remain
  self-contained ciphertext; a template change cannot alter a delivered code.
* **Rollout:** migration + backfill (none needed for existing codes), feature
  flag, and a stated acceptance that templates never gate delivery.

---

## 7. Hold verification with synthetic positive unpaid-order holds

Required by the assignment, and the only way PIX-I01's numbers can be believed.
New spec `tests/db/hold-availability.test.ts`, run with `npm run test:db`
(real MariaDB, loopback-only guard from `vitest.db.config.ts`), seeded and torn
down per run with a unique suffix (pattern: `tests/admin-concurrency.test.ts`):

1. Create category → product → variant with `stock: 10`; insert 10 `available`
   `GiftCode` rows (encrypted with the test key) via the real client.
2. Assert baseline: `nominal 10`, `ready 10`, `baseSellable 10`, `held 0`,
   `sellableNow 10`.
3. Create an `Order` (`status: 'pending_payment'`, `createdAt: now`) with one
   `OrderItem` for **2** units of that variant. No codes are touched, no stock
   moves — assert both, and assert `GiftCode.reservedAt` is still null (documents
   that holds are derived, not stored).
4. Assert: `held 2`, `sellableNow 8`, `baseSellable 10`, and the storefront
   module (`getCatalogProducts` / `getProductBySlug`) still reports 10 — the
   decision in §1.2 is pinned by this assertion.
5. Move the hold's `createdAt` beyond the payment window, run `runOrderExpiry`,
   assert `status: 'expired'`, `held 0`, `sellableNow 10`, and **no**
   `StockMove` row was created by expiry.
6. Holds beyond `baseSellable` (order for 15 with 10 codes): `sellableNow 0`,
   never negative.
7. Two unpaid orders for 6 + 6 with 10 codes: `held 12`, `sellableNow 0` — and
   fulfilment of one of them still parks `pending_manual_fulfilment` exactly as
   today, proving I01 changed no delivery behaviour.

The same fixture, run manually against `nk_e2e` during acceptance, is the
"positive unpaid-order hold" proof the owner asked for; the automated spec is
what keeps it true.

---

## 8. Cross-batch concerns

### 8.1 Sequencing

```
I01 (read model, no writes)
  └─ I02 (product write hardening + duplicate + quick UI)
       └─ I03 (inventory single-record + caps + race fixes)
            └─ I04 (flow/a11y pass over I01–I03 endpoints)
I05 proposal — separate track, no code
```

Each batch is independently shippable and independently revertible: I01 adds
read fields only; I02 adds routes and hardens existing ones; I03 is additive with
a compat path; I04 touches no server code.

### 8.2 Verification gates (per batch, before handover)

| Gate | Command | Baseline at `b79e602` |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | 0 errors |
| Lint | `npm run lint` | 0 warnings/errors |
| Unit | `npx vitest run` | 1 519 passed / 5 skipped / 0 failed |
| Real DB | `npm run test:db` (loopback MariaDB) | `tests/db/*` green |
| Build | `npx next build` | success |
| E2E | `npx playwright test` | 256 passed / 10 skipped / 0 failed |

Media-upload verification additionally requires a throwaway `NK_MEDIA_DIR`
(§9). No gate may be closed by weakening an assertion.

### 8.3 Risk register (ranked)

| # | Risk | Where | Mitigation |
| --- | --- | --- | --- |
| 1 | A second stock definition appears (client-side `min()`) and drifts | I01/I02 UI | one module (`availability.ts`), one test asserting equality with `sellableStock` |
| 2 | Quick Edit reuses PUT and deletes packages | I02 | new PATCH; test pins "missing rows are not deletions" |
| 3 | Duplicate copies codes or history | I02 | transactional contract + assertion of 0 codes/batches |
| 4 | `stockAfter` wrong under concurrency | I03 | post-increment `select`, real-DB race test |
| 5 | Negative clamp erases a restock | I03 | conditional floor (`stock < 0`), mirroring fulfilment |
| 6 | Plaintext echoed to the browser/logs | I03 | server-side masking; count-only responses; no record logging |
| 7 | Paste DoS | I03 | raw/record caps, per-record caps |
| 8 | Destructive row action under the wrong permission | I02/I04 | D1 decision before ship |
| 9 | Shared image orphan pruning deletes a duplicate's picture | I02 | document shared references; never prune on copy |
| 10 | Quick surfaces bypass the a11y contracts | I04 | build on `Drawer`/`Modal`; existing gates |
| 11 | Upload verification prunes shared fixture media (repeat of 2026-11-28) | I02/I04 | RP-02 as code first |
| 12 | Holds used to block checkout by accident | I01 | public numbers untouched; acceptance asserts storefront parity |

### 8.4 Owner decisions required before implementation

| ID | Decision | Status (2026-11-29) |
| --- | --- | --- |
| **D1** | Product delete requires `products:delete`, preserving historical order/inventory relationships | **Accepted.** Enforce in PIX-I02 before any destructive row action; `DELETE /admin/products/:id` is still `products:write` today. |
| **D2** | No checkout/payment/fulfilment/reservation change in PIX-I01 | **Accepted.** Reconciled with source: submit already deducts a derived (unwritten) hold, preview/cart/catalogue stay gross. I01 labels the projection **pending unpaid demand** and the deduction an **estimate**, and changes none of those paths. |
| **D3** | Existing stock values are never rewritten | **Resolved by this authorization.** I01 performs zero writes (verified by the real-DB fixture: variant `stock` and `updatedAt` unchanged). I02–I03 may only append/adjust through explicit operator actions. |
| **D4** | Paste caps (5 000 records / 1 MiB per request) | **Open.** Not needed by I01 (no paste surface touched); decide before PIX-I03. |
| **D5** | I05 permission model (`templates:*` vs reuse `products:write`) | **Open.** I05 remains proposal-only; decide with the I05 technical proposal. |
| **D6** | Revoke the PIX-01B research account and remove its credential file | **Resolved.** Owner confirms `nk_research@localhost` was revoked and the env file removed; the checkout now contains only `tmp/pix01b/{provision,verify}.mjs`, no credential file. |

---

## 9. Release-preparation gates that constrain this work

The redesign workstream is closed and its appearance frozen; these gates are
still **outstanding** and this plan must not be used to close any of them.

| Gate | Impact on PIX |
| --- | --- |
| **RP-01 Physical handset verification** | PIX-I04's value is phone workflow; emulation (Chromium DPR 2, Playwright WebKit) cannot close it. Quick-surface acceptance is emulated only until RP-01 runs, and must be labelled as such. |
| **RP-02 Media-storage isolation** | PIX-I02 adds image upload to a new surface. Before any upload verification, `NK_MEDIA_DIR` must point at a per-run throwaway directory, `mediaDir()` must be asserted, and a before/after listing must prove no shared fixture media was pruned (policy in `docs/quality-gates.md`; enforcement must exist as code or harness check first). This is a hard prerequisite, not advice. |
| **RP-03 Repository security review** | PIX adds two or three admin endpoints and new write surfaces. They must be inside the scoped review: input handling, permission map, rate/size limits, audit, and confirmation that no environment value enters the tree. The passwordless local MariaDB root found during PIX-01B auditing remains open and belongs to RP-03. |
| **RP-04 Collaboration reconciliation** | Work continues on `redesign/nong-kati-2.0` at `b79e602`. The eight worktrees, `stash@{0}` and the single modified `capture.mjs` must stay untouched; the batches must not be rebased onto other lines before reconciliation. |

---

## 10. What was and was not done here

* **Done:** read-only inspection of the schema, admin routes, admin UI, stock and
  fulfilment modules, bulk-record helpers, crypto helpers, permission map,
  migration state and the relevant test suite; this consolidated plan.
* **Not done (by instruction and by choice):** no source change, no new endpoint,
  no migration, no database write, no inventory mutation, no upload, no test run
  that touches the application database beyond read-only inspection, no
  production access, no push, no deployment. The redesign, the capture guard, the
  stash, the worktrees and every approved asset are untouched.
* **Not verified:** end-to-end behaviour of the proposed surfaces (they do not
  exist yet); phone behaviour (no physical handset, RP-01); anything on the
  deployed environment.

PIX-I01 was authorized after this review; see §11 for the implementation record.
The owner's D1/D2/D6 decisions and the D3–D5 status are recorded in §8.4.

---

## 11. PIX-I01 implementation record (2026-11-29)

Authorized scope: PIX-I01 only. Committed locally; **not pushed, not deployed,
no migration, no production access, no inventory mutation.**

### 11.1 What shipped

| File | Change |
| --- | --- |
| `src/lib/availability.ts` (new) | The one read-model: `nominalStock`, `readyInventory`, `baseSellable` (= `sellableStock`), `pendingUnpaidDemand`, `estimatedAvailable`; `sumAvailability` sums per-package minima; Thai labels state that demand is not a reservation and the deduction is an estimate. No I/O. |
| `src/lib/holds.ts` (new) | Read-only projection over `OrderItem`: one `groupBy`, `pending_payment` only, strict `createdAt > cutoff`, cutoff from the same `order_payment_timeout_minutes` the sweep and submit use. No row is written; detached lines are excluded. |
| `GET /api/v1/admin/inventory` | Additive per variant: `nominalStock`, `readyInventory`, `baseSellable`, `pendingUnpaidDemand`, `estimatedAvailable`, `updatedAt`; per product the summed totals; top-level `pendingDemand { windowMinutes, cutoff, isReservation: false }`. Existing `stock`/`codesAvailable` unchanged. |
| `GET /api/v1/admin/products` | Additive per variant: `codesAvailable` plus the same availability fields (one grouped code count + one grouped demand query per page). |
| `GET /api/v1/admin/dashboard` | Stock block now reports nominal/ready/base/demand/estimate totals, and the low-stock list is driven by `estimatedAvailable` with the breakdown attached. `totalUnits` remains the nominal alias. |
| `/management/inventory` | Columns renamed to สต๊อกที่กรอก / โค้ดพร้อมใช้ / คาดว่าจะขายได้; one legend line; per-package breakdown for multi-variant products; alert counts the estimate. |
| `/management/dashboard` | “สินค้าที่ขายได้ใกล้หมด”, showing estimate with กรอก/พร้อม/รอชำระ under it. |
| `/management/products` | Variant chips show `≈estimated` with the full breakdown in the title; the stock cell shows the estimate beneath the editable nominal value; delete-confirm copy now counts available codes instead of nominal stock. |

No public/storefront endpoint, checkout, payment, fulfilment or inventory
write path was touched. Existing `sellableStock` remains the only min().

### 11.2 Verification

- `tests/availability.test.ts` — arithmetic, zero-ready, nominal-limited,
  ready-limited, demand clamp, per-package totals and label wording.
- `tests/holds.test.ts` — window derivation, strict `gt`, status filter, id
  dedupe, detached/zero groups, empty-id no-query.
- `tests/inventory-variants-shelf.test.ts` — additive contract plus 401/403
  permission boundary (pending demand is not visible through `products:read`).
- `tests/db/hold-availability.test.ts` — **synthetic positive unpaid order on
  real MariaDB in a throwaway schema**: 10/10 baseline; +2 demand → estimate 8
  with stock, codes and `reservedAt` untouched; aged past the window → demand 0
  and the sweep flips it to `expired` with no `StockMove`; +15 demand clamps the
  estimate at 0. (Excluded from `npm test`, which mocks Prisma.)
- Gates: `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run test:db`
  against the throwaway schema, `npx next build`.
- Storefront and checkout behaviour were not modified; the runtime evidence for
  their unchanged numbers is the real-DB fixture's gross `baseSellable` plus the
  existing `sellable-stock` / `catalog-stock-ordering` suites.

### 11.3 Newly discovered defects, recorded for their batches

| Batch | Defect | Evidence / risk |
| --- | --- | --- |
| **I02** | `/management/inventory` inline save PUTs `variants: [{ label: 'default', … }]` **without an id** for single-variant products. PUT reconciles by id and purges missing rows, so the variant row can be replaced (new id) and its codes/history detached rather than edited. | `management/inventory/page.tsx` `saveDraft`; `products/[id]/route.ts` reconcile/purge. Must be fixed before quick destructive edits; I01 only relabelled the surface. |
| **I02** | Product create still lets a duplicate SKU escape as a Prisma `P2002` 500, and product delete remains `products:write` while `products:delete` is unused. | §3.2/§3.4; D1 accepted. |
| **I03** | `POST /admin/inventory` decrements then unconditionally writes `0` (a concurrent restock can be erased); bulk paste records `stockAfter` from a pre-read value; preview echoes plaintext; no raw size cap. | §4.4; unchanged by I01. |
| **I03** | Bulk paste still requires `products:write` rather than `inventory:upload`, so two permissions govern the same act of adding stock. | `src/types/auth.ts:171`. |
| **RP-03** | Local MariaDB `root` remains passwordless (found during PIX-01B auditing). | Not touched by I01. |

### 11.4 Explicitly not done

No reservation table, no `GiftCode.reservedAt` writer, no checkout/cart change,
no automatic stock reconciliation, no number rewritten, no migration, no
production query, no upload (RP-02 media isolation was therefore not
exercised), no push or deploy, and no PIX-I02 work. The redesign, Admin UI 2.0
styling, capture guard, stash and worktrees are untouched.

---

## 12. PIX-I02 implementation record (2026-11-29)

Authorized scope: PIX-I02 only, after PIX-I01 was conditionally accepted.
Committed locally; **not pushed, not deployed, no migration, no production
access, no checkout/payment/fulfilment change.**

### 12.1 What shipped

| File | Change |
| --- | --- |
| `src/lib/productInput.ts` (new) | One home for the write rules: package cap (50), name/SKU/text/label bounds, SKU normalization (uppercase, empty = null), `parseNewVariant` (stock omitted = 0), `parseTierPrice`, `isUniqueViolation` (P2002 field match) and `slugBaseFor`. Create, PATCH and duplicate share it. |
| `POST /admin/products` | Accepts `isActive` explicitly (omitted = published, so old callers keep their behaviour; Quick Add sends `false` for a draft). Pre-checks SKU → `409 SKU_TAKEN`, catches the P2002 race the same way and retries once on a slug collision. Caps packages, bounds text, returns every created package id and writes `product.create`. |
| `PATCH /admin/products/[id]` (new) | Partial update. `variants[]` entries with an `id` are updated in place, entries without one are created, and **a missing row is never deleted**. `expectedUpdatedAt` becomes a compare-and-swap (`updateMany` where id + productId + updatedAt; `count === 0` → `409 STALE_VARIANT`) executed inside the transaction, so concurrent quick edits cannot lose a price. Stock changes write one `StockMove` (`refType: product_quick_edit`). Foreign variant id → `409 VARIANT_NOT_FOUND` before any write. `product.update` is audited in the same transaction. |
| `POST /admin/products/[id]/duplicate` (new) | Transactional copy: product fields, tags, per-variant price/tier/`isActive`/`sortOrder`, **stock 0**, `isActive: false`, `sku: null`, slug `<slug>-copy[-n]` (8 attempts then `409 SLUG_CONFLICT`), shared `imageUrl` path, one `product.duplicate` audit row. Reads/writes no GiftCode, CodeUploadBatch, StockMove, InventorySnapshot, CartItem or OrderItem. The copy's display name gets ` (สำเนา)` — the browser pass showed two identical names make the wrong row easy to edit. |
| `DELETE /admin/products/[id]` | Now requires `products:delete` (D1). `products:write` alone gets 403 before the purge. |
| `GET /admin/products` | Additive per variant: `updatedAt` (the compare-and-swap token Quick Edit sends back). |
| `src/types/auth.ts` | Route map: `PATCH /products/:id` and `POST /products/:id/duplicate` → `products:write`; `DELETE /products/:id` → `products:delete`. |
| `/management/products` | New **เพิ่มด่วน** modal (name, category, optional SKU, repeatable package rows, publish checkbox OFF by default) and a per-row **Quick Edit** modal (label/price/stock/active per package, only changed rows sent with `expectedUpdatedAt`, shows the I01 ready/demand/estimate line). Row **คัดลอก** action. Inactive status chip now reads “ฉบับร่าง” and the status filter “ฉบับร่าง / ซ่อน”. |
| `/management/inventory` | Inline save now PATCHes the product with **the variant's own id + `updatedAt`** instead of PUTting a fresh `{label:'default'}` row — the row is edited, never replaced, so its codes and StockMoves stay attached. It also checks `res.ok`; `adminFetch` does not throw, so the old code reported success for a refused save. |

No new column, no second publication flag: `Product.isActive` stays the only
one, a quick add is a draft unless “เผยแพร่ทันที” is ticked, and a duplicate is
always a draft.

### 12.2 Verification

- `tests/product-quick-writes.test.ts` (14, new) — PATCH never calls
  `productVariant.delete*`/`giftCode.deleteMany`; stale token → 409 with no
  product write; foreign id → 409 before the transaction; StockMove delta;
  empty variants array is a no-op; duplicate stock 0 + no inventory model use +
  audit row + slug retry + 409 budget; create draft + three ids + `product.create`
  audit; SKU pre-check and P2002 race both 409; >50 packages 400; DELETE with
  `products:write` only 403.
- `tests/admin-authz-matrix.test.ts` — new rows for PATCH and duplicate, DELETE
  moved to `products:delete`; the matrix derives expectations from
  `ROLE_PERMISSIONS`, so no role table was hand-written.
- `tests/db/product-quick-writes.test.ts` (4, new) — on real MariaDB in
  `nk_pix_i02`: duplicate of a 10-stock / 10-code / 1-batch product → draft with
  0/0/0 and the source unchanged field-for-field; quick edit of one package
  leaves the other's id, stock, price and `updatedAt` identical and keeps the
  codes/batch; **two concurrent PATCHes with the same `expectedUpdatedAt` →
  `[200, 409]`**, one stored price; DELETE with a write-only token 403.
- Gates: `npx tsc --noEmit`, `npm run lint`,
  `npx vitest run` **1559 passed / 5 skipped / 0 failed**,
  `npm run test:db` fixture 4/4, and the browser pass below.

### 12.3 Browser / visual verification (local, throwaway data)

Run against `next dev` on `127.0.0.1:3100` with `DATABASE_URL` pointed at the
throwaway schema `nk_pix_i02_ui` and `NK_MEDIA_DIR` at a per-run directory.
Screenshots are in `tmp/pix02-ui/` (gitignored). The admin signed in through the
real email + password + TOTP flow.

| Check | Observed |
| --- | --- |
| Product list | Draft chip “ฉบับร่าง” vs “เผยแพร่”; per-package `≈` estimates (8 codes / 10 stock → ≈8; 3 stock / 0 codes → ≈0). |
| Quick Add, 3 packages, publish OFF | Notice “สร้างเป็นฉบับร่าง … 3 แพ็กเกจ”; API shows three distinct variant ids, `isActive: false`, `sku: QA-PIX02`; `GET /api/v1/products` does **not** contain the slug (draft invisible). |
| Quick Edit one package | Price 129 → 139; that package's `updatedAt` moved, the other package's id/stock/price/`updatedAt` stayed exactly the same, and its 8 codes remained “พร้อม”. |
| Duplicate (10 stock, 8 codes) | Notice “ต้นฉบับ … 2 แพ็กเกจ”; copy is a draft, `sku: null`, stock 0/0, ready 0/0; source still `isActive: true`, stock 10/3, ready 8. |
| Duplicate naming | New copy named “HBO Max ฉบับร่าง PIX-I02 (สำเนา)”, draft, stock 0. |
| Inventory inline save (defect 1) | HBO single-variant product: stock 0 → 2 with the **same variant id** before/after and one `updatedAt` bump — no replacement row. |

Not covered by this pass: physical phones (RP-01), the tablet/desktop
breakpoints beyond a 1280 view, light theme, and any upload (see 12.4).

### 12.4 Explicitly not done

No migration, no production or shared-database write, no payment/checkout/
reservation change, no upload exercised through the quick form (so RP-02 media
isolation remains untriggered — the quick surfaces deliberately have no image
upload), no push, no deploy. The redesign, Admin UI 2.0 tokens, capture guard,
stash and worktrees are untouched.

### 12.5 Observed but left for their batch

| Batch | Observation |
| --- | --- |
| I03 | ~~`POST /admin/inventory` clamp race, `stockAfter` from a pre-read, plaintext preview and missing caps remain~~ — fixed in §13. |
| I04 | The mobile inventory table is still cramped at 390 px (headers wrap mid-word); the quick modals themselves fit. PIX-I04 owns the phone workflow. |
| I04 | Quick Edit exposes label/price/stock/active only; tier prices, cost and tags stay in the full editor by design. |
| RP-02 | If a later batch adds image upload to a quick surface, the per-run `NK_MEDIA_DIR` + before/after listing rule in `docs/quality-gates.md` must be enforced before verification. |

---

## 13. PIX-I03 implementation record (2026-11-29)

Authorized scope: PIX-I03 only (sections A–E of the assignment), on top of
checkpoint `757817b`. Committed locally; **not pushed, not deployed, no
migration, no production access, no checkout/payment/fulfilment change.**

### 13.1 What shipped

| File | Change |
| --- | --- |
| `src/lib/inventoryWrite.ts` (new) | One inventory writer. `adjustStockAtomic` does a conditional `stock = stock + delta` so the clamp is decided by the database, returns `stockAfter` from that write, and can carry an `expectedStock` check; `addCodesToVariant` **takes the variant row lock first** and only then inserts codes, so two concurrent quick adds cannot deadlock on the variant FK (found by the real-MariaDB race test as P2034). `added` comes from `createMany().count`, and the audit `before` is derived as `stockAfter - added`. |
| `src/lib/inventoryCaps.ts` (new) | Caps in one place: 1 MiB body, 5 000 records, 4 000 chars per record, 100 lines, byte count via `TextEncoder`. |
| `src/lib/deliveryRecord.ts` (new) | `composeStructuredRecord` (pure text composer: `label : value`, header first, notes last — no schema, no template), `validateDeliveryRecord` (destination + count, Thai messages) and `findPackagePrefixConflict` (a record may not repeat the package name the customer already sees). |
| `POST /admin/stock/bulk` | Now requires `inventory:upload` (see 13.3), enforces the caps with `413`/`400` per record + index, returns only masked `samples` (≤50 per plan) and **no `codes`**, and writes through the shared writer. Legacy short/long pastes and the pre-I03 dialog shape keep working. |
| `POST /api/v1/admin/stock/record` (new) | Single-record quick add with `inventory:upload`. Destination + count validated on preview and apply, encrypted payload reused as-is, duplicate → `200 {added: 0, duplicate: true}`, stale `expectedStock` → `409 STALE_STOCK`, stale code edit → `409 STALE_CODE`. |
| `POST /admin/inventory` | Inline stock save uses `adjustStockAtomic` (no read-modify-write clamp race, `stockAfter` from the write). |
| `PATCH /admin/inventory/codes/[id]` | No longer trims the submitted text (original formatting is preserved byte-for-byte) and accepts `expectedUpdatedAt` as a compare-and-swap. |
| `GET /admin/inventory/variants/[id]/codes` | Returns `updatedAt` per row — the token the dialog sends back. |
| `src/types/auth.ts`, `tests/admin-authz-matrix.test.ts` | Route map + matrix rows for the two stock routes and the new record route. |
| `/management/inventory` | **เพิ่มบัญชีด่วน** (`QuickAddRecordDialog`): explicit product + package, raw or structured entry, repeatable custom fields, masked server preview, success line with the new sellable count. **บัญชีที่เก็บไว้** (`VariantCodesDialog`) now edits in place with the row's `updatedAt`, reveals only through the audited endpoint, and shows masked rows until asked. Warning chip contrast fixed for dark mode. |
| `/management/products` | Quick Add / Quick Edit share the same corrections: visible labels for every price / cost / stock / package field, lighter pill styling, `ActiveToggle` (new `src/components/admin/ActiveToggle.tsx`) as the single activation control, `aria-invalid` + `role="alert"` validation, Escape to close, sticky save/cancel footer, dark-mode warning contrast. |
| `BulkStockDialog.tsx` | Masked preview (no plaintext echo), cap errors, `rounded-lg` controls, sticky footer, `role="alert"`. |

No new column and no migration: the record format, `GiftCode` row shape and
`StockMove` shape are unchanged, so PIX-I05's historical-delivery claim still
holds.

### 13.2 Verification

- `tests/inventory-quick-writes.test.ts` (21, new) — caps (413/400 with the
  offending index), masked preview with no `codes`, duplicate no-op, stale stock
  and stale code 409s, permission mapping, `stockAfter` from the write.
- `tests/delivery-record.test.ts` (20, new) — composer output byte-identical to
  the equivalent paste, destination/count validation, package-prefix conflict,
  caps.
- `tests/db/inventory-quick-writes.test.ts` (3, new, real MariaDB in
  `nk_pix_i03`) — concurrent adds land on distinct codes with no lost update;
  the P2034 deadlock reproduced here and is fixed by the lock ordering; a
  duplicate single record adds nothing and leaves stock untouched.
- Updated: `tests/inventory-bulk-void.test.ts`,
  `tests/inventory-variants-shelf.test.ts`, `tests/admin-restock-howto.test.ts`,
  `tests/admin-authz-matrix.test.ts`.
- Gates: `npx tsc --noEmit` clean, `npm run lint` clean,
  `npx vitest run` **1600 passed / 5 skipped / 0 failed**, DB fixture 3/3,
  and `npx next build` **Compiled successfully** (this build also closes the
  outstanding I02 production-build check).

### 13.3 Decisions taken (for owner review)

| Decision | Why |
| --- | --- |
| Paste route moved from `products:write` to `inventory:upload` | The permission mismatch: a catalogue manager could upload codes from the products table but the paste route wanted a permission the inventory UI did not gate on. Only `super_admin` and `catalogue_manager` hold `products:write`, and both already hold `inventory:upload`, so no role gained reach. |
| Preview returns masked samples only | The previous response echoed the plaintext it had just accepted. Masking now happens where the plaintext lives (the route); the dialog and docs were updated to match. |
| Structured entry is a pure composer | It emits exactly the text a paste would, so there is no second storage format to keep compatible and no template to version. |
| Duplicate single record is `200`, not an error | Re-pasting is a no-op the operator should see as “already there”, not a failure. |
| `added` from `createMany().count` | Authoritative under concurrency; the audit `before` is derived from it instead of a pre-read. |

### 13.4 Browser / visual verification (local, throwaway data)

`next dev` on `127.0.0.1:3100`, `DATABASE_URL` at the throwaway schema
`nk_pix_i03`, per-run `NK_MEDIA_DIR`. Signed in through the real email +
password + TOTP flow. Screenshots in `tmp/pix03-ui/` (gitignored).

| Check | Observed |
| --- | --- |
| Quick Add, raw record | Masked preview `[บัญชี 3 บรรทัด · 68 ตัวอักษร]`, no plaintext in the preview block; save → “เพิ่ม 1 บัญชีเข้า “30 วัน” แล้ว — พร้อมขาย 1”; stock 5 → 6, one `StockMove` (`delta 1`, `stockAfter 6`), one audit row. |
| Quick Add, structured entry | Fields compose to `อีเมล : …` / `รหัสผ่าน : …`; masked preview `[บัญชี 2 บรรทัด · 51 ตัวอักษร]`; save → stock 6 → 7. |
| Duplicate record | Same text again → “บัญชีนี้มีอยู่แล้ว”, no write, stock unchanged. |
| Package-prefix conflict | `30 วัน: …` → “ข้อความขึ้นต้นด้วยชื่อแพ็กเกจนี้อยู่แล้ว — ระบบจะแสดงชื่อแพ็กเกจให้ลูกค้าเอง”, save stays available for a correction. |
| Oversized input | 4 001 chars → “ข้อความยาวเกิน 4000 ตัวอักษร”. |
| Quick Edit formatting | Edited text prefixed with two spaces and given a trailing newline; the audited reveal returned the stored string **exactly** (`leading: true`, `trailingNewline: true`), so no trimming happens on save. |
| Reveal + audit | Reveal is a request to the audited endpoint (`inventory.code_reveal`), edit writes `inventory.code_edit`; neither audit row, `StockMove` row nor server log contains a plaintext credential. |
| Product Quick Add / Quick Edit | Visible column labels (`ชื่อแพ็กเกจ / ราคา (฿) / สต็อก / เปิด`), `ActiveToggle` for “เปิดขาย”, sticky footer, “แพ็กเกจที่ไม่ได้แก้จะไม่ถูกส่งไปบันทึก” note, warning block readable in dark mode. |
| Themes / sizes | Desktop 1280 and mobile 390, light and dark, for the inventory page and the quick dialogs. |

Not covered by this pass: physical phones (RP-01), any upload (RP-02 remains
untriggered), a non-`super_admin` role in the browser (the role matrix covers
it in tests), and the mobile **table** layout — see 13.6.

### 13.5 Explicitly not done

No migration, no production or shared-database write, no payment/checkout/
reservation change, no upload, no push, no deploy, no template/schema for
delivery records. The redesign, Admin UI 2.0 tokens, capture guard, stash and
worktrees are untouched.

### 13.6 Observed but left for their batch

| Batch | Observation |
| --- | --- |
| I04 | The mobile inventory **table** is still cramped at 390 px (headers wrap mid-word); the quick dialogs themselves fit and are usable. PIX-I04 owns the phone workflow and the table restructuring. |
| I04 | Quick Edit still covers label/price/stock/active only; description, cost and tier prices remain in the full editor, as accepted for I02. |
| I05 | The composer is deliberately template-free; if persistent delivery templates are wanted, they layer on top of `deliveryRecord.ts` rather than replacing it. |

---

## 14. PIX-I04 implementation record (2026-11-29)

Authorized scope: PIX-I04 only (sections A–D of the assignment), on top of
checkpoint `83a41e7`. Committed locally; **not pushed, not deployed, no
migration, no production access, no upload, no payment/checkout/fulfilment
change, no persistent delivery template.**

### 14.1 What shipped

| File | Change |
| --- | --- |
| `QuickAddRecordDialog.tsx` | **บันทึกแล้วเพิ่มต่อ**: clears the account (raw text or structured values) only after the server reports `added === 1`; retains product, package, delivery method, header and instructions; keeps the draft on duplicate / `200 {added:0}` / 409 / validation / network failure; a synchronous single-flight ref closes the double-click gap; a header/notes-only structured entry is not submittable; the package label updates from the write's own `stockAfter`; the footer was restacked for 390 px. |
| `src/components/admin/useCompactViewport.ts` (new) | `useSyncExternalStore` media query (< `lg`, 1024 px) so each list renders ONE tree — cards or table, never both. The server snapshot is desktop and environments without `matchMedia` stay on the table. |
| `src/components/admin/RowActionMenu.tsx` (new) | Portaled per-row More menu: `aria-haspopup="menu"`, ArrowUp/Down/Home/End, Escape closes and returns focus to the trigger, danger styling, dividers, disabled items, plus link or action items. |
| `/management/products` | Cards below `lg` (package-level nominal stock, ready accounts, estimate, price, status, everyday actions) and the unchanged table from `lg`. Quick restock + quick edit stay visible; the account browser, package editor, duplication, publication, inventory-history link and permanent delete live in the menu. Controls are scoped to `products:write` / `products:publish` / `products:delete` / `inventory:upload` / `inventory:read`, and the codes dialog now receives `inventory:reveal` / `inventory:void`. Header stacks until `lg` (the 820 px title was squeezed onto two lines). |
| `/management/inventory` | Cards below `lg` with the three stock numbers and a per-package breakdown; desktop table unchanged. The long availability explanation is a native `<details>`. The row menu adds per-product history (filter chip + clear) and a package-management link. Phone history renders as cards instead of a 720 px table, and the edit panel is a bottom sheet on phones. |
| `tests/quick-add-another.test.tsx` (new) | 8 tests: clear-on-confirm, duplicate keeps the draft, 200-without-count is not a save, stale 409, network failure, single request for a double click, structured retention (method/header/instructions survive, values do not), header-only refused. |
| `tests/admin-quick-actions.test.tsx` (new) | 6 tests: menu keyboard/focus/one-shot action, viewport hook both directions, products card tree with package numbers, inventory card tree + `<details>`, desktop table tree. |
| `tests/db/inventory-quick-writes.test.ts` | +1 real-MariaDB case: five simultaneous identical adds land exactly once (one code row, one stock unit, four duplicate responses). |
| `tests/product-variant-toggle.test.tsx` | Fixture mock gains `hasAdminSession` because the page now reads identity to scope its actions. |
| `docs/quality-gates.md` | QAAN + ROWQ overview rows and two sections. |

No route, schema, permission-map or payload change. The PIX-I03 security
corrections, the encrypted record format, variant identity and the storefront
are untouched.

### 14.2 Verification

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm run lint` | clean (`--max-warnings=0`) |
| `npx vitest run` | **1 614 passed / 5 skipped / 0 failed** (164 files) |
| Real MariaDB (`nk_pix_i04`) | `tests/db/inventory-quick-writes.test.ts` **4/4** — race, duplicate, 5-way burst, clamp |
| `npx next build` | **Compiled successfully** on the final code |
| Full Playwright (`playwright.config.ts`, isolated `nk_e2e`) | **245 passed / 10 skipped**; 11 failures were harness artifacts — 3 caused by a stale dev server sharing `.next`, 8 by dev-mode CSP (`unsafe-inline`, no nonce). Re-ran those files against a production `next start`: **27/27 passed, 0 failed**. |
| Responsive captures | 12 page images (products + inventory × 390/820/1440 × light/dark) + 4 interaction images (quick add and row menu, both themes) in `tmp/pix04-ui/`. Cards at 390 and 820, table at 1440, `scrollWidth === clientWidth` at every width. |

### 14.3 Decisions taken (for owner review)

| Decision | Why |
| --- | --- |
| Cards below `lg` (1024), not `md` | The inventory table's 900 px min-width still scrolls on an 820 px tablet, so a `md` breakpoint would have shipped horizontal scrolling on the exact width this batch was asked to fix. Only a real desktop gets the table. |
| One tree at a time, chosen in React | Rendering both and hiding one with CSS duplicates every control's accessible name (two “แก้ไข …” buttons) and makes a screen reader read the hidden copy. `useCompactViewport` returns desktop on the server and in environments without `matchMedia`. |
| `added === 1` is the only success signal | An HTTP 200 can be a duplicate no-op; the screen must not clear a record the server did not store. |
| Duplicate keeps the dialog and draft | Re-typing an account because the dialog closed is the failure mode this feature exists to remove. |
| Header/instructions are retained but not submittable alone | They are reusable context, not a credential; saving them would burn a stock row. |
| More menu items filtered by the same permissions as the routes | No visible control that would 403; permanent delete only for `products:delete`. |
| Inventory history filter is client-side | The moves are already in the page payload; no endpoint change was needed. |

### 14.4 Browser / visual verification (local, throwaway data)

`next dev` on `127.0.0.1:3100` against throwaway schema `nk_pix_i04`, per-run
`NK_MEDIA_DIR`, real email + password + TOTP login. Captures in
`tmp/pix04-ui/` (gitignored), produced by `tmp/pix04-capture.mjs`.

| Check | Observed |
| --- | --- |
| Phone 390, both lists | Cards, no table; per-package “กรอก · พร้อม · ประมาณ” rows; three-number summary; no horizontal overflow. |
| Tablet 820, both lists | Cards; page header and toolbars wrap; the 900 px table is gone; no horizontal overflow. |
| Desktop 1440, both lists | The original table layout; cards absent from the DOM. |
| Quick Add dialog, both themes | Bottom sheet fits 390 px; cancel/save row, full-width “บันทึกแล้วเพิ่มต่อ”, then “ตรวจตัวอย่าง”; labels visible; no clipped text. |
| Row More menu, both themes | Portaled panel with account browser, package editor, duplication, publish/hide, history and a separated danger delete; readable in dark mode. |
| Themes | Light and dark captured for every width and both pages. |

### 14.5 Explicitly not done

No migration, no production or shared-database write, no payment/checkout/
reservation change, no upload (RP-02 remains untriggered: the quick surfaces
still have no image upload), no push, no deploy, no delivery template.

### 14.6 Not covered / observed

| Area | Note |
| --- | --- |
| Physical phones (RP-01) | Captures use Chromium viewports, not hardware. |
| Non-super_admin in the browser | Permission scoping is covered by the authz matrix and unit tests; the visual pass used `super_admin`. |
| Search/filters/pagination | Search, category/status filters and the result counts are retained. Neither list has pagination today; none was added. |
| I05 | Still not started. This batch stops here as instructed. |

---

## 15. PIX-I04 acceptance closure (2026-11-29)

Scope: AC-01…AC-04 only, on top of `6958a5c`. No redesign, no migration,
no payment change, no template, no production access, no push or deploy.

### 15.1 AC-01 — stock summary consistency

Example: HBO Max PIX-I03, packages 30 วัน (nominal 5) and 60 วัน (nominal 2).

| Surface | Before | After |
| --- | --- | --- |
| Products phone/tablet card | `primary.stock` → **5** (also ready/estimate of package 1 only) | `sumAvailability(variants)` → **7**, ready 0, estimate 0, plus “ตัวเลขด้านบนรวมทุกแพ็กเกจ” |
| Inventory phone/tablet card | `item.stock` (primary) → **5** | `item.nominalStock` (sum) → **7** with “รวมทุกแพ็ก” |
| Inventory desktop table | `item.stock` → **5** | `item.nominalStock` → **7** with “รวมทุกแพ็ก” |
| Products desktop table | first package only, header “สต๊อกที่กรอก / ขายได้” | editable cell stays the primary package (legacy semantics), header “สต๊อกที่กรอก (แพ็กหลัก) / รวมทุกแพ็ก”, sub-line now the aggregate “รวม พร้อม 0 · รอชำระ 0 · ประมาณ 0” |

Root cause: the summaries read the first variant’s `stock` while the breakdown
below them summed every package. `ProductVariant.stock`, the API `stock` field
and Quick Edit’s payload are unchanged; only the displayed aggregate and its
label changed. `sumAvailability` remains the one day-to-day total helper.

### 15.2 AC-02 — inventory result count

The footer summed `codesAvailable` and called it “ไอดี”, so a catalogue with
one product and no stored accounts printed “0”. It now states both units:

> แสดงผลลัพธ์ 1 สินค้า จากทั้งหมด 1 สินค้า · บัญชีพร้อมใช้ 0 จากทั้งหมด 0 ไอดี

The products page footer had the mirror-image mistake (it labelled the *active*
count as “แสดงผล”); it now reads “ทั้งหมด 1 รายการ · แสดงผล 1 รายการ · เผยแพร่ 1 รายการ”.

### 15.3 AC-03 — authoritative regression

One production build (`next build` → clean), one `next start` on
`127.0.0.1:4300` against isolated `nk_e2e` — no `next dev` ran, so nothing else
wrote `.next`. The suite was split by project because the documented in-memory
admin-login limit (30 per 30 min per IP) is lower than a full three-project
run's login count; each project ran against a freshly started server.

| Project | Result |
| --- | --- |
| chromium (admin + desktop) | **46 passed, 0 failed** |
| iphone-safari | **106 passed, 5 skipped, 0 failed** |
| android-chrome | **106 passed, 5 skipped, 0 failed** |
| Total | **258 passed / 10 skipped / 0 failed** |

Non-super-admin coverage is now a browser spec of its own:
`e2e/admin-role-scoping.spec.ts` signs in as a new `marketing_manager` fixture
(`scripts/seed-management-smoke.mjs`) and asserts the read-only catalogue role
sees the product list but no create/import/bulk-publish controls, no restock,
no quick edit, a disabled publish toggle, and a More menu containing only stock
history (no account browser, no permanent delete); `/api/v1/admin/inventory`’s
data is refused and the page shows the honest load failure.

Re-run after the corrections: `npx tsc --noEmit` clean, `npm run lint` clean,
unit **1 614 passed / 5 skipped / 0 failed** (164 files), real MariaDB
`nk_pix_i04` **4/4**.

### 15.4 AC-04 — final evidence

`tmp/pix04-ui/` (gitignored), 20 captures at 390/820/1440 in both themes, zero
horizontal overflow, cards below 1024 px and the table above it:

| Evidence | File |
| --- | --- |
| Corrected product card (7 total) | `products-mobile-light.png`, `products-tablet-light.png` |
| Corrected product table (primary 5 editable + “รวม” aggregate) | `products-desktop-light.png`, `products-desktop-dark.png` |
| Corrected inventory card/table (7 + “รวมทุกแพ็ก”) | `inventory-mobile-light.png`, `inventory-desktop-light.png` |
| Distinguishing counts footer | `inventory-desktop-light.png`, `inventory-desktop-dark.png` |
| Structured composer | `quick-add-structured-light.png`, `quick-add-structured-dark.png` |
| Masked preview | `quick-add-preview-light.png`, `quick-add-preview-dark.png` |
| Quick Edit Inventory | `quick-edit-inventory-light.png`, `quick-edit-inventory-dark.png` |
| Quick Add + More menu (both themes) | `quick-add-*.png`, `row-menu-*.png` |

Final fixture counts: **1 product** (HBO Max PIX-I03, 2 packages, 7 nominal,
0 ready accounts) → inventory footer “1 สินค้า … 0 ไอดี”; products footer
“ทั้งหมด 1 รายการ · แสดงผล 1 รายการ · เผยแพร่ 1 รายการ”.

### 15.5 Remaining release-preparation limitations

| Area | Limitation |
| --- | --- |
| Physical devices (RP-01) | Captures are Chromium viewports, not hardware. |
| Media uploads (RP-02) | Still no upload path on these quick surfaces; no upload was exercised. |
| Login throttle vs full suite | The 30-per-30-min admin login limit forces a per-project server restart; a CI pass needs either a raised test limit or split jobs. |
| Role coverage | One read-only role is exercised in the browser; finance/support were already covered by the order specs, and no role was tested for inventory writes. |
| I05 | Not started. |
