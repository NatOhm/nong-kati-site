# Admin 3.0 — Phase 07 Final Transaction Safety Clearance

Date: 2026-12-12
Candidate under test: `ceae52f` (`fix(admin): make stock refresh and FAQ clearing deterministic`)
Environment: isolated local worktree `admin-3-foundation`, app `http://127.0.0.1:3103`,
MariaDB `nk-mariadb` `127.0.0.1:3307/nk_admin3`.
No production access, no Plesk, no deployment, no production database, no real customer data.

## Recommendation

**HOLD — narrowly scoped to wallet credit adjustments.**

Every other transaction-safety check passed on the real application and real database:
first delivery, payment resume, duplicate bank reference, and refund are single-winner,
single-allocation operations with one payment record, one verified-slip claim, one
StockMove and one refund row.

The one demonstrated gap is the admin wallet credit adjustment. It has **no idempotency
key**. Two identical concurrent submissions both commit, credit the wallet twice, and
write two ledger rows. The database cannot tell a double submission from two deliberate
adjustments. The audit `before/after` diffs also depend on interleaving and do not form a
serialized history of the wallet.

Closing that gap needs a stored idempotency key (a schema change). A database migration
was not authorized for this pass, so no correction was applied. If the owner formally
accepts a compensating operational control (one operator per adjustment, ledger checked
before any retry, duplicate reversible with a negative adjustment), the rest of the
candidate is GO-ready. Without that acceptance, the duplicate-credit path is a financial
write defect and blocks production release preparation.

## 1. What ran

| Suite | Command | Result |
| --- | --- | --- |
| Existing real-HTTP concurrency suite | `tests/admin-concurrency.test.ts` with `NK_TEST_BASE_URL` | **4 / 4 passed** |
| New real-HTTP financial concurrency suite | `tests/db/financial-concurrency.test.ts` | **7 / 7 passed** |
| Existing real-database payment suites | `payment-invariants`, `verified-slip-claim`, `slip-attempt-race` | **20 / 20 passed** |
| Five baseline unit failures | the four files that hold them | **same 5 failures**, unrelated to money paths |
| Typecheck | `npx tsc --noEmit` | **0 errors** |
| Lint (changed test) | `npx eslint tests/db/financial-concurrency.test.ts --max-warnings=0` | **0 warnings** |

Reproduce all of it with:

```bash
node docs/admin-3/tools/verify-transaction-safety.mjs
```

The existing suite has a 10 s `beforeAll` hook and a cold Next.js dev server compiles the
auth routes on first hit. The first attempt timed out in that hook only; after warming the
two auth routes and passing `--hookTimeout=180000`, all four auth checks passed. That is a
harness budget issue, not an application failure.

One harness change was needed: the login route limits 30 requests per client IP per
30 minutes, and repeated acceptance runs exhausted that bucket. Each run now presents a
per-run synthetic client address in `X-Forwarded-For` (both suites state this in a
comment). The limiter still counts every request; only the bucket is isolated so a rerun
does not wait 18 minutes.

## 2. Concurrency verification results

All numbers below are read back from MariaDB after the requests finished, not taken from
HTTP responses alone.

### 2.1 First delivery — six simultaneous confirmations of one order

Six `POST /api/v1/admin/orders/:id/verify-payment` with the **same bank reference**, one
order for quantity 2, stock 3, five available codes.

- HTTP: **1 × 200, 5 × 409**.
- Order: `completed` once.
- Inventory: exactly **2 codes delivered**, 3 still available, variant stock **3 → 1**.
- Stock ledger: exactly **one** `sale` StockMove with delta `-2`.
- Payments: **one** PaymentAttempt, `succeeded`, carrying the reference.
- Verified-slip claim: **one** row for the reference.
- Audit: **one** `order.payment_verified` row.

### 2.2 First delivery — six simultaneous confirmations with six different references

Same shape, six distinct references (the lost-response retry pattern where the operator
retypes a reference):

- HTTP: **1 × 200, 5 × 409**.
- Exactly one delivered code, one PaymentAttempt, one claim among the six references,
  one audit row.

### 2.3 Payment resume after restock — six simultaneous resumes

The first confirmation parked the paid order in `pending_manual_fulfilment` because stock
was zero. One code was added, then six concurrent resumes were sent with no body.

- First confirmation: 200, `pending_manual_fulfilment`, reference recorded.
- Resumes: **1 × 200, 5 refused** (409 `ALREADY_CONFIRMED` or 422 where the loser saw the
  order already completed and was asked for a new reference).
- Exactly **one delivered code**, **one** PaymentAttempt, **one** claim, stock back to 0.
- Audit: two rows total — the deferred confirmation and **exactly one** `resumed: true` row.

### 2.4 One bank reference on two different orders, raced

- HTTP: **1 × 200, 1 × 409 `BANK_REF_ALREADY_USED`**.
- Winner: `completed`, one attempt with the reference, one claim.
- Loser: stays `pending_payment`, **zero** gift codes allocated.
- No transfer settled two orders.

### 2.5 Refund — five simultaneous submissions

Five concurrent `POST /api/v1/admin/orders/:id/refund` with `refundToCredit: true`, amount
equal to the order total, on a completed order with one delivered code.

