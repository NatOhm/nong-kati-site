# Admin 3.0 — Phase 05: finance, customers, wallet and support

Branch `feature/admin-3.0-foundation`, from `e7aab08` (Phase 04 accepted).
Local only: no production access, no Plesk, no deployment, no migration, no
payment-provider call, no customer email. Every figure comes from the existing
Build 749 services; no financial calculation was moved or rewritten.

## 1. Finance workspace — `/management/finance`

New destination in the การเงิน workspace (`reports:read`), using:

- `GET /api/v1/admin/finance/ledger?range=` (new, read-only) — rows plus the
  existing `summarizeRange` summary for the same Bangkok-time window;
- `GET /api/v1/admin/ops/queues` — operational counts only, never date-scoped.

Three principal sections, in the approved V2 order:

| Section | Figures | Honesty rule |
| --- | --- | --- |
| ยอดขายสินค้า | confirmed sales, unverified order value, slip-pending value | Pending value sits **beside** confirmed sales, never inside it |
| เงินเข้าที่ตรวจสอบได้ | evidence-backed incoming money, provider payments, verified wallet deposits, unverified deposits, admin credit, refund credit, wallet spending | Wallet spending is a debit; it is shown and never added to incoming money |
| กำไรขั้นต้นและความครอบคลุมข้อมูลต้นทุน | calculable gross profit, known-cost revenue, unknown-cost revenue, recorded cost, coverage % | Never called net profit; payment fees are stated as unavailable |

A fourth block is the transaction ledger, a fifth lists the exceptions that
already have an owner, and the last states which roles may act.

### Build 749 classifications preserved

`src/lib/reports/financials.ts` now exposes ONE `classifyOrderPayment()` used by
both the summary and the ledger, so a row and a total cannot disagree:

| Class | Rule | Counted as |
| --- | --- | --- |
| external | a `PaymentAttempt` that succeeded with a provider gateway | verified external money |
| wallet | `paymentMethod = wallet` | sales, **not** new incoming cash |
| manual_claim | only a `manual` attempt (staff typed a reference) | unverified sales |
| unclassified | no attempt at all (legacy) | unverified sales |
| complimentary | total ≤ 0 | never sales revenue |
| deposit / deposit_unverified | completed top-up with / without provider evidence | money in; unverified is reported separately |
| deposit_pending | top-up not reviewed | never money in |
| admin_credit / refund_credit | staff-granted / returned credit | not customer money |
| refund_record | the `Refund` row | money returned, not income |
| slip_pending | order with a slip image still `pending_payment`/`expired` | **never revenue** |

The legacy `walletDeposits` figure includes deposits with no evidence; the page
therefore shows verified deposits as `walletDeposits − walletDepositsUnverified`
and prints the raw total (`totalIncomingCash`) beside it, so no number is hidden
and none is overstated. This is display arithmetic on two published figures,
stated on screen; the underlying service is unchanged.

### Slip-pending ambiguity

Investigated and kept as a **policy gap, not a calculation change**. Revenue is
recognised only from `payment_confirmed`/`code_delivered`/`completed`. An order
with an uploaded slip stays `pending_payment` until an administrator confirms,
so:

- the ledger returns it as `slip_pending` with count and value;
- the page labels it "ยังไม่นับเป็นรายได้" and links to `/management/orders?queue=slip`;
- it is never added to confirmed sales. No new revenue rule was invented.

### Drill-down provenance

Every row carries date (Bangkok time), related order/top-up reference, amount,
payment method, verification state, evidence and the table it came from
(`Order + PaymentAttempt`, `TopUpLog`, `Refund`, `Order.slipImageUrl`). The page
compares its row totals with the summary totals per class and says whether they
match; it never adjusts either side.

## 2. Exceptions and reconciliation

`/management/reconciliation` keeps every action and handler. A new
"ประเภทรายการและความหมาย" panel distinguishes: awaiting verification, verified,
unverified historical rows, money received with incomplete fulfilment, refund
credit and failed fulfilment — each linking to the page that already owns it.
The panel states that no automatic bank reconciliation or daily close exists,
because the backend has neither.

## 3. Customer workspace — `/management/customers`

Master–detail over the existing endpoints plus one read-only addition,
`GET /api/v1/admin/customers/:id/ledger` (`customers:read`): wallet balance,
top-ups with verification state, refunds with wallet-vs-bank labelling and
voided-code count, and support conversations. It returns no email.

The detail drawer shows account status, tier, wallet balance, money history,
refund history, purchase history and related conversations, with links to the
order and the conversation. PII masking stays server-side (`customers:read:full`);
block and tier controls remain `customers:block` / `customers:write`.

## 4. Wallet and refund operations

