/**
 * THE inventory write primitives (PIX-I03).
 *
 * Two functions, one owner each:
 *
 *  - `addCodesToVariant` is the only thing that turns plaintext records into
 *    `GiftCode` rows + stock + `StockMove` + audit. The bulk paste route and the
 *    single-record route both call it, so the encryption, the batch row, the
 *    ledger and the trail cannot drift between two code paths that are meant to
 *    be the same act.
 *
 *  - `adjustStockAtomic` is the only place a stock DELTA is applied. Before
 *    PIX-I03 the inventory restock incremented and then wrote a blind `0` when
 *    the result was negative — two separate statements, so a concurrent restock
 *    committing in between was erased (the same defect fulfilment fixed on
 *    2026-11-06). A conditional floor cannot erase it.
 */
import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/db';
import { writeAuditLog } from '@/lib/auditLog';
import { encryptCode, hashCode } from '@/lib/crypto/giftCode';

type Tx = Prisma.TransactionClient;

export interface CodeBatchTarget {
  productId: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  adminId: string | null;
  adminEmail: string;
  ipAddress: string | null;
  /** StockMove note — counts and source only, never a record. */
  note: string;
  /** Filename recorded on the batch (paste has no file). */
  source?: string;
  /**
   * PIX-I05 provenance — set ONLY by a template-mode add. `null`/absent for
   * paste, manual and structured entry, which is why every historical batch
   * stays NULL. Metadata only: stock, code shape, batch and audit behaviour
   * are identical to any other single-record add.
   */
  deliveryTemplateVersionId?: string;
  deliveryTemplateId?: string;
  deliveryTemplateVersion?: number;
}

export interface AddCodesResult {
  added: number;
  batchId: string | null;
  stockAfter: number;
}

/**
 * Insert encrypted available codes for one variant, increment its stock by the
 * number ACTUALLY inserted, and write the ledger + audit rows in the SAME
 * transaction. `skipDuplicates` turns a racing identical paste into a no-op
 * instead of a unique-constraint 500.
 */
export async function addCodesToVariant(
  target: CodeBatchTarget,
  codes: string[],
  options: { duplicatesSkipped?: number; expectedStock?: number } = {},
): Promise<AddCodesResult> {
  if (codes.length === 0) {
    const current = await prisma.productVariant.findUnique({
      where: { id: target.variantId },
      select: { stock: true },
    });
    return { added: 0, batchId: null, stockAfter: current?.stock ?? 0 };
  }

  return prisma.$transaction(async (tx) => {
    const read = await tx.productVariant.findUnique({
      where: { id: target.variantId },
      select: { stock: true },
    });
    if (!read) throw new Error('VARIANT_DELETED');
    // Stale-write guard: a save that carries the stock the operator read must
    // not land on top of a sale or another add.
    if (options.expectedStock !== undefined && read.stock !== options.expectedStock) {
      throw new Error('STALE_STOCK');
    }

    // Take the variant's row lock FIRST (`stock = stock + n`).
    //
    // Why the order matters: GiftCode/CodeUploadBatch carry an FK to the
    // variant, so inserting them takes a SHARED lock on this row. Two pastes
    // that shared-lock first and both then ask for the exclusive stock update
    // deadlock (P2034 — observed on MariaDB in tests/db/). Serialising on one
    // exclusive statement at the top means the second writer simply waits.
    const bumpBy = codes.length;
    let stockAfter: number;
    if (options.expectedStock !== undefined) {
      // Compare-and-swap in the same statement that moves the number, so the
      // guard cannot be raced by a value that changed after the read above.
      const bumped = await tx.productVariant.updateMany({
        where: { id: target.variantId, stock: options.expectedStock },
        data: { stock: { increment: bumpBy } },
      });
      if (bumped.count !== 1) throw new Error('STALE_STOCK');
      const moved = await tx.productVariant.findUnique({
        where: { id: target.variantId },
        select: { stock: true },
      });
      stockAfter = moved?.stock ?? read.stock + bumpBy;
    } else {
      const bumped = await tx.productVariant.update({
        where: { id: target.variantId },
        data: { stock: { increment: bumpBy } },
        select: { stock: true },
      });
      stockAfter = bumped.stock;
    }

    // One batch row per applied plan: GiftCode.uploadBatchId is a real FK, so a
    // void must be able to find "every code this paste added to this variant"
    // after the fact. Paste and undo share this id (StockMove.refId).
    const batch = await tx.codeUploadBatch.create({
      data: {
        variantId: target.variantId,
        uploadedById: target.adminId ?? 'unknown',
        originalFilename: target.source ?? 'pasted text',
        totalRows: codes.length,
        importedCount: codes.length,
        status: 'completed',
        completedAt: new Date(),
        ...(target.deliveryTemplateVersionId
          ? { deliveryTemplateVersionId: target.deliveryTemplateVersionId }
          : {}),
      },
    });

    const rows = codes.map((code) => {
      const { ciphertext, nonce, keyVersion } = encryptCode(code);
      return {
        variantId: target.variantId,
        codeEncrypted: ciphertext,
        codeHash: hashCode(code),
        nonce,
        keyVersion,
        status: 'available',
        uploadedById: target.adminId,
        uploadBatchId: batch.id,
      };
    });
    const inserted = await tx.giftCode.createMany({ data: rows, skipDuplicates: true });
    // The DB's count is authoritative: a concurrent paste of the same record
    // is skipped, and stock must only move for rows that really landed.
    const added = typeof inserted?.count === 'number' ? inserted.count : rows.length;
    const skipped = bumpBy - added;

    if (skipped > 0) {
      // Give back the units this transaction reserved but did not insert.
      const corrected = await tx.productVariant.update({
        where: { id: target.variantId },
        data: { stock: { decrement: skipped } },
        select: { stock: true },
      });
      stockAfter = corrected.stock;
    }

    if (added <= 0) {
      // Nothing landed (all raced duplicates): an empty batch row would count as
      // a paste that never happened, so remove it and change nothing else.
      await tx.codeUploadBatch.delete({ where: { id: batch.id } });
      return { added: 0, batchId: null, stockAfter };
    }
    if (skipped > 0) {
      await tx.codeUploadBatch.update({
        where: { id: batch.id },
        data: { totalRows: added, importedCount: added },
      });
    }

    await tx.stockMove.create({
      data: {
        variantId: target.variantId,
        delta: added,
        reason: 'restock',
        refType: 'upload',
        refId: batch.id,
        note: target.note,
        stockAfter,
        actorType: 'admin',
        actorId: target.adminId,
      },
    });

    // Restocking is how accounts enter the shop, so "who added these, and how
    // many" must be as durable as the stock movement. Only counts and ids —
    // never a code, even masked.
    await writeAuditLog({
      actorType: 'admin',
      actorId: target.adminId ?? 'unknown',
      actorEmail: target.adminEmail,
      action: 'inventory.restock',
      tableName: 'GiftCode',
      recordId: target.variantId,
      diff: {
        // Net effect of THIS transaction, so the trail is correct even after
        // waiting on another writer's lock (the pre-read may be older).
        before: { stock: stockAfter - added },
        after: { stock: stockAfter },
      },
      ipAddress: target.ipAddress,
      metadata: {
        productId: target.productId,
        productName: target.productName,
        variantId: target.variantId,
        variantLabel: target.variantLabel,
        accountsAdded: added,
        duplicatesSkipped: options.duplicatesSkipped ?? 0,
        batchId: batch.id,
        // Provenance ids only — never the template's instructions or a value.
        ...(target.deliveryTemplateId
          ? { deliveryTemplateId: target.deliveryTemplateId }
          : {}),
        ...(target.deliveryTemplateVersion !== undefined
          ? { templateVersion: target.deliveryTemplateVersion }
          : {}),
      },
      tx,
    });

    return { added, batchId: batch.id, stockAfter };
  });
}

function isRecordNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2025';
}

/**
 * Apply a signed stock delta atomically and return the stock AFTER the write.
 *
 * Positive: one atomic increment, so two concurrent restocks both land.
 *
 * Negative: decrement only while enough stock exists; otherwise floor the row
 * at 0 with a CONDITIONAL update (`stock < amount`), so a restock that arrived
 * between the two statements is not overwritten. The loop handles the narrow
 * window where the restock lands between the failed decrement and the clamp:
 * the next pass sees enough stock and takes the ordinary decrement.
 */
export async function adjustStockAtomic(
  tx: Tx,
  variantId: string,
  delta: number,
): Promise<{ stock: number } | null> {
  if (delta === 0) {
    const current = await tx.productVariant.findUnique({
      where: { id: variantId },
      select: { stock: true },
    });
    return current ? { stock: current.stock } : null;
  }

  if (delta > 0) {
    try {
      const updated = await tx.productVariant.update({
        where: { id: variantId },
        data: { stock: { increment: delta } },
        select: { stock: true },
      });
      return { stock: updated.stock };
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  const amount = -delta;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const decremented = await tx.productVariant.updateMany({
      where: { id: variantId, stock: { gte: amount } },
      data: { stock: { decrement: amount } },
    });
    if (decremented.count === 1) {
      const after = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { stock: true },
      });
      return after ? { stock: after.stock } : null;
    }

    // Not enough stock. Floor it, but only while it is still short — a
    // concurrent restock that made it sufficient must NOT be erased.
    const clamped = await tx.productVariant.updateMany({
      where: { id: variantId, stock: { lt: amount } },
      data: { stock: 0 },
    });
    if (clamped.count === 1) {
      const after = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { stock: true },
      });
      return after ? { stock: after.stock } : null;
    }

    // Neither statement matched: the variant is gone, or a restock landed
    // between them. Distinguish, then retry the decrement once.
    const exists = await tx.productVariant.findUnique({
      where: { id: variantId },
      select: { stock: true },
    });
    if (!exists) return null;
  }

  const final = await tx.productVariant.findUnique({
    where: { id: variantId },
    select: { stock: true },
  });
  return final ? { stock: final.stock } : null;
}
