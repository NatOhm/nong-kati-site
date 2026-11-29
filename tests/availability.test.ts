/**
 * PIX-I01 — the availability arithmetic and its labels (2026-11-29).
 *
 * Admin screens used to print `ProductVariant.stock` under the word "สต๊อก"
 * while delivery reads `GiftCode` rows and checkout also nets out unpaid
 * orders. Three different numbers, one label — which is why a product could
 * look in stock on the products page and be unsellable on the storefront.
 *
 * This suite pins:
 *   A1  nominal / ready / base sellable keep their meanings, and base sellable
 *       is `sellableStock` (never a second min() implementation).
 *   A2  the estimate is `max(0, base − pending demand)`; it clamps at zero and
 *       never touches the nominal input.
 *   A3  product totals are the SUM of per-package minima, not min(sum, sum).
 *   A4  the operator copy calls the deduction pending demand and an estimate,
 *       and says it is not a reservation.
 */
import { describe, expect, it } from 'vitest';

import {
  AVAILABILITY_COPY,
  computeAvailability,
  sumAvailability,
  type Availability,
} from '@/lib/availability';
import { sellableStock } from '@/lib/stock';

describe('A1 — nominal, ready and base sellable stay distinct', () => {
  it('reports all three when both sides can cover the demand', () => {
    expect(computeAvailability({ nominalStock: 10, readyInventory: 10, pendingUnpaidDemand: 0 })).toEqual(
      {
        nominalStock: 10,
        readyInventory: 10,
        baseSellable: 10,
        pendingUnpaidDemand: 0,
        estimatedAvailable: 10,
      },
    );
  });

  it('is limited by nominal stock when codes are plentiful', () => {
    const a = computeAvailability({ nominalStock: 3, readyInventory: 50, pendingUnpaidDemand: 0 });
    expect(a.nominalStock).toBe(3);
    expect(a.readyInventory).toBe(50);
    expect(a.baseSellable).toBe(3);
  });

  it('is limited by ready inventory when the typed number is plentiful', () => {
    const a = computeAvailability({ nominalStock: 50, readyInventory: 3, pendingUnpaidDemand: 0 });
    expect(a.baseSellable).toBe(3);
  });

  it('is zero with zero ready inventory, whatever the typed stock says', () => {
    const a = computeAvailability({ nominalStock: 40, readyInventory: 0, pendingUnpaidDemand: 0 });
    expect(a.baseSellable).toBe(0);
    expect(a.estimatedAvailable).toBe(0);
  });

  it('agrees with sellableStock for every combination (one definition only)', () => {
    for (const stock of [0, 1, 5, 10, 99]) {
      for (const codes of [0, 1, 5, 10, 99]) {
        expect(
          computeAvailability({
            nominalStock: stock,
            readyInventory: codes,
            pendingUnpaidDemand: 0,
          }).baseSellable,
        ).toBe(sellableStock(stock, codes));
      }
    }
  });
});

describe('A2 — pending demand is an estimate and clamps at zero', () => {
  it('deducts unpaid demand from base sellable', () => {
    const a = computeAvailability({ nominalStock: 10, readyInventory: 10, pendingUnpaidDemand: 2 });
    expect(a.baseSellable).toBe(10);
    expect(a.pendingUnpaidDemand).toBe(2);
    expect(a.estimatedAvailable).toBe(8);
    // The input is a read-model: nominal is reported unchanged.
    expect(a.nominalStock).toBe(10);
  });

  it('never goes negative when demand exceeds what can be delivered', () => {
    expect(
      computeAvailability({ nominalStock: 10, readyInventory: 10, pendingUnpaidDemand: 15 })
        .estimatedAvailable,
    ).toBe(0);
  });

  it('keeps zero ready inventory at zero even with no demand', () => {
    expect(
      computeAvailability({ nominalStock: 10, readyInventory: 0, pendingUnpaidDemand: 0 })
        .estimatedAvailable,
    ).toBe(0);
  });

  it('treats NaN / negative / fractional inputs as non-negative integers', () => {
    const a = computeAvailability({
      nominalStock: Number.NaN,
      readyInventory: -4,
      pendingUnpaidDemand: 2.9,
    });
    expect(a.nominalStock).toBe(0);
    expect(a.readyInventory).toBe(0);
    expect(a.baseSellable).toBe(0);
    expect(a.pendingUnpaidDemand).toBe(2);
  });
});

describe('A3 — totals sum per-package minima', () => {
  it('does not apply min() to the totals', () => {
    // Package A: stock 5 / 100 codes → 5 sellable.
    // Package B: stock 100 / 5 codes → 5 sellable.
    // A naive min(105, 105) would claim 105.
    const rows: Availability[] = [
      computeAvailability({ nominalStock: 5, readyInventory: 100, pendingUnpaidDemand: 0 }),
      computeAvailability({ nominalStock: 100, readyInventory: 5, pendingUnpaidDemand: 0 }),
    ];
    const total = sumAvailability(rows);
    expect(total.nominalStock).toBe(105);
    expect(total.readyInventory).toBe(105);
    expect(total.baseSellable).toBe(10);
    expect(total.estimatedAvailable).toBe(10);
  });

  it('sums pending demand and clamps the estimate per package', () => {
    const total = sumAvailability([
      computeAvailability({ nominalStock: 10, readyInventory: 10, pendingUnpaidDemand: 12 }),
      computeAvailability({ nominalStock: 4, readyInventory: 4, pendingUnpaidDemand: 0 }),
    ]);
    expect(total.pendingUnpaidDemand).toBe(12);
    // 0 (clamped) + 4 — an overflow on one package cannot hide another's stock.
    expect(total.estimatedAvailable).toBe(4);
  });

  it('returns zeros for no packages', () => {
    expect(sumAvailability([])).toEqual({
      nominalStock: 0,
      readyInventory: 0,
      baseSellable: 0,
      pendingUnpaidDemand: 0,
      estimatedAvailable: 0,
    });
  });
});

describe('A4 — the labels say demand/estimate, not reserved/available', () => {
  it('names the computed quantity pending unpaid demand', () => {
    expect(AVAILABILITY_COPY.pendingUnpaidDemand).toContain('รอชำระ');
  });

  it('calls the deducted quantity an estimate', () => {
    expect(AVAILABILITY_COPY.estimatedAvailable).toContain('ประมาณ');
  });

  it('states that the demand is not a real reservation and the estimate is not guaranteed', () => {
    expect(AVAILABILITY_COPY.explanation).toContain('ไม่ได้จองสต๊อกจริง');
    expect(AVAILABILITY_COPY.explanation).toContain('ไม่ใช่จำนวนที่รับประกันหรือถูกจองไว้');
  });
});