- Credit adjustments now open `Admin3ConfirmDialog` with customer, signed
  amount, current balance, expected balance, reason and consequences (TopUpLog
  `admin_credit` + audit, email attempt, no stock/order effect, insufficient
  balance warning). The handler is unchanged.
- The order drawer's refund form now confirms first, naming the order, amount,
  method, reason, resulting status, code-void effect, the fact that delivery
  cannot be recalled, that stock is not returned, and that `Refund.orderId`
  prevents a second refund.
- Wallet refunds and bank refunds are labelled separately. Automatic wallet
  credit stays OFF; no new financial operation was added.
- Dialog stacking fixed: `Admin3ConfirmDialog` now sits above the shared Drawer
  (`z-100` vs `z-90`) — previously a confirmation opened inside a drawer could
  not be clicked.

## 5. Support workspace — `/management/tickets`

- Unread and unanswered are separate indicators: unread = a customer message
  nobody opened; unanswered = no staff reply yet.
- `GET /api/v1/admin/tickets/:id` now also returns up to five orders **only**
  when the ticket carries `customerId` and the caller holds `orders:read`. A
  guest ticket gets none, with the reason printed.
- An order opened from a conversation carries `?from=ticket&ticket=<id>` and
  shows "กลับไปยังบทสนทนา"; returning reopens the same conversation.
- Replies, close and reopen use the existing PATCH handler. Verified with one
  synthetic reply (2 messages after reply, API 200).

## 6. Permissions

`GET /api/v1/admin/finance/ledger` = `reports:read`;
`GET /api/v1/admin/customers/:id/ledger` = `customers:read`. Both were added to
`ROUTE_PERMISSIONS` and the authz matrix. No permission was weakened.

Verified with the synthetic finance viewer (`finance_viewer`):

| Action | Result |
| --- | --- |
| open `/management/finance` and read the ledger | 200 |
| credit adjustment `PATCH /customers/:id` | **403** |
| refund `POST /orders/:id/refund` | **403** |

The page also prints who holds `reports:read`, `orders:refund`,
`customers:write` and `tickets:read`, so a restriction is explained instead of
shown as a dead button.

## 7. Local verification

`node docs/admin-3/tools/verify-phase05.mjs` — **51/51 checks passed** against
`nk-mariadb` with synthetic rows only (seeded and deleted by the script).

Proven: confirmed ฿600 vs unverified ฿200 vs slip-pending ฿150 stay distinct;
incoming money is ฿800 evidence-backed (raw service total ฿920, including ฿120
without evidence) and wallet spending (฿100) is not added; verified deposits
฿500; gross profit ฿280 from cost snapshots with 67% coverage and ฿200 unknown
cost revenue; custom historical range returns zero consistently; drill-down
totals equal the summary per class; the page total equals the existing dashboard
total; credit adjustment changes only the target customer (฿500 → ฿550) and is
recorded once; a second refund returns 409 `ALREADY_REFUNDED`; the conversation
keeps order context both ways and a reply is stored; the viewer is refused both
financial adjustments; no page errors; 0 px overflow at 834 px for finance and
customers.

Existing suites: `tsc` 0, eslint 0 on changed files, vitest **143/143**
(`admin-3-workspaces`, `admin-nav-sections`, `admin-authz-matrix`,
`admin-list-surface`, `admin-topup-review`, `admin-refund`, `admin-drawer-a11y`,
`admin-shell-geometry`, `admin-live-permissions`, `admin-quick-actions`).

`verify-phase03.mjs` passed **31/31** on its final run. Two earlier runs hit the
known intermittent stock-refresh check (the inventory handoff banner still read
"พร้อมส่ง 0" immediately after two Quick Add records); it did not reproduce on
re-run. No Phase 05 file is on that path.

Screenshots in `docs/admin-3/evidence/phase-05/`:
`finance-1440.png`, `finance-834.png`, `customer-1440.png`, `customer-834.png`,
`customer-credit-confirm-1440.png`, `ticket-1440.png`,
`refund-confirm-1440.png`.

## 8. Remaining backend limitations (stated, not fabricated)

- No paid-at timestamp; age uses the order/slip/message clock.
- No delivery deadline or SLA.
- Payment-gateway fees are not stored; profit excludes them.
- Refund procurement-cost recovery is not derivable.
- No automatic bank reconciliation, no daily close, no bank statement import.
- A delivered digital code cannot be recalled; voiding only changes our record.
- Refund does not return stock.
- Top-up approval requires a bank reference when the row has none.
- Resend history is not stored.
- No reliable order link on a guest ticket (no `customerId`).

## 9. Commands

```
npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase05.ts          # seed
node docs/admin-3/tools/verify-phase05.mjs                                # 51/51
npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase05.ts --clean  # remove
node docs/admin-3/tools/verify-phase03.mjs                                # regression
```

`docs/admin-3/database-architecture.md` remains untouched and untracked.
