import { sellableStock } from '@/lib/stock';

/**
 * The admin availability read-model (PIX-I01).
 *
 * Three different numbers get called "stock" in this shop, and conflating them
 * is what made one screen say "มีสินค้า" while another could deliver nothing:
 *
 *   nominalStock         `ProductVariant.stock` — a hand-edited integer.
 *   readyInventory       available `GiftCode` rows — what delivery can actually hand over.
 *   baseSellable         `sellableStock(nominal, ready)` — the storefront's number today.
 *   pendingUnpaidDemand  Σ unpaid-order quantities inside the payment window — derived, never stored.
 *   estimatedAvailable   max(0, baseSellable − pendingUnpaidDemand) — an ESTIMATE.
 *
 * Two rules this file exists to keep:
 *
 * 1. `sellableStock` stays the only min() implementation. Anything that
 *    re-derives `Math.min(stock, codes)` on a client will drift from the
 *    storefront and from `/api/v1/internal/sellable-health`.
 * 2. `estimatedAvailable` is **not** reserved stock. No row is locked, no
 *    `GiftCode.reservedAt` is written, and checkout remains the only place the
 *    decision is enforced. The labels below say so in the operator's language,
 *    and `tests/availability.test.ts` pins that they do.
 *
 * This module performs no I/O; `src/lib/holds.ts` owns the projection query.
 */

export interface AvailabilityInput {
  /** `ProductVariant.stock` as stored — never rewritten by this read-model. */
  nominalStock: number;
  /** `COUNT(GiftCode WHERE status='available' AND variantId=…)`. */
  readyInventory: number;
  /** Σ `OrderItem.quantity` for unpaid orders inside the payment window. */
  pendingUnpaidDemand: number;
}

export interface Availability {
  nominalStock: number;
  readyInventory: number;
  /** `sellableStock(nominalStock, readyInventory)` — the storefront's base. */
  baseSellable: number;
  pendingUnpaidDemand: number;
  /** `max(0, baseSellable − pendingUnpaidDemand)`. An estimate, not a reservation. */
  estimatedAvailable: number;
}

/** Operator-facing labels and the one explanation line. */
export const AVAILABILITY_COPY = {
  nominalStock: 'สต๊อกที่กรอก',
  readyInventory: 'โค้ดพร้อมใช้',
  baseSellable: 'ขายได้จากสต๊อกและโค้ด',
  pendingUnpaidDemand: 'รอชำระ (ประมาณ)',
  estimatedAvailable: 'คาดว่าจะขายได้ (ประมาณ)',
  explanation:
    'สต๊อกที่กรอก = ตัวเลขที่กรอกเอง · โค้ดพร้อมใช้ = บัญชีที่พร้อมส่งจริง · ขายได้จากสต๊อกและโค้ด = ค่าที่น้อยกว่าระหว่างสองตัวแรก · ' +
    'รอชำระ = ความต้องการจากออเดอร์ที่ยังไม่ชำระภายในเวลาที่ร้านกำหนด (ไม่ได้จองสต๊อกจริง) · ' +
    'คาดว่าจะขายได้ = ขายได้จากสต๊อกและโค้ด − รอชำระ เป็นเพียงประมาณการ ไม่ใช่จำนวนที่รับประกันหรือถูกจองไว้',
} as const;

/** Non-negative integer, tolerating NaN/Infinity from a hand-edited value. */
function safeCount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

export function computeAvailability(input: AvailabilityInput): Availability {
  const nominalStock = safeCount(input.nominalStock);
  const readyInventory = safeCount(input.readyInventory);
  const pendingUnpaidDemand = safeCount(input.pendingUnpaidDemand);

  // One definition, shared with the catalogue and the health check.
  const baseSellable = sellableStock(nominalStock, readyInventory);

  return {
    nominalStock,
    readyInventory,
    baseSellable,
    pendingUnpaidDemand,
    // Never negative: demand may exceed what can be handed over.
    estimatedAvailable: Math.max(0, baseSellable - pendingUnpaidDemand),
  };
}

/**
 * Product/whole-shop totals.
 *
 * Sum the per-package numbers; never recompute `min(sum, sum)`. A package with
 * stock 5 / 100 codes and another with 100 / 5 are each sellable for 5, so the
 * true total is 10 — whereas min(105, 105) would claim 105.
 */
export function sumAvailability(rows: Availability[]): Availability {
  const totals: Availability = {
    nominalStock: 0,
    readyInventory: 0,
    baseSellable: 0,
    pendingUnpaidDemand: 0,
    estimatedAvailable: 0,
  };
  for (const row of rows) {
    totals.nominalStock += row.nominalStock;
    totals.readyInventory += row.readyInventory;
    totals.baseSellable += row.baseSellable;
    totals.pendingUnpaidDemand += row.pendingUnpaidDemand;
    totals.estimatedAvailable += row.estimatedAvailable;
  }
  return totals;
}
