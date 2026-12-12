# Wallet credit adjustments — implementation and verification

Status: **implemented and verified on the isolated local app + MariaDB.
Production migration and deployment are not authorized and were not performed.**

Parent candidate: `801202b` (`feature/admin-3.0-foundation`).
Proposal: `docs/admin-3/phase-07-credit-idempotency-proposal.md`.

## 1. Migration verification

Migration: `20261212090000_wallet_adjustment_idempotency`
Applied by `npx prisma migrate deploy` to `mysql://…127.0.0.1:3307/nk_admin3`
only. Record in `_prisma_migrations`: `finished_at = 2026-12-12 10:06:54.748`,
`rolled_back_at = NULL`.

Before → after, same database:

| Check | Before | After |
| --- | --- | --- |
| `TopUpLog` rows | 5 | 5 |
| `TopUpLog.amountThb` sum | 780.00 | 780.00 |
| `AuditLog` rows | 79 | 79 |
| `Customer` rows | 4 | 4 |
| `Customer.walletBalanceThb` sum | 600.00 | 600.00 |
| `TopUpLog` rows with a key | 0 | 0 |

A row-level dump of every `TopUpLog`, `Customer` and `AuditLog` row was taken
before and after the migration; `diff` reported no changes. No backfill ran. No
row was deleted or rewritten.

Schema after:

```
idempotencyKey         varchar(191) NULL UNIQUE (TopUpLog_idempotencyKey_key)
idempotencyFingerprint varchar(64)  NULL
```

Non-adjustment ledger rows (top-up, refund credit, wallet spend) keep both
columns `NULL`; the unique index accepts any number of `NULL`s. The existing
payment/refund suites still pass, so those writers are unaffected.

Prisma client: regenerated with `npx prisma generate`; the generated DMMF
exposes `TopUpLog.idempotencyKey` and `TopUpLog.idempotencyFingerprint`, and
`npx prisma migrate status` answers `Database schema is up to date!`.

## 2. Implementation summary

- **Key.** `PATCH /api/v1/admin/customers/:id` with `action: 'credit'` now
  requires `idempotencyKey` (8–191 chars, `[A-Za-z0-9._:-]+`). Missing or
  malformed → `400`. The browser creates a UUID per confirmed submission.
- **Fingerprint.** SHA-256 over the operation (`wallet_credit_adjustment`),
  target customer, signed amount with 2 decimals, reason, and administrator id.
  Any difference on replay → `409 IDEMPOTENCY_KEY_REUSED`, nothing written.
- **Replay.** A committed key returns the stored amount and the current wallet
  balance with `replayed: true`. No second balance move, ledger row, audit row,
  email or notification.
- **Serialization.** The transaction locks the customer row
  (`SELECT … FOR UPDATE`), re-checks the key under the lock, computes
  `after = before + amount`, and writes that exact value. Balance, ledger and
  audit commit together.
- **Cross-customer race.** Two customers, one key: the unique index picks one
  winner; the loser's transaction rolls back. It is then answered as a replay
  (same fingerprint) or `409` (different fingerprint).
- **Authorization.** The route checks token and `customers:write` before the
  function runs, so an anonymous or read-only request never receives a replay.
- **Browser.** The key lives in a ref while the result is unknown. A timeout,
  lost response or network failure shows a retry message and keeps the dialog
  and the key. Editing the amount or reason, switching customer, or a successful
  submission clears it, so a changed request is a new submission.
- A stale success-notice bug was fixed: the drawer refresh used to erase the
  outcome message; it is now shown after the refresh.

## 3. Real HTTP concurrency results

`node docs/admin-3/tools/verify-transaction-safety.mjs` → exit 0:

- `tests/admin-concurrency.test.ts`: **4/4** (session refresh, lockout).
- `tests/db/financial-concurrency.test.ts`: **12/12**, including:

