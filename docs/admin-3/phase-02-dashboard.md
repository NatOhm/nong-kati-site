# Admin 3.0 — Phase 02: dashboard and daily operations

Branch `feature/admin-3.0-foundation`, from `eae6960`.
Local only: no production connection, no Plesk, no deployment, no migration.

## 1. Foundation corrections (closed)

| Correction | Change |
| --- | --- |
| Tablet navigation | The rail starts at the 66 px compact width at ≤ 1040 px, the V2 tablet breakpoint (`matchMedia` in `Admin3Shell`, applied only when the operator has no saved preference). Desktop still starts expanded, and an explicit toggle is remembered. Verified: 834 px → 66 px, 1440 px → 222 px. |
| Active navigation | The workspace row keeps the warm fill (`--admin-nav-active-bg` / `--admin-nav-active-fg`) in both states, and the current destination inside it is filled too instead of only recoloured. Measured on the real `/management/dashboard` route: `rgb(236, 217, 197)` background, `rgb(115, 53, 17)` text. |
| Confirmation dialog | Backdrop is the V2 dim (`#30251f` at 55%) with **no** blur; the panel is 14 px; the footer is separated by its own rule and surface; the buttons are flat 8 px controls (measured 8 px). Cancel stays first in the DOM, focus moves into the panel, Escape closes. |
| Admin buttons | New `Admin3Button` (flat, 8 px radius, one hairline border, no shadow, no hover scale). The shared dialog, error state, filter reset and the preview harness use it. The storefront `Button` is untouched. |
| Corner rounding | The project's Tailwind radius scale is clay-sized (`lg` 22 px, `xl` 28 px). Every Admin 3.0 surface now uses explicit pixel radii — 8 px controls, 12 px cards, 14 px dialog — which is what "reduce excessive rounding" meant in practice. |

## 2. Dashboard

Hierarchy follows the approved V2 prototype:

1. `ภาพรวมร้าน` heading + permission-aware quick actions.
2. `งานที่ต้องจัดการ` — five live queues, oldest first.
3. `สถานะงานวันนี้` — what is open right now.
4. `สรุปตามช่วงวันที่` — money, with provenance.
5. `คำสั่งซื้อล่าสุด` + `สต็อกต่ำ` + the release card (existing capabilities kept).

Data sources:

| Block | Endpoint | Notes |
| --- | --- | --- |
| Queues | `GET /api/v1/admin/ops/queues` (new) | No date parameter on purpose: the reporting period must not move operational work. |
| Money | `GET /api/v1/admin/dashboard?range=` | Build 749 services; the page only formats. |
| Range control | `range=today|7d|30d|90d|month|prev_month|year|all|custom` | Bangkok time, as the existing service defines it. |
| Recent orders | same dashboard response (`recentOrders`) | Masked email is not shown; order number, product, status, amount, time. |
| Release identity | `/api/v1/version` through `useRelease()` | Kept from the previous dashboard. |

## 3. Queue rules and destinations

One definition per queue lives in `src/lib/opsQueues.ts`; labels/hrefs in
`src/lib/opsQueueCopy.ts` (client-safe). The count and the destination call the
same function, so they cannot drift.

| Queue | Rule | Destination |
| --- | --- | --- |
| สลิปรอตรวจสอบ | `slipImageUrl != null` and status `pending_payment`/`expired` | `/management/orders?queue=slip` |
| ชำระแล้ว แต่ยังส่งไม่ได้ | status `payment_confirmed`/`pending_manual_fulfilment` and at least one line needs more than `sellableStock(stock, availableCodes)` | `/management/orders?queue=blocked` |
| พร้อมส่งครั้งแรก | same paid set, every line within the same sellable number | `/management/orders?queue=ready` |
| ข้อความรอตอบ | a ticket with an unread customer `SupportMessage` (the same predicate as `/api/v1/admin/tickets/unread`) | `/management/tickets?unread=1` |
| สต็อกต่ำกว่าระดับแจ้งเตือน | active PRODUCT rows whose summed `estimatedAvailable` ≤ `LOW_STOCK_THRESHOLD` | `/management/inventory?low=1` |

