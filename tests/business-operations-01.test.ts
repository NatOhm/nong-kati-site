/**
 * Business Operations Update 01 — financial invariants.
 *
 * Pins the rules this change exists to enforce:
 *  - Bangkok-time ranges are exact and half-open.
 *  - Unknown cost is NEVER treated as zero: its revenue is reported separately
 *    and excluded from gross profit and coverage.
 *  - Gross profit uses the immutable OrderItem.unitCostThb snapshot.
 *  - One verified bank reference can back exactly ONE money movement across
 *    order payments and wallet top-ups, including under concurrency.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseSlipTime, slipTimeProblem } from '@/lib/payment/slipTimestamp';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { aggregate: vi.fn(), findMany: vi.fn() },
    orderItem: { findMany: vi.fn() },
    refund: { aggregate: vi.fn() },
    topUpLog: { groupBy: vi.fn(), aggregate: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

import { resolveRange, bangkokDayString } from '@/lib/reports/dateRange';
import { summarizeRange } from '@/lib/reports/financials';
import { claimVerifiedSlip } from '@/lib/payment/verifiedSlipClaim';

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.order.aggregate.mockResolvedValue({
    _count: { _all: 0 },
    _sum: { totalAmountThb: null, vatAmountThb: null, discountThb: null, promotionDiscountThb: null },
  });
  prismaMock.orderItem.findMany.mockResolvedValue([]);
  // FIN-01: summariseRange also reads per-order payment provenance; these
  // profit cases assert cost maths only, so no order needs classifying.
  prismaMock.order.findMany.mockResolvedValue([]);
  prismaMock.refund.aggregate.mockResolvedValue({ _sum: { amountThb: null } });
  // Deposit/granted-credit provenance is irrelevant to the cost-maths cases.
  prismaMock.topUpLog.groupBy.mockResolvedValue([]);
  prismaMock.topUpLog.findMany.mockResolvedValue([]);
  prismaMock.topUpLog.aggregate.mockResolvedValue({ _sum: { amountThb: null }, _count: { _all: 0 } });
});

describe('Bangkok-time range resolver', () => {
  // 2026-12-07 08:30 Bangkok = 2026-12-07T01:30Z
  const now = new Date('2026-12-07T01:30:00.000Z');

  it('today is Bangkok midnight → next Bangkok midnight', () => {
    const r = resolveRange('today', null, null, now);
    expect(r.from?.toISOString()).toBe('2026-12-06T17:00:00.000Z');
    expect(r.to?.toISOString()).toBe('2026-12-07T17:00:00.000Z');
    expect(r.fromDay).toBe('2026-12-07');
  });

  it('last 7 days includes today and starts six Bangkok days back', () => {
    const r = resolveRange('7d', null, null, now);
    expect(r.fromDay).toBe('2026-12-01');
    expect(r.toDay).toBe('2026-12-07');
  });

  it('previous month is the whole previous calendar month in Bangkok', () => {
    const r = resolveRange('prev_month', null, null, now);
    expect(r.fromDay).toBe('2026-11-01');
    expect(r.toDay).toBe('2026-11-30');
  });

  it('custom end date is inclusive (converted to an exclusive next midnight)', () => {
    const r = resolveRange('custom', '2026-12-01', '2026-12-03', now);
    expect(r.fromDay).toBe('2026-12-01');
    expect(r.toDay).toBe('2026-12-03');
    expect(r.to?.toISOString()).toBe('2026-12-03T17:00:00.000Z');
  });

  it('an invalid custom range falls back to today, never to all-time', () => {
    const r = resolveRange('custom', '', '', now);
    expect(r.preset).toBe('custom');
    expect(r.fromDay).toBe(bangkokDayString(resolveRange('today', null, null, now).from!));
    expect(r.toDay).toBe('2026-12-07');
  });
});

describe('gross profit and unknown cost', () => {
  it('separates unknown-cost revenue and never counts it as profit', async () => {
    prismaMock.order.aggregate.mockResolvedValue({
      _count: { _all: 2 },
      _sum: {
        totalAmountThb: 360,
        vatAmountThb: 20,
        discountThb: 10,
        promotionDiscountThb: 5,
      },
    });
    prismaMock.orderItem.findMany.mockResolvedValue([
      // Known cost: 200 ex-VAT, cost 80 × 2 = 160 → profit 40.
      { quantity: 2, finalLineExVat: 200, lineTotalThb: 214, unitCostThb: 80 },
      // Unknown cost: 120 ex-VAT. Excluded from profit and included in coverage
      // denominators, but NOT treated as free profit.
      { quantity: 1, finalLineExVat: 120, lineTotalThb: 128, unitCostThb: null },
    ]);

    const s = await summarizeRange(resolveRange('30d'));

    expect(s.netRevenueExVatThb).toBe(320);
    expect(s.knownCostRevenueThb).toBe(200);
    expect(s.unknownCostRevenueThb).toBe(120);
    expect(s.grossProfitThb).toBe(40);
    // 200 / 320 = 62.5% → rounded to 63.
    expect(s.profitCoveragePct).toBe(63);
    // Not fabricable from this schema.
    expect(s.paymentFees).toBe('unavailable');
    expect(s.refundCostRecovery).toBe('unknown');
  });

  it('an all-unknown period reports zero profit and zero coverage, not 100%', async () => {
    prismaMock.order.aggregate.mockResolvedValue({
      _count: { _all: 1 },
      _sum: { totalAmountThb: 100, vatAmountThb: 0, discountThb: 0, promotionDiscountThb: 0 },
    });
    prismaMock.orderItem.findMany.mockResolvedValue([
      { quantity: 1, finalLineExVat: 100, lineTotalThb: 100, unitCostThb: null },
    ]);

    const s = await summarizeRange(resolveRange('all'));
    expect(s.unknownCostRevenueThb).toBe(100);
    expect(s.knownCostRevenueThb).toBe(0);
    expect(s.grossProfitThb).toBe(0);
    expect(s.profitCoveragePct).toBe(0);
  });
});

describe('global verified-slip claim', () => {
  type Row = { ref: string; workflow: string; refId: string; amountThb: number };
  function fakeTx(): { rows: Map<string, Row>; tx: import('@prisma/client').Prisma.TransactionClient } {
    const rows = new Map<string, Row>();
    const tx = {
        verifiedSlipClaim: {
          findUnique: async ({ where }: { where: { ref: string } }) => rows.get(where.ref) ?? null,
          create: async ({ data }: { data: Row }) => {
            if (rows.has(data.ref)) {
              throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
            }
            rows.set(data.ref, data);
            return data;
          },
        },
    };
    return { rows, tx: tx as unknown as import('@prisma/client').Prisma.TransactionClient };
  }

  it('rejects a top-up using a reference an order payment already claimed', async () => {
    const { tx } = fakeTx();
    const order = await claimVerifiedSlip(tx, {
      ref: 'REF-1',
      workflow: 'order',
      refId: 'order-1',
      amountThb: 100,
    });
    expect(order.ok).toBe(true);

    const topup = await claimVerifiedSlip(tx, {
      ref: 'REF-1',
      workflow: 'topup',
      refId: 'topup-1',
      amountThb: 100,
    });
    expect(topup).toEqual({ ok: false, holder: { workflow: 'order', refId: 'order-1' } });
  });

  it('rejects an order payment using a reference a top-up already claimed', async () => {
    const { tx } = fakeTx();
    await claimVerifiedSlip(tx, {
      ref: 'REF-2',
      workflow: 'topup',
      refId: 'topup-2',
      amountThb: 50,
    });
    const order = await claimVerifiedSlip(tx, {
      ref: 'REF-2',
      workflow: 'order',
      refId: 'order-2',
      amountThb: 50,
    });
    expect(order.ok).toBe(false);
  });

  it('is idempotent for the SAME operation (a retried approval)', async () => {
    const { tx } = fakeTx();
    const first = await claimVerifiedSlip(tx, {
      ref: 'REF-3',
      workflow: 'topup',
      refId: 'topup-3',
      amountThb: 20,
    });
    const retry = await claimVerifiedSlip(tx, {
      ref: 'REF-3',
      workflow: 'topup',
      refId: 'topup-3',
      amountThb: 20,
    });
    expect(first.ok).toBe(true);
    expect(retry.ok).toBe(true);
  });

  it('lets exactly one of two concurrent duplicate top-ups win', async () => {
    const { tx } = fakeTx();
    const results = await Promise.all([
      claimVerifiedSlip(tx, { ref: 'REF-4', workflow: 'topup', refId: 'a', amountThb: 20 }),
      claimVerifiedSlip(tx, { ref: 'REF-4', workflow: 'topup', refId: 'b', amountThb: 20 }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toHaveLength(1);
  });

  it('normalizes case/whitespace so a respelled reference cannot bypass the guard', async () => {
    const { tx } = fakeTx();
    await claimVerifiedSlip(tx, {
      ref: '  abc-123  ',
      workflow: 'order',
      refId: 'order-9',
      amountThb: 10,
    });
    const replay = await claimVerifiedSlip(tx, {
      ref: 'ABC-123',
      workflow: 'topup',
      refId: 'topup-9',
      amountThb: 10,
    });
    expect(replay.ok).toBe(false);
  });
});

describe('slip timestamp sanity', () => {
  const now = new Date('2026-12-07T12:00:00+07:00');

  it('reads the provider spellings a real payload uses', () => {
    expect(parseSlipTime('2026-12-07T11:30:00+07:00')?.toISOString()).toBe(
      '2026-12-07T04:30:00.000Z',
    );
    expect(parseSlipTime('2026-12-07 11:30')?.toISOString()).toBe('2026-12-07T04:30:00.000Z');
    expect(parseSlipTime('07/12/2026 11:30')?.toISOString()).toBe('2026-12-07T04:30:00.000Z');
    expect(parseSlipTime(1_765_090_200)?.getTime()).toBe(1_765_090_200_000);
  });

  it('accepts a normal same-day transfer', () => {
    expect(slipTimeProblem({ data: { dateTime: '2026-12-07 11:30' } }, now)).toBeNull();
  });

  it('parks a timestamp far in the future', () => {
    expect(slipTimeProblem({ data: { dateTime: '2026-12-08 09:00' } }, now)).toBe(
      'SLIP_TIME_FUTURE',
    );
  });

  it('parks a stale transfer beyond the acceptance window', () => {
    expect(slipTimeProblem({ data: { dateTime: '2026-11-01 09:00' } }, now)).toBe('SLIP_STALE');
  });

  it('does not invent a verdict when the provider sent no usable time', () => {
    expect(slipTimeProblem({}, now)).toBeNull();
    expect(slipTimeProblem({ data: { dateTime: 'not-a-date' } }, now)).toBeNull();
    expect(slipTimeProblem(null, now)).toBeNull();
  });
});
