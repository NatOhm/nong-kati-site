-- Business Operations Update 01
-- Non-destructive, additive only. Safe to run against Build 739 data.
-- Pre-release OrderItem rows keep unitCostThb NULL: unknown cost, never zero.

-- ─── Feature A: immutable cost snapshot + range index ────────────────
ALTER TABLE `OrderItem`
    ADD COLUMN `unitCostThb` DECIMAL(10, 2) NULL;

CREATE INDEX `Order_status_createdAt_idx` ON `Order`(`status`, `createdAt`);

-- ─── Feature D: top-up verification evidence + global replay claim ───
ALTER TABLE `TopUpLog`
    ADD COLUMN `slipVerifiedRef` VARCHAR(191) NULL,
    ADD COLUMN `slipVerifiedAt` DATETIME(3) NULL,
    ADD COLUMN `slipReceiverAccount` LONGTEXT NULL,
    ADD COLUMN `slipVerifiedBy` LONGTEXT NULL,
    ADD COLUMN `failureReason` LONGTEXT NULL,
    ADD COLUMN `reviewedById` LONGTEXT NULL;

CREATE UNIQUE INDEX `TopUpLog_slipVerifiedRef_key` ON `TopUpLog`(`slipVerifiedRef`);

CREATE TABLE `VerifiedSlipClaim` (
    `id` VARCHAR(191) NOT NULL,
    `ref` VARCHAR(191) NOT NULL,
    `workflow` VARCHAR(191) NOT NULL,
    `refId` VARCHAR(191) NOT NULL,
    `amountThb` DECIMAL(10, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `VerifiedSlipClaim_ref_key`(`ref`),
    INDEX `VerifiedSlipClaim_workflow_idx`(`workflow`),
    INDEX `VerifiedSlipClaim_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ─── Feature C: two-way support history + event notifications ────────
ALTER TABLE `SupportTicket`
    ADD COLUMN `adminReadAt` DATETIME(3) NULL,
    ADD COLUMN `customerReadAt` DATETIME(3) NULL;

CREATE TABLE `SupportMessage` (
    `id` VARCHAR(191) NOT NULL,
    `ticketId` VARCHAR(191) NOT NULL,
    `authorType` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NULL,
    `authorName` LONGTEXT NULL,
    `body` LONGTEXT NOT NULL,
    `readByAdminAt` DATETIME(3) NULL,
    `readByCustomerAt` DATETIME(3) NULL,
    `dedupeKey` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SupportMessage_dedupeKey_key`(`dedupeKey`),
    INDEX `SupportMessage_ticketId_createdAt_idx`(`ticketId`, `createdAt`),
    INDEX `SupportMessage_ticketId_readByAdminAt_idx`(`ticketId`, `readByAdminAt`),
    INDEX `SupportMessage_ticketId_readByCustomerAt_idx`(`ticketId`, `readByCustomerAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SupportMessage`
    ADD CONSTRAINT `SupportMessage_ticketId_fkey`
    FOREIGN KEY (`ticketId`) REFERENCES `SupportTicket`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `title` LONGTEXT NOT NULL,
    `body` LONGTEXT NOT NULL,
    `href` LONGTEXT NULL,
    `dedupeKey` VARCHAR(191) NOT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Notification_dedupeKey_key`(`dedupeKey`),
    INDEX `Notification_customerId_readAt_createdAt_idx`(`customerId`, `readAt`, `createdAt`),
    INDEX `Notification_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Notification`
    ADD CONSTRAINT `Notification_customerId_fkey`
    FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Idempotent legacy backfill: dedupeKey makes a re-run a no-op.
-- Legacy rows are marked read on both sides so deployment does not flood the
-- new unread badges with historical conversations.
INSERT IGNORE INTO `SupportMessage`
    (`id`, `ticketId`, `authorType`, `authorId`, `authorName`, `body`,
     `readByAdminAt`, `readByCustomerAt`, `dedupeKey`, `createdAt`)
SELECT
    CONCAT('msginit_', `id`), `id`, 'customer', `customerId`, `customerName`, `message`,
    `createdAt`, `createdAt`, CONCAT('legacy:initial:', `id`), `createdAt`
FROM `SupportTicket`;

INSERT IGNORE INTO `SupportMessage`
    (`id`, `ticketId`, `authorType`, `authorId`, `authorName`, `body`,
     `readByAdminAt`, `readByCustomerAt`, `dedupeKey`, `createdAt`)
SELECT
    CONCAT('msgreply_', `id`), `id`, 'admin', `answeredById`, NULL, `adminReply`,
    `answeredAt`, `answeredAt`, CONCAT('legacy:reply:', `id`), `answeredAt`
FROM `SupportTicket`
WHERE `adminReply` IS NOT NULL AND `adminReply` <> '';

UPDATE `SupportTicket`
SET `adminReadAt` = `updatedAt`
WHERE `adminReadAt` IS NULL;

-- ── Historical replay protection ─────────────────────────────────────────────
-- VerifiedSlipClaim is empty on a Build 739 database, so without this backfill
-- a reference that ALREADY settled an order or a top-up would look free: the
-- new automatic top-up path could redeem the same bank transfer a second time.
-- Every reference the old schema recorded becomes a claim row. Order rows win a
-- collision (INSERT IGNORE keeps the first), and normalisation mirrors
-- `normalizeClaimRef` (NFKC is not available in MariaDB; trim/collapse/upper is
-- the same key for the ASCII bank references the provider issues).
INSERT IGNORE INTO `VerifiedSlipClaim` (`id`, `ref`, `workflow`, `refId`, `amountThb`, `createdAt`)
SELECT
    CONCAT('vsc_ord_', `id`),
    UPPER(REGEXP_REPLACE(TRIM(`slipVerifiedRef`), '[[:space:]]+', ' ')),
    'order',
    `orderId`,
    `amountThb`,
    COALESCE(`slipVerifiedAt`, `createdAt`)
FROM `PaymentAttempt`
WHERE `slipVerifiedRef` IS NOT NULL AND TRIM(`slipVerifiedRef`) <> '';

INSERT IGNORE INTO `VerifiedSlipClaim` (`id`, `ref`, `workflow`, `refId`, `amountThb`, `createdAt`)
SELECT
    CONCAT('vsc_top_', `id`),
    UPPER(REGEXP_REPLACE(TRIM(`slipVerifiedRef`), '[[:space:]]+', ' ')),
    'topup',
    `id`,
    `amountThb`,
    COALESCE(`slipVerifiedAt`, `createdAt`)
FROM `TopUpLog`
WHERE `slipVerifiedRef` IS NOT NULL AND TRIM(`slipVerifiedRef`) <> '';