`estimatedAvailable` comes from `computeAvailability` (PIX-I01), i.e.
`min(stock, available codes) − pending unpaid demand`. The nominal stock counter
is never used alone.

Measured with synthetic local rows (1 slip, 1 blocked, 1 ready, 1 unread
conversation, 37 low products):

```
slip 1 → orders?queue=slip            rows 1
blocked 1 → orders?queue=blocked      rows 1
ready 1 → orders?queue=ready          rows 1
messages 1 → tickets?unread=1         rows 1
lowStock 37 → inventory?low=1         37 products
```

Each destination prints a banner naming the queue and "กฎเดียวกับที่แดชบอร์ดนับ",
with a clear-filter action. An empty queue returns an empty list, never the
unfiltered list.

## 4. Waiting time and deadlines

- Slip age: `slipUploadedAt` — an exact event.
- Delivery-queue age: `createdAt` — the order's own clock. The schema has **no**
  paid-at timestamp, so the row says "นับจากเวลาที่เปิดคำสั่งซื้อ (ระบบไม่มีเวลาชำระเงินแยก)".
- Message age: the oldest unread customer message.
- Low stock has no time basis and prints none.
- **No delivery deadline exists in the schema.** No SLA field was added and no
  deadline is invented; the panel states that overdue work cannot be shown.

## 5. Permissions

The `/me` role is the only source. `/api/v1/admin/ops/queues` is gated by
`dashboard:read` and prunes each queue to its destination permission
(`orders:read`, `tickets:read`, `inventory:read`).

Verified:

- Super admin: 4 quick actions, 5 queues, quick links to every destination.
- Finance viewer (`finance_viewer`): 3 order queues only; `ค้นหาคำสั่งซื้อ` only;
  the rest are listed under "การดำเนินการที่บทบาทนี้ทำไม่ได้" with the roles that
  can do them; no link to inventory/tickets remains on the page.
- The server still enforces every route (`checkPermission`), unchanged.

## 6. States and responsive

- Loading: skeleton blocks per fetch.
- Error: a named error with retry; the queue panel failure does not blank the
  money card and vice versa.
- Empty: each queue prints why it is empty; a filtered destination says the
  filter excluded the rows, not that the shop has none.
- 1440 / 1280: two-column `งานที่ต้องจัดการ` + `สถานะงานวันนี้`, then three money
  metrics.
- 834: compact rail, header search/bell/account retained, single column.
- 390: single column, no horizontal overflow (measured 0 px).

## 7. Not available (stated, not fabricated)

- Paid-at timestamp: absent (no column). Age uses order creation.
- Delivery deadline / SLA: absent. Nothing is marked overdue.
- Payment fees and refund cost recovery: the existing dashboard already reports
  them as unavailable; the new card repeats that in its definition.
- Pending slip value is shown beside confirmed sales, never added to them.

## 8. Verification commands

```
npx tsc --noEmit                        # 0
npx eslint <changed files>              # 0
npx vitest run tests/admin-shell-geometry.test.ts tests/design-token-gates.test.ts \
  tests/admin-drawer-a11y.test.tsx tests/release-badge.test.ts \
  tests/dashboard-month-scope.test.ts tests/admin-live-permissions.test.ts   # 53/53
node docs/admin-3/tools/verify-me-failure.mjs                               # 7/7
npx tsx docs/admin-3/tools/seed-queues.ts                                   # synthetic rows
node docs/admin-3/tools/verify-queues.mjs                                   # 22/22
node docs/admin-3/tools/capture.mjs                                         # 8 screenshots, 0 page errors
npx tsx docs/admin-3/tools/seed-queues.ts --clean                            # remove synthetic rows
```

Screenshots (docs/admin-3/evidence/): `dashboard-1440.png`, `dashboard-1280.png`,
`dashboard-834.png`, `dashboard-390.png`, `queue-blocked-1440.png`,
`confirm-dialog-1440.png`, `tablet-834-collapsed.png`, `tablet-834-expanded.png`.

The synthetic rows were removed after capture; re-run the seed tool to reproduce
a populated dashboard locally. No order or inventory workspace redesign was
started, and `docs/admin-3/database-architecture.md` stays outside this scope.
