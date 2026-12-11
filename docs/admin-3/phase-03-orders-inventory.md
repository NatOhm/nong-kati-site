# Admin 3.0 — Phase 03: orders, inventory and fulfilment

Branch `feature/admin-3.0-foundation`, from `bfedeed` (Phase 02 accepted).
Local only: no production connection, no Plesk, no deployment, no migration.

## 1. Dashboard corrections (closed)

| Correction | Before | Now |
| --- | --- | --- |
| Waiting-time wording | Delivery queues said `เก่าสุดรอ 3 ชม.` and `นับจากเวลาที่เปิดคำสั่งซื้อ (ระบบไม่มีเวลาชำระเงินแยก)`. "รอ" reads as paid-and-waiting, which the database cannot prove. | Each queue carries its own verb (`QUEUE_OLDEST_PREFIX`): slip `รอตรวจมา`, delivery `เปิดรายการมา`, messages `รอตอบมา`. The footer says the shown time is the slip upload, the customer message, or the order creation — never a payment clock. |
| Unread-message queue name | `ข้อความรอตอบ` claimed the shop owes a reply. | `ข้อความลูกค้ายังไม่ได้อ่าน` — the rule is a customer message no staff member has opened. The same string is used on the dashboard, the destination banner and the empty state. |
| Queue-row affordance | Rows ended at the count. | Every actionable queue row has a chevron (`ChevronRight`) after the count, so it reads as a link. |
| Empty summary | With 0 in every timed queue but low stock > 0, the header said `ไม่มีงานค้างในคิวที่บทบาทนี้เห็น` beside a non-zero row. | The header now names the remaining work: `งานค้างรวม 37 รายการ · คิวสต็อกต่ำไม่มีเวลารอ`. |

## 2. Blocked order → replenish → return → deliver → history → resend

The chain runs on existing handlers only. No new sensitive operation was added.

| Step | Where | Backend |
| --- | --- | --- |
| 1. Blocked order | `/management/orders?queue=blocked` | `GET /admin/orders/search?queue=blocked` (Phase 02 rule) |
| 2. Why it is blocked | Order drawer | `GET /admin/orders/:id` now also returns `variantId`, `deliveredAt` per line and `readiness` (per-line `sellable` + `short`), computed with `orderReadiness` + `sellableByVariantFor` — the same functions the queue counts with |
| 3. Open the exact variant | `เปิดตัวเลือกเพื่อเติมสต็อก →` | Link carries `?variant=&order=&number=&need=` from the record that was just read |
| 4. Replenish | Inventory handoff banner | `POST /api/v1/admin/stock/record` through the existing Quick Add dialog, pre-pinned to that package |
| 5. Return | `กลับไปยังคำสั่งซื้อนี้` | `/management/orders?order=<id>`; the page opens the drawer and re-reads readiness |
| 6. First delivery | `ส่งสินค้าครั้งแรก` + confirmation | `POST /admin/orders/:id/verify-payment` (resume path: claim `pending_manual_fulfilment`, `fulfilOrder`, audit) |
| 7. Delivery history | Drawer section | Stored `OrderItem.deliveredAt` and `Order.completedAt` only |
| 8. Resend | `ส่งอีเมลเดิมซ้ำ` + confirmation | `POST /admin/orders/:id/resend-email` (address is always the order's own) |

Guards kept as they were:

- The delivery button only appears when the order is paid and every line is within the sellable count. A blocked order shows the shortfall and the handoff instead of a dead primary button.
- The confirmation dialog names the order, the product and package, the quantity, the recipient and the stock effect before anything runs. Cancel is first in the DOM.
- Resend says it does not take extra stock and that the system does not keep a resend history.
- Inventory staff without `orders:read` get a handoff sentence instead of a link they cannot open; the numbers they see are the ones carried in the link and are labelled as the values at link time.
- PIX-I05 template mode remains off; wallet credit and payment logic are untouched.

## 3. Permissions

| Role | Blocked drawer | Inventory handoff | Return link | Deliver / resend |
| --- | --- | --- | --- | --- |
| super_admin | yes | link | yes | yes |
| order_manager | yes | handoff note (no `inventory:upload`) | — | yes |
| finance_viewer | yes (read-only) | handoff note | — | no |
| catalogue_manager | — | link | no (no `orders:read`) → note | no |

The server still enforces every route (`checkPermission`); the drawer only mirrors it.

## 4. Verification

`node docs/admin-3/tools/verify-phase03.mjs` — **31/31 checks passed**. It seeds a
synthetic product and three orders, drives the real handlers, then deletes them
(`docs/admin-3/tools/seed-phase03.ts --clean`).

Proven in the run:

- Dashboard: renamed queue, no old label, `เปิดรายการมา` wording, 5/5 rows with
  chevrons, blocked count 1 = destination rows 1.
- Blocked order `NK-P3-0001`: `ขาด 2`, handoff link with the exact variant, then
  inventory banner `ต้องใช้ 2 · พร้อมส่ง 0 · ขาด 2`; after two Quick Add records
  the same page reads `พร้อมส่ง 2 · พอส่งแล้ว`.
- Return link opens `NK-P3-0001`; the order reports `พอส่ง`.
- Delivery confirmation shows record, recipient and stock effect; confirming
  returned `{status:"completed",resumed:true,codesDelivered:2}` and the page said
  `ยืนยันสำเร็จ — ส่งโค้ดแล้ว 2 รายการ`.
- Delivery history shows the handover time and the close time, and states that
  resends are not stored.
- Resend confirmation shows the recipient and "no extra stock"; cancel closed it
  without a request.
- Empty state: the four work queues print their own reasons; the summary line
  admits the remaining low-stock work (real catalogue rows sit below the line).
- Tablet 834 with an expanded preference: rail 222 px, header controls present,
  0 px overflow. Phone 390 on dashboard and inventory: 0 px overflow.
- No page errors in any context.

Existing suites: `tsc` 0, eslint 0 on the changed files, vitest 67/67
(`admin-shell-geometry`, `design-token-gates`, `admin-drawer-a11y`,
`release-badge`, `dashboard-month-scope`, `admin-live-permissions`,
`admin-resend-email`, `admin-quick-actions`).

Screenshots in `docs/admin-3/evidence/phase-03/`:
`order-blocked-1440.png`, `inventory-handoff-1440.png`,
`delivery-confirm-1440.png`, `resend-confirm-1440.png`,
`dashboard-empty-1440.png`, `tablet-834-expanded-nav.png`.

## 5. Genuinely unavailable data

- Paid-at timestamp: still absent. Delivery-queue age is the order's creation and
  the wording now says so.
- Delivery deadline / SLA: absent. Nothing is marked overdue.
- Resend history: not stored. The panel says the system does not keep it.
- Reason a unit is not sellable (reserved / under check): not stored per unit. The
  order page shows need / sellable / short and no invented reason.

## 6. Commands

```
npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase03.ts          # seed
node docs/admin-3/tools/verify-phase03.mjs                                # 31/31
npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase03.ts --clean  # remove
```

The verification script seeds and cleans by itself; run `--clean` if a run is
interrupted. PIX-I05 stays off, wallet credit stays off, and no payment or
financial calculation was changed.
