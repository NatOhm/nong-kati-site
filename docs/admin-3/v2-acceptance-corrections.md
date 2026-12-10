# Admin 3.0 — V2 acceptance corrections carried into Phase 02

The V2 study completed 9 of 12 tasks independently and 3 with difficulty.
Phase 01 does not implement the workspace bodies, so each correction below is
recorded with (a) what the shell or component contract now enforces and (b)
what the workspace implementation must still do. Nothing here is claimed as
fixed by Phase 01 alone.

## 1. Operational queues — age is not a deadline

**Observed:** a queue row showed "3 days" next to an order whose promised
delivery was today, so the operator read the row backwards.

**Phase 01 contract:** `Admin3QueueItem` takes `waitingSince` and `dueAt` as
separate inputs. It derives and labels them differently:

- `รอมา 3 วัน` — time since `waitingSince`, computed at render, ticking each
  minute;
- `กำหนดส่ง 12 ธ.ค. 14:30` — the known deadline, marked as overdue only when it
  actually passed;
- `ไม่มีกำหนดส่ง` — shown when no deadline exists, instead of guessing one.

Age is never passed in as a string, so it cannot go stale in a cached row.

**Phase 02 must:** feed real timestamps, and state the source of the deadline
(order promise vs internal target) in the workspace UI.

## 2. Inventory — workspace vs variant action

**Observed:** staff could not tell whether "สต๊อก" meant the inventory
workspace or the code list of one variant, and an empty filtered list looked
like an empty shop.

**Phase 01 contract:**

- the workspace is named **สินค้าและคลัง**, and its destination is **คลังสินค้า**;
  per-variant stock stays an action inside a product or variant row, not a
  menu destination;
- `Admin3EmptyState` takes `filtered` and says the difference in plain Thai:
  "ยังไม่มี…" versus "ไม่พบ…ที่ตรงกับตัวกรอง — ข้อมูลอาจมีอยู่ แต่ถูกตัวกรองซ่อนไว้";
- `Admin3FilterBar` always offers a visible reset when a filter is active.

**Phase 02 must:** label every stock control with its scope ("สินค้านี้",
"ตัวเลือกนี้") and never reuse the word for two scopes on one screen.

## 3. Delivery history — allocation is not delivery

**Observed:** a row that had allocated a product code read as if the email had
been delivered.

**Phase 01 contract:** no component merges the two facts. A delivery surface
must show, per attempt: recipient, channel, timestamp and the actual outcome
(sent / failed / not attempted). `Admin3DataTable` + `Admin3Status` are the
only rendering path; there is no "delivered" badge that can be driven by an
allocation event.

**Phase 02 must:** build the history view on `EmailOutbox` outcomes, and show
product allocation as its own column with its own timestamp. If an outcome is
unknown, the cell says unknown — it does not inherit a green status from
allocation.

## 4. Financial reporting — slip-pending value is not revenue

**Observed:** the prototype's sales figure included the value of orders still
waiting for slip review, so unverified money read as revenue.

**Phase 01 contract:** `Admin3Metric` accepts `provenance`
(`confirmed` / `pending` / `estimated` / `manual`) and a `caveat`. When
provenance is not `confirmed` the figure prints its state under the value, and
the definition sits behind a disclosure. A number cannot be rendered without
saying where it came from.

**Phase 02 must:** not change any existing calculation. The current Build 749
reports and protections stay as they are until the owner sets a revenue policy.
The policy needs two decisions before code:

1. which order states count as confirmed revenue (paid + fulfilled only?);
2. how a refunded order reverses out of the period.

Until both are written down, the report keeps its present definition and the
pending amount is labelled as pending, next to — never inside — the confirmed
figure. Transaction-level evidence is linked only for users who hold
`orders:read:full`.

## 5. Refund and permissions

**Observed:** staff could not tell what a refund would do to customer credit,
stock and an already-delivered code, and did not know which roles may refund.

**Phase 01 contract:**

- `Admin3ConfirmDialog` requires the target record and a consequence list
  before the confirm button, with cancel first in the DOM;
- `Admin3PermissionNote` / `rolesForPermission()` read `ROLE_PERMISSIONS`, so the
  note cannot drift from the server check: only `super_admin` and
  `order_manager` hold `orders:refund`;
- `Admin3Gate` renders the reason instead of a dead button.

**Phase 02 must:** list the real consequences from a read-only server preview —
wallet credit reversal, stock return, code revocation and whether the
already-sent delivery can be recalled. Do not invent an effect the backend
cannot perform, and do not wire a new financial operation to demonstrate the
dialog.

## 6. Standing rule

Hidden navigation is never an authorization boundary. Every correction above
assumes the server keeps enforcing `ROUTE_PERMISSIONS` through
`checkPermission`; the menu only decides what is offered.
