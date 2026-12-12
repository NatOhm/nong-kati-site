-- Admin wallet adjustments become idempotent per confirmed submission.
-- Nullable + unique: existing rows (and every non-adjustment ledger row) keep
-- NULL, and MariaDB permits many NULLs in a unique index. No backfill.
ALTER TABLE `TopUpLog`
  ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
  ADD COLUMN `idempotencyFingerprint` VARCHAR(64) NULL;

CREATE UNIQUE INDEX `TopUpLog_idempotencyKey_key`
  ON `TopUpLog` (`idempotencyKey`);
