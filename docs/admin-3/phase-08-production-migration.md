# Phase 08 — Production migration preparation

Status: **prepared and rehearsed on isolated local data. The production database was not
contacted, not migrated and not read.**

Target migration: `20261212090000_wallet_adjustment_idempotency`
File: `prisma/migrations/20261212090000_wallet_adjustment_idempotency/migration.sql`
SHA-256: `0c32213c3e2c70965e447caa382b248fce46cead0b9331df9d22f03041462ab6`

## 1. What the migration does

```sql
ALTER TABLE `TopUpLog`
  ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
  ADD COLUMN `idempotencyFingerprint` VARCHAR(64) NULL;

CREATE UNIQUE INDEX `TopUpLog_idempotencyKey_key`
  ON `TopUpLog` (`idempotencyKey`);
```

- Two nullable columns. No default, no backfill, no `UPDATE`, no `DELETE`.
- One unique index on `idempotencyKey`. MariaDB allows many `NULL` values in a unique
  index, so every existing row and every non-adjustment writer stays valid.
- No table rebuild is requested and no column is dropped, renamed or retyped.

## 2. MariaDB compatibility

| Item | Value |
| --- | --- |
| Engine required | InnoDB (the table is InnoDB in `SHOW CREATE TABLE`) |
| Version rehearsed | MariaDB **10.11.19** (container `nk-mariadb`) |
| Version in production | MariaDB **10.11.18** (recorded in `docs/PLESK-CUTOVER.md` §1) |
| Syntax | Plain `ALTER TABLE … ADD COLUMN` and `CREATE UNIQUE INDEX`; no MariaDB-only syntax |
| Prisma | 5.22.0, migration provider `mysql` |

`ADD COLUMN` of a nullable column is an instant, metadata-only change on MariaDB 10.3 and
later. `CREATE UNIQUE INDEX` is an online InnoDB operation: it allows concurrent reads and
writes while the index is built (`ALGORITHM=INPLACE, LOCK=NONE`). It does hold a short
metadata lock at the start and end, so a long-running transaction against `TopUpLog` could
still delay it. Nothing in this shop keeps such a transaction open.

## 3. Expected schema changes

After the migration `TopUpLog` carries:

```
`idempotencyKey`         varchar(191) DEFAULT NULL,
`idempotencyFingerprint` varchar(64)  DEFAULT NULL,
UNIQUE KEY `TopUpLog_idempotencyKey_key` (`idempotencyKey`),
```

Every other table, column, index and foreign key is unchanged. `prisma/schema.prisma` was
compared with the production baseline: the only difference is these two fields on
`TopUpLog`.

## 4. Existing-data preservation

The migration touches no row. The rehearsal proved it on a copy of the local database
built from a real dump and then edited back to the production pre-migration shape (four
migrations applied, no idempotency columns):

| Check | Before | After |
| --- | --- | --- |
| `TopUpLog` rows | 5 | 5 |
| `Customer` rows | 4 | 4 |
| `AuditLog` rows | 80 | 80 |
| `Order` rows | 12 | 12 |
| `GiftCode` rows | 2 | 2 |
| `TopUpLog` rows with a key | — | **0** |
| Row values (`mysqldump --no-create-info`) | — | identical for every pre-existing row; the only text difference is two extra `NULL` values at the end of each `TopUpLog` row |

The ledger sum, the audit trail and every customer balance were not rewritten.

## 5. Index creation and locking

Measured on the rehearsal database, after loading `TopUpLog` to **100,005 rows** with
`idempotencyKey` NULL (100,000 synthetic rows, all in the scratch database, deleted after
the measurement):

| Operation | Rows | Time |
| --- | --- | --- |
| `CREATE UNIQUE INDEX TopUpLog_idempotencyKey_key` | 100,005 | **1,052 ms** |
| `ALTER TABLE … ADD COLUMN` (nullable, no default) | 100,005 | **521 ms** |

Production `TopUpLog` is small (the local copy holds 5 rows; the shop records one row per
deposit or adjustment), so the real index build is a fraction of a second. The whole
`prisma migrate deploy` on the rehearsal database took **4 s**, including the Prisma
bookkeeping.

Expected user impact: none on the storefront. A credit adjustment that is already in
flight may wait behind the index build for at most a second or two.

The local rehearsal did not have a second concurrent writer during the DDL. The lock
argument above rests on MariaDB's documented online-DDL behaviour for
`CREATE UNIQUE INDEX`; it was not measured under a concurrent write load.

## 6. Migration verification queries

Run these on the target after `migrate deploy`. All are read-only.

```sql
-- 1. the migration is recorded once and not rolled back
SELECT migration_name, finished_at, rolled_back_at
FROM `_prisma_migrations`
WHERE migration_name = '20261212090000_wallet_adjustment_idempotency';
-- expect: one row, finished_at set, rolled_back_at NULL
```

