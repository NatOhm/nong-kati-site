# PIX-I05 — release-preparation risk register

Scope: the residual migration drift that predates PIX-I05, recorded so release
preparation can decide about it deliberately. Nothing in this register was
changed in the I05 batch.

## 1. I05 itself has no drift

`prisma migrate diff --from-url <migrated database> --to-schema-datamodel` against a
database built by `prisma migrate deploy` produces **no** statement mentioning
`DeliveryTemplate`, `DeliveryTemplateVersion` or `CodeUploadBatch.deliveryTemplateVersionId`.
The additive migration applies cleanly on an empty database, and the two new
tables' DDL, indexes, unique keys, nullability and FK actions match the schema
(`ON DELETE SET NULL ON UPDATE RESTRICT` on the batch relation,
`ON DELETE CASCADE ON UPDATE RESTRICT` on the other three).

## 2. The ten pre-existing statements

Measured 2026-11-29 on the migrated `nk_e2e` database, same command:

```sql
DROP INDEX `AuditLog_createdAt_idx` ON `auditlog`;
DROP INDEX `EmailOutbox_templateKey_createdAt_idx` ON `emailoutbox`;
DROP INDEX `Refund_createdAt_idx` ON `refund`;
DROP INDEX `Refund_reasonCategory_createdAt_idx` ON `refund`;
DROP INDEX `SupportTicket_createdAt_idx` ON `supportticket`;
CREATE INDEX `AuditLog_createdAt_idx` ON `AuditLog`(`createdAt` DESC);
CREATE INDEX `EmailOutbox_templateKey_createdAt_idx` ON `EmailOutbox`(`templateKey`, `createdAt` DESC);
CREATE INDEX `Refund_createdAt_idx` ON `Refund`(`createdAt` DESC);
CREATE INDEX `Refund_reasonCategory_createdAt_idx` ON `Refund`(`reasonCategory`, `createdAt` DESC);
CREATE INDEX `SupportTicket_createdAt_idx` ON `SupportTicket`(`createdAt` DESC);
```

| # | Table | Statement | Read |
|---|-------|-----------|------|
| 1 | `auditlog` → `AuditLog` | drop + recreate `AuditLog_createdAt_idx` | table-name case, not a column change |
| 2 | `emailoutbox` → `EmailOutbox` | drop + recreate `EmailOutbox_templateKey_createdAt_idx` | same |
| 3–4 | `refund` → `Refund` | drop + recreate `Refund_createdAt_idx`, `Refund_reasonCategory_createdAt_idx` | same |
| 5 | `supportticket` → `SupportTicket` | drop + recreate `SupportTicket_createdAt_idx` | same |

Five tables, five indexes, five DROP + five CREATE = ten statements. Every pair
differs only in the **case of the table name in the `ON` clause**; the indexed
columns and their `DESC` ordering are identical. The database stores these five
tables under lowercase names (they were created outside this Prisma migration
history), so Prisma renders the existing index against `auditlog` and the schema
against `AuditLog` and calls the difference drift.

## 3. Why this is not an I05 defect and is not fixed here

- **Causally unrelated.** No I05 migration, model, relation or index touches
  `AuditLog`, `EmailOutbox`, `Refund` or `SupportTicket`. The drift exists at the
  pre-I05 baseline (`5d2675d`) and reproduces with the I05 migration absent.
- **Not a data risk.** The pairs are `DROP INDEX` + `CREATE INDEX` on the same
  columns. Nothing drops a table, a column or a row, and no statement is a
  backfill.
- **Renaming table case is a schema change of its own.** "Reconciling" it means
  either renaming five live tables (`RENAME TABLE auditlog TO AuditLog …`) or
  accepting the lowercase names in `schema.prisma` via `@@map`. Both are
  cross-table changes with their own blast radius (FK references, generated SQL
  in reports, any hand-written query that names a table), and both need their own
  verification run. Doing either inside the delivery-template batch would put an
  unrelated schema change in the same release as a new feature.

## 4. Disposition

- **Decision for I05:** accept as known pre-existing drift; **no migration, no
  schema edit, no rename in this batch**. None of the ten statements was applied
  to any database as part of I05 acceptance.
- **Owner / next batch:** a dedicated schema-hygiene change that (a) chooses
  between `RENAME TABLE` and `@@map`, (b) runs `migrate diff` to zero on a
  restored copy first, and (c) ships with its own rollback note. Until then,
  `migrate dev` on a database holding these tables will keep proposing the ten
  statements — that is the expected state, not a regression.
- **Release gate language:** "I05 introduces no migration drift; the ten
  pre-existing lowercase-table index statements remain open and are tracked
  here."

## 5. Verification evidence for this batch

| Gate | Result |
|------|--------|
| `migrate deploy` on an empty database | applies baseline → giftcode → delivery_templates |
| `migrate diff` migrated DB → schema, filtered to I05 names | 0 statements |
| `migrate diff` migrated DB → schema, total | exactly the ten statements above |
| I05 DDL applies with no run-time error | yes (the first rehearsal caught a missing `ON <table>` in `CREATE INDEX`; fixed) |
| Unit suite | 166 files, 1666 tests, green (168 files total, 2 suites skipped) |
| Real-engine suite (`tests/db/delivery-template.test.ts`) | 13/13 green on MariaDB |
| Production build | `next build` green (dirty-tree stamp expected before commit) |
| Playwright regression | 258 passed / 10 skipped / 0 failed against `next start` of the production build |
