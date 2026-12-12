# Wallet credit adjustment — idempotency correction proposal

Status: **proposal only. No schema change and no code change yet.**
Waiting for explicit owner authorization to implement the migration.

## 1. Defect being corrected

`PATCH /api/v1/admin/customers/:id` with `{action: 'credit', amountThb, note}` has no
server-side request identity. Measured on `801202b` against the real app and MariaDB:

- Two identical concurrent requests both return 200; the wallet is credited twice and two
  `TopUpLog` `admin_credit` rows are written.
- A lost response followed by a manual retry has the same effect.
- The audit `before/after` pairs depend on interleaving (0→100 and 0→100, or 0→100 and
  100→200, or 0→100 and 0→200), so they are not a serialized wallet history.

The balance increment itself is atomic; the defect is duplicate application, not a lost
update. Five distinct concurrent adjustments applied exactly.

## 2. Design

One idempotency key per **confirmed submission**. The browser creates it when the operator
opens the confirmation dialog and keeps it until that submission succeeds or is cancelled.
A retry after a lost response reuses the key. A new intentional adjustment gets a new key,
so separate deliberate credits still apply.

The key lives on the ledger row it produced. No second idempotency table is needed.

### 2.1 Schema change (exact)

Add two nullable columns to `TopUpLog` in `prisma/schema.prisma`:

```prisma
model TopUpLog {
  // …existing fields unchanged…

  // Wallet adjustment idempotency (admin credit only). NULL for every other
  // ledger row: top-ups, refunds and wallet spends keep their current shape.
  // A key is one confirmed admin submission; a retry reuses it and replays the
  // stored result instead of moving money again.
  idempotencyKey         String? @unique @db.VarChar(191)
  // SHA-256 of the request details that key was first used with. A retry with
  // a different customer, amount, note or actor is refused, never replayed.
  idempotencyFingerprint String? @db.VarChar(64)

  // …existing relations and indexes unchanged…
}
```

### 2.2 Migration (exact, MySQL/MariaDB)

Folder: `prisma/migrations/20261212090000_wallet_adjustment_idempotency/migration.sql`

```sql
-- Admin wallet adjustments become idempotent per confirmed submission.
-- Nullable + unique: existing rows (and every non-adjustment ledger row) keep
-- NULL, and MariaDB permits many NULLs in a unique index.
ALTER TABLE `TopUpLog`
  ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
  ADD COLUMN `idempotencyFingerprint` VARCHAR(64) NULL;

CREATE UNIQUE INDEX `TopUpLog_idempotencyKey_key`
  ON `TopUpLog` (`idempotencyKey`);
```

If the production table is large enough that an online index build matters, run the two
statements separately with `ALGORITHM=INPLACE, LOCK=NONE` on the index; do not add that
option unless the engine accepts it in a dry run.

### 2.3 Server flow (`adminAdjustCustomerCredit`)

Input adds `idempotencyKey: string`. Validation: trimmed, 8–191 characters,
`[A-Za-z0-9._:-]+`; otherwise `400 IDEMPOTENCY_KEY_REQUIRED` / `400
IDEMPOTENCY_KEY_INVALID`.

Fingerprint:

```
sha256(JSON.stringify({
  customerId,
  amountThb: amount2.toFixed(2),
  note: trimmedNote || null,      // same 200-char cap as reference
  actorId: adminId,
}))
```

Transaction, in this order:

1. Read `TopUpLog` by `idempotencyKey`.
   - Found and fingerprint matches → replay: return success with the stored amount and
     current wallet balance, `replayed: true`. No balance move, no ledger row, no audit row.
   - Found and fingerprint differs → `409 IDEMPOTENCY_KEY_REUSED`. Nothing is written.
2. Lock the customer row: `SELECT walletBalanceThb FROM Customer WHERE id = ? FOR UPDATE`.
   This serializes every adjustment for that customer, so the recorded before/after cannot
   interleave.
3. Re-read the key inside the lock. A same-key request that waited on this lock now sees
   the committed row and replays (or is refused) instead of writing.
4. `after = round(before + amount2)`. If `after < 0` → `INSUFFICIENT_BALANCE` (same rule as
   today, now decided under the lock). Write the balance with an explicit value, not an
   increment, so the audit pair is exact.
5. Insert the `TopUpLog` row with `method: 'admin_credit'`, the note as `reference`, and
   both idempotency columns.
6. Write the audit row (tx-bound) with `before = locked balance`, `after = new balance`.
7. Commit.

Unique-index backstop: two requests with the same key on **different** customers both pass
step 1 (neither row is committed). One insert wins; the loser gets `P2002`. Catch it,
roll back, read the key in a fresh transaction, and apply the same replay/`409` rule. This
is the only path the row lock cannot serialize, and the unique index decides it.

Error map (unchanged unless listed): `CUSTOMER_NOT_FOUND` 404, `INSUFFICIENT_BALANCE` 400,
`INVALID_AMOUNT` / `AMOUNT_TOO_LARGE` 400, plus the three idempotency codes above.