| Check | Result |
| --- | --- |
| 6 simultaneous identical credit submissions, one key | all 200; exactly 1 applied, 5 replays; balance 100; 1 ledger; 1 audit (0 → 100) |
| Retry of a committed key | 200 `replayed:true`; balance 75.50; 1 ledger; 1 audit |
| 5 distinct keys, concurrent | all applied; balance 60; 5 ledger rows; audit chain 0→10→21→33→46→60 |
| Same key, different amount / reason | 409 `IDEMPOTENCY_KEY_REUSED`; balance unchanged; 1 ledger |
| Same key, different customer / administrator | 409 both; other customer has 0 balance and no row; original balance 100 |
| Overdraft | 400 `INSUFFICIENT_BALANCE`; 0 ledger; 0 audit |
| One key on two customers raced | 1 winner, 1 × 409; total balance is one amount; loser has 0 balance, 0 ledger, 0 audit |
| No token / `finance_viewer` | 401 / 403; balance 0; 0 ledger; 0 audit |

Payment and refund protections in the same file also pass: first delivery
(6 ways, same and different refs), payment resume, one reference on two orders,
five concurrent refunds (one row, one wallet credit, code voided).

## 4. Browser retry verification

`node docs/admin-3/tools/verify-credit-browser.mjs` → **15/15**, real Chromium,
real login, real drawer and confirmation dialog, real MariaDB.

The first credit PATCH was allowed to reach the server and commit, then its
response was destroyed (`route.fetch()` → `route.abort('failed')`). The browser
showed `ผลลัพธ์ยังไม่แน่ชัด` and kept the dialog. Pressing the same confirm
button again:

- both PATCH bodies carried the **same** key (`d75577fb-…`);
- the stored ledger key equals that key;
- balance stayed `33.25`, one ledger row, one audit row;
- audit pair `0 → 33.25`;
- the retry message said the submission was already saved and no credit was
  added;
- a later separate adjustment (฿5) used a **different** key, balance `38.25`,
  two ledger rows.

## 5. Reconciliation evidence

- Sequential distinct adjustments: the audit pairs form one chain; each `after`
  equals the next `before`; the first starts at 0; the last equals the final
  balance; the ledger sum equals the balance change.
- Concurrent duplicate: one audit pair, one ledger row, one balance delta.
- Browser replay: one audit pair, one ledger row, one key.
- Failed transactions: no balance change, no ledger row, no audit row.

## 6. Regression checks

- `npx tsc --noEmit` → 0.
- `npx eslint` on the changed source, test and tool files → 0.
- `tests/credit-adjustment-email.test.ts` → **7/7** (E1–E6: email on credit
  and debit, mail failure, refusal, missing key, replay sends no second email
  and writes no second of anything).
- `tests/admin-authz-matrix.test.ts` + `tests/audit-atomicity.test.ts` →
  **19/19**.
- `prisma migrate status` → up to date.
- Known baseline failures from `801202b` (two `admin-operational-surface`
  tests, `colour-utilities-resolve` CU1, `order-status-labels` G1,
  `typography-integration` hero copy) are unrelated and were not re-run as
  pass criteria.

## 7. Rollback rule

Application rollback must keep the columns, fingerprint values and unique
index. The old build ignores them and writes `NULL`. Wallet credit adjustments
must be suspended for the whole rollback window because the old endpoint can
duplicate again. Dropping the schema objects is a separate destructive decision
that needs explicit authorization and deletes the idempotency history; it is
never part of an app rollback.

## 8. Environment note

Docker Desktop had stopped completely (no engine, `nk-mariadb` not running, dev
server not listening) before this pass. It was started again, `nk-mariadb` was
started, the dev server was restarted, and owner login was re-verified. The
owner fixtures (`NK-P3-*`, `NK-QV-*`, `NK-P5-*`) are untouched. Automated suites
send a per-run `X-Forwarded-For`, so they do not consume the owner browser's
login bucket. Temporary test customers, ledger rows, audit rows and the cloned
administrator were removed; the database has 5 top-up rows and 4 customers
again.

## 9. Recommendation

**GO for production release preparation**, limited to this correction. All ten
required acceptance points were observed on the isolated environment. Production
migration and deployment still need separate authorization.
