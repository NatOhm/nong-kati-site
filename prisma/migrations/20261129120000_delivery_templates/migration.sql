-- PIX-I05 — persistent delivery templates (D5, D7–D10, R-1–R-3).
--
-- ADDITIVE ONLY. This migration creates two tables and one nullable column.
-- It contains no UPDATE/INSERT/backfill of any kind: GiftCode ciphertext,
-- StockMove, OrderItem and every existing CodeUploadBatch row are untouched.
-- Provenance is NULL for every pre-existing batch and starts at the first
-- template-mode inventory add.
--
-- Rollback is documented in rollback.sql (not executed by Prisma). Destructive
-- schema reversal is not part of the normal recovery path: feature disable and
-- application rollback are.

-- CreateTable
CREATE TABLE `DeliveryTemplate` (
    `id` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `variantId` VARCHAR(191) NULL,
    `scopeKey` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `isArchived` BOOLEAN NOT NULL DEFAULT false,
    `currentVersion` INTEGER NOT NULL DEFAULT 1,
    `createdById` VARCHAR(191) NOT NULL,
    `updatedById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DeliveryTemplate_scopeKey_name_key`(`scopeKey`, `name`),
    INDEX `DeliveryTemplate_productId_variantId_isArchived_idx`(`productId`, `variantId`, `isArchived`),
    INDEX `DeliveryTemplate_variantId_idx`(`variantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeliveryTemplateVersion` (
    `id` VARCHAR(191) NOT NULL,
    `templateId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `deliveryMethod` VARCHAR(191) NOT NULL,
    `destinationKey` VARCHAR(191) NULL,
    `header` LONGTEXT NOT NULL,
    `fields` JSON NOT NULL,
    `instructions` LONGTEXT NOT NULL,
    `contentHash` VARCHAR(64) NOT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `DeliveryTemplateVersion_templateId_version_key`(`templateId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
-- Nullable is required for ON DELETE SET NULL (MySQL refuses SET NULL on a
-- NOT NULL column). The column is metadata only; no existing row is updated.
ALTER TABLE `CodeUploadBatch` ADD COLUMN `deliveryTemplateVersionId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `CodeUploadBatch_deliveryTemplateVersionId_idx` ON `CodeUploadBatch`(`deliveryTemplateVersionId`);

-- AddForeignKey
ALTER TABLE `DeliveryTemplate` ADD CONSTRAINT `DeliveryTemplate_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `DeliveryTemplate` ADD CONSTRAINT `DeliveryTemplate_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `ProductVariant`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `DeliveryTemplateVersion` ADD CONSTRAINT `DeliveryTemplateVersion_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `DeliveryTemplate`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CodeUploadBatch` ADD CONSTRAINT `CodeUploadBatch_deliveryTemplateVersionId_fkey` FOREIGN KEY (`deliveryTemplateVersionId`) REFERENCES `DeliveryTemplateVersion`(`id`) ON DELETE SET NULL ON UPDATE RESTRICT;