```sql
-- 2. both columns exist and are nullable
SELECT COLUMN_NAME, IS_NULLABLE, COLUMN_TYPE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'TopUpLog'
  AND COLUMN_NAME IN ('idempotencyKey', 'idempotencyFingerprint');
-- expect: 2 rows, both IS_NULLABLE = YES
```

```sql
-- 3. the unique index exists and is unique
SELECT INDEX_NAME, NON_UNIQUE, COLUMN_NAME
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'TopUpLog'
  AND INDEX_NAME = 'TopUpLog_idempotencyKey_key';
-- expect: one row, NON_UNIQUE = 0
```

```sql
-- 4. no backfill and no data change
SELECT COUNT(*) AS ledger_rows,
       SUM(idempotencyKey IS NOT NULL) AS keyed_rows,
       SUM(amountThb) AS ledger_total
FROM `TopUpLog`;
-- expect: keyed_rows = 0, and the same count and total as before the migration
```

```sql
-- 5. every other migration is still applied
SELECT COUNT(*) AS applied FROM `_prisma_migrations` WHERE rolled_back_at IS NULL;
-- expect: 5
```

Take the before/after totals with:

```sql
SELECT COUNT(*), SUM(amountThb) FROM `TopUpLog`;
SELECT COUNT(*) FROM `Customer`;
SELECT COUNT(*) FROM `AuditLog`;
```

Prisma's own check is `npx prisma migrate status` → `Database schema is up to date!`.

## 7. Application deployment dependency

- The migration must run **before** the new application build is served. The new code
  writes and reads both columns; the old code ignores them, so the old build keeps working
  against the migrated schema.
- After the migration, the server's Prisma Client must be regenerated
  (`npm run postinstall` = `prisma generate`) before the restart. The bundle ships
  `prisma/` but no `node_modules`; a stale client throws on the new fields.
- Gateway, storefront, fulfilment and email do not depend on this migration. Only
  `PATCH /api/v1/admin/customers/:id` with `action:'credit'` does.
- Wallet credit adjustments should be paused from the start of the migration until the new
  build answers a health check. An adjustment made by the old build during the window has
  no key, which is valid but unprotected.

## 8. Failure recovery

The migration is two statements, so it can stop between them.

| Failure | State | Recovery |
| --- | --- | --- |
| `ALTER TABLE` fails | nothing applied | Fix the cause (lock, disk, permission), re-run `migrate deploy`. No row was touched. |
| Columns added, index creation fails | columns exist, index missing; Prisma marks the migration **failed** | Inspect with query 3. Create the index by hand (`CREATE UNIQUE INDEX …`), re-run the query, then `npx prisma migrate resolve --applied 20261212090000_wallet_adjustment_idempotency`. Never mark it applied before the index exists — credit would lose its cross-customer guard. |
| Both failed because of a duplicate key | impossible for existing rows (all `NULL`), unless a previous partial attempt inserted a non-NULL key | Find it: `SELECT idempotencyKey, COUNT(*) FROM TopUpLog WHERE idempotencyKey IS NOT NULL GROUP BY 1 HAVING COUNT(*) > 1`. Resolve that row by hand before retrying. |
| Anything else mid-window | migration plus partial deploy | Stop, restore the pre-deploy dump (runbook step 3), then restart the previous application build. The schema restore also removes the columns, which is safe only while the new build is not serving. |

`prisma migrate deploy` is safe to re-run: an applied migration is skipped. Never edit an
applied migration file — its checksum is stored in `_prisma_migrations`.

**Do not** drop the columns or the index as part of an application rollback. See
`docs/admin-3/phase-08-deployment-runbook.md` §Rollback.

## 9. Rehearsal evidence

Performed 2026-12-12 on the isolated local environment only.

1. A fresh `mariadb-dump` of `nk_admin3` was restored into a new scratch database
   `nk_admin3_rehearsal`.
2. The idempotency index, both columns and the `_prisma_migrations` row were removed, so
   the scratch database matched production's pre-migration state (four migrations applied:
   baseline, `20261117093000`, `20261129120000`, `20261207000000`).
3. `DATABASE_URL=…/nk_admin3_rehearsal npx prisma migrate deploy` applied exactly one
   migration and reported `All migrations have been successfully applied.` (4 s).
4. Verification queries 1–5 above all returned the expected values.
5. Data preservation diff: identical rows; only the two new `NULL` values per row.
6. Unique-index behaviour: a second row with the same non-NULL key was refused with
   `Duplicate entry 'r-key-1' for key 'TopUpLog_idempotencyKey_key'`; two rows with `NULL`
   keys were accepted.
7. Timing at 100,005 rows: index 1,052 ms; `ADD COLUMN` 521 ms. The synthetic rows were
   deleted and the index left in place.
8. The scratch database still holds 5 ledger rows at the end.

The production database was never contacted. Its `TopUpLog` row count is unknown from this
workstation; the runbook records the count before the window.