- HTTP: **1 × 200, 4 × 409**.
- **One** Refund row.
- Wallet credited **once** (balance equals the refund amount).
- **One** `refund_credit` ledger row.
- Delivered code `voided`.
- Order `refunded`.

### 2.6 Wallet credit adjustment — measured, not assumed

Two identical concurrent `PATCH /api/v1/admin/customers/:id`
(`action: 'credit'`, `amountThb: 100`, same note):

- HTTP: **200 and 200**.
- Final balance: **200**.
- Ledger: **two** `admin_credit` rows of 100.
- Audit: **two** `customer_wallet_adjusted` rows.
- Audit diffs are interleaving-dependent (0→100 / 0→100, or 0→100 / 100→200, or
  0→100 / 0→200 across runs). They are not a serialized history of the wallet.

Five concurrent **distinct** adjustments (10, 11, 12, 13, 14) all commit with no lost
update: final balance **60**, five ledger rows. Increment atomicity is correct. The defect
is duplicate submission, not a lost update.

## 3. Credit-adjustment risk assessment

### Double-click submission

The UI has a real confirmation dialog. It shows the customer, action, amount, current
balance, expected balance, reason and consequences, and the confirm button is disabled
while `busy`. React flushes the state update at the end of the first discrete click, so a
second click normally lands on a disabled button. Client-side double-click is therefore
largely mitigated, but it is a UI control, not a server guarantee.

### Concurrent requests

**Not prevented.** Two servers, two tabs, two operators, or a client that bypasses the
button all commit. Each gets 200, each increments the balance, each writes a ledger row
and an audit row. This is demonstrated by test 2.6.

### Network failure followed by retry

**Not safe.** There is no automatic POST retry, but a lost or timed-out response leaves the
operator with no success message while the transaction may already have committed. A
manual retry then applies the amount again. Nothing in the request identifies the retry as
the same intent.

### Repeated intentional adjustments

Must keep working. Two deliberate +100 credits are legitimate. This is why the fix cannot
deduplicate by customer, amount or note: it must use a client-generated idempotency key
that is new for each intentional submission and reused only for retries of that submission.

### Existing confirmation and audit behaviour

- Confirmation: present and specific (customer, amount, before/after, reason). It reduces
  accidental single submissions.
- Ledger: complete. Every committed adjustment appears as a `TopUpLog` `admin_credit` row.
- Audit: every adjustment writes a row inside the balance transaction. Under concurrency
  the recorded `before/after` pairs can overlap or double-count, so the audit row proves
  "this actor applied this amount" but is **not** a reconcilable wallet history.
- Reversal: a duplicate is recoverable with a negative adjustment, and the duplicate is
  visible in the ledger, but detection depends on a human reading it.

### Scope of the remedy

A nullable unique `idempotencyKey` on the credit ledger row (or a small dedicated
adjustment-request table), a client-generated key held for the lifetime of one confirmed
submission, a pre-check plus the unique index inside the existing transaction, and the
same treatment for a lost-response retry. That is a migration and a small server/client
change. It was **not** implemented because a database migration was not authorized.

## 4. Baseline regression failures

The same five tests fail before and after this work. None exercises a money, stock,
payment or transaction path:

1. `tests/admin-operational-surface.test.tsx` — resend-flow test expects the old
   `ส่งโค้ดอีกครั้ง` copy and the old refund-form shape.
2. `tests/admin-operational-surface.test.tsx` — refund draft submits a shape the current
   workspace no longer renders (test drift, not the refund endpoint).
3. `tests/colour-utilities-resolve.test.ts` CU1 — dead colour utility classes in
   `Admin3Sidebar.tsx` / `shared.tsx`.
4. `tests/order-status-labels.test.ts` G1 — some management pages still declare inline
   Thai status labels (tickets and marketing).
5. `tests/typography-integration.test.ts` — approved hero copy drift in the storefront.

They are presentation or test-drift issues. The refund endpoint's real concurrency
behaviour is covered by test 2.5 above, which passed.

## 5. Limitations

- Local admin endpoints only. No gateway webhook, no SlipOK provider call, no production
  payment provider. The claims tested are the database and transaction claims those routes
  make.
- Automatic wallet credit remains **OFF**. PIX-I05 remains **disabled**.
- No migration, no deployment, no storefront change, no Living Hero work.
- A true multi-process, multi-server race was not reproduced; six concurrent HTTP requests
  through one Next.js process with a real MariaDB and serializable transactions is what
  was executed. The database constraints and conditional writes are the same ones a second
  server would meet.
- The credit-adjustment finding is measured on the current endpoint contract. If the
  contract changes, the pinning test in `tests/db/financial-concurrency.test.ts` fails on
  purpose and this report must move with it.

## 6. Fixtures and owner environment

- Every fixture carries a per-run suffix: category, product, variant, gift codes, customer,
  order, item and bank references.
- The suite deletes its own rows in dependency order after the run, including gift codes,
  stock moves, payment attempts, refunds, ledger rows, claims, outbox rows and its audit
  rows created after the run started.
- Seeded owner-acceptance rows (`NK-P3-*`, `NK-QV-*`, `NK-P5-*`, tickets, promotion,
  coupon) are never selected or modified.
- The owner's synthetic accounts are used only to obtain a bearer token through the normal
  password + TOTP flow.
