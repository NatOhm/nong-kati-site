-- PIX-I05 R2 — reverse SQL for 20261129120000_delivery_templates.
--
-- NOT executed by Prisma and NOT part of normal recovery. The supported
-- recovery levers are:
--   R1  set NK_DELIVERY_TEMPLATES off   (no data loss, routes 404)
--   R0  redeploy the previous build      (schema stays, inventory untouched)
--
-- R2 is destructive to TEMPLATE DATA ONLY. It requires separate authorisation
-- and a verified backup, with the application stopped (or the flag off and no
-- template write in flight). It never touches GiftCode ciphertext, StockMove,
-- OrderItem or any inventory/order row.
--
-- Order matters: CodeUploadBatch references DeliveryTemplateVersion, so that
-- column and its constraint go first. The batch rows themselves are kept —
-- only the nullable provenance value is dropped.

ALTER TABLE `CodeUploadBatch`
  DROP FOREIGN KEY `CodeUploadBatch_deliveryTemplateVersionId_fkey`,
  DROP INDEX `CodeUploadBatch_deliveryTemplateVersionId_idx`,
  DROP COLUMN `deliveryTemplateVersionId`;

DROP TABLE `DeliveryTemplateVersion`;
DROP TABLE `DeliveryTemplate`;

-- Prisma has no down migrations. After a manual reverse, remove the ledger row
-- so a future `prisma migrate deploy` does not consider it already applied.
DELETE FROM `_prisma_migrations`
WHERE `migration_name` = '20261129120000_delivery_templates';