### 2.4 Client flow (`src/app/management/customers/page.tsx`)

- On **ตรวจสอบก่อนบันทึก**, if the draft has no key, generate `crypto.randomUUID()` and
  store it in a ref alongside the amount/note it belongs to.
- Send it as `idempotencyKey` in the PATCH body.
- On success or cancel, clear the key. On any error (including a network failure), keep it,
  so the retry replays.
- If the operator edits the amount or note after an error, clear the key: that is a new
  submission, not a retry.
- The busy state and confirmation dialog stay as they are.

### 2.5 Rejected alternatives

- Deduplicate by customer + amount + note: blocks two legitimate identical adjustments.
- Reuse `TopUpLog.reference`: it is the human note and is not unique.
- Reuse `VerifiedSlipClaim`: it is the bank-transfer claim table and would mix two money
  domains.
- In-memory key cache: lost on restart, no protection across processes.
- Application-level advisory lock only: does not survive a crash between balance and ledger.

## 3. Migration impact

- Table: `TopUpLog`. Local isolated database: **5 rows**; `Customer`: 4 rows. Production is
  small enough that the index build is effectively instant, but measure before the window.
- Two nullable columns and one unique index. No backfill, no data rewrite, no row deleted.
- Existing rows and every non-adjustment ledger row hold `idempotencyKey = NULL`. MariaDB
  allows many NULLs in a unique index, so there is no collision.
- Write lock: adding the columns is metadata-only on MariaDB 10.11; the unique index build
  reads the table and blocks writes briefly. Plan it in the same low-traffic window as the
  app deploy.
- Storage: about 191 + 64 bytes per adjustment row, plus index overhead.

## 4. Backward compatibility

- Database: old application code ignores both columns and keeps inserting NULL. The
  migration is safe to apply **before** the new app.
- API: this is a contract change. A credit request without `idempotencyKey` now answers
  `400 IDEMPOTENCY_KEY_REQUIRED` instead of moving money. The only in-repo caller is the
  management customer page, updated in the same release. No external integration is known.
  If one exists, it must generate one key per submission and reuse it on retry.
- Responses gain `replayed?: boolean`; existing fields keep their names and types.
- Non-credit ledger writes (top-up, refund credit, wallet spend) do not change.

Deploy order: migrate → deploy app. Reversing that order gives a 500 on credit until the
migration lands; it does not corrupt money.

## 5. Rollback (owner correction applied)

An application rollback must **not** remove the idempotency columns or the unique index.
They are historical records of which submission produced each ledger row; keep them.

1. Deploy the previous app build (or revert the commit). The old code ignores both columns
   and keeps writing `NULL`, so the migration stays in place and no schema step is needed.
2. **Suspend wallet credit adjustments for the whole rollback window.** The old endpoint has
   no key, so a double-click or a lost-response retry can credit twice again. Do not let
   operators use the credit form until the corrected build is restored.
3. Keep the unique index. It still prevents two rows with the same key, even while old code
   writes `NULL` keys.

Dropping the index or the columns is a separate, destructive schema decision. It is **not**
part of an application rollback, needs explicit owner authorization, and deletes the
idempotency history. Never drop them while any build that sends keys is running: its inserts
would fail. If the columns are ever dropped, export the keys first, deploy the old app, and
record that credit double-submit protection is gone until the corrected build returns.

There is no automatic down-migration.

## 6. Acceptance tests (to run only after authorization and implementation)

Extend `tests/db/financial-concurrency.test.ts` and add a focused unit suite:

1. **Concurrent identical submissions apply once.** Five concurrent PATCHes with one key →
   one success, four replays or one 200 plus four 200 `replayed:true` (or `409` for the
   unique-index loser), final balance +100, one ledger row, one audit row.
2. **Retry after a lost response applies no additional credit.** Send the same key again
   after commit → 200 `replayed:true`, balance unchanged, no new ledger or audit row.
3. **Distinct intentional submissions apply correctly.** Five different keys, distinct
   amounts → balance equals the sum, five ledger rows.
4. **Reusing a key with different details is rejected.** Same key with a different amount,
   customer or note → `409 IDEMPOTENCY_KEY_REUSED`, balance unchanged.
5. **Audit balances reconcile with the ledger.** Sort the audit pairs of concurrent
   adjustments: every `after` equals the next `before`, the last equals the final balance,
   and the first `before` equals the starting balance. The ledger sum equals the balance
   change.
6. **Unauthorized requests remain rejected.** No token → 401; a role without
   `customers:write` → 403; no transaction is written.

Also re-run the transaction-safety runner so payment, refund, fulfilment and slip claims
stay green: `node docs/admin-3/tools/verify-transaction-safety.mjs`.

## 7. Out of scope

No change to automatic wallet credit (stays OFF), PIX-I05 (stays disabled), top-up approval,
refunds, fulfillment, the storefront, or any production system. No deployment or Plesk
operation. The migration is local until separately authorized.
