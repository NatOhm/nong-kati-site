/**
 * Financial summary provenance (NK03-01, NK04-01/02/03, NK05-03).
 *
 * The summary is the number the dashboard and finance page print, so this
 * test drives `summarizeRange` with a mocked Prisma layer and pins:
 *
 *   P1  failed and pending provider attempts are NOT external money;
 *   P2  an admin-settled provider attempt is a manual claim, not proof;
 *   P3  a provider-settled attempt is external money;
 *   P4  top-ups split into provider / manual / unverified;
 *   P5  pending and failed top-ups never enter incoming cash;
 *   P6  total incoming cash still counts each credit once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { aggregate: vi.fn(), findMany: vi.fn() },
    orderItem: { findMany: vi.fn() },
    refund: { aggregate: vi.fn() },
    topUpLog: { findMany: vi.fn(), aggregate: vi.fn() },
  },
}));

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

import { resolveRange } from '@/lib/reports/dateRange';
import { summarizeRange } from '@/lib/reports/financials';

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.order.aggregate.mockResolvedValue({
    _count: { _all: 4 },
    _sum: { totalAmountThb: 260, vatAmountThb: 0, discountThb: 0, promotionDiscountThb: 0 },
  });
  prismaMock.orderItem.findMany.mockResolvedValue([]);
  prismaMock.refund.aggregate.mockResolvedValue({ _sum: { amountThb: null } });
  prismaMock.order.findMany.mockResolvedValue([
    // P1 — provider FAILED: never money.
    {
      totalAmountThb: 100,
      paymentMethod: 'promptpay',
      paymentAttempts: [{ status: 'failed', gatewayName: 'omise' }],
    },
    // P1 — provider PENDING: not money yet.
    {
      totalAmountThb: 50,
      paymentMethod: 'promptpay',
      paymentAttempts: [{ status: 'pending', gatewayName: 'omise' }],
    },
    // P2 — an administrator settled a provider attempt by hand.
    {
      totalAmountThb: 70,
      paymentMethod: 'promptpay',
      paymentAttempts: [
        { status: 'succeeded', gatewayName: 'omise', slipVerifiedBy: 'admin:adm-1' },
      ],
    },
    // P3 — a provider settled it.
    {
      totalAmountThb: 40,
      paymentMethod: 'promptpay',
      paymentAttempts: [
        { status: 'succeeded', gatewayName: 'slip2go', slipVerifiedBy: 'slip2go:auto' },
      ],
    },
  ]);
  prismaMock.topUpLog.findMany.mockResolvedValue([
    // P4 — provider-verified deposit.
    {
      amountThb: 200,
      method: 'bank_transfer',
      status: 'completed',
      slipVerifiedRef: 'PROVIDER-1',
      slipVerifiedBy: 'slip2go:auto',
    },
    // P4 — staff approved by hand.
    {
      amountThb: 30,
      method: 'bank_transfer',
      status: 'completed',
      slipVerifiedRef: 'MANUAL-1',
      slipVerifiedBy: 'admin:adm-1',
    },
    // P4 — completed but no readable provenance.
    {
      amountThb: 10,
      method: 'manual',
      status: 'completed',
      slipVerifiedRef: null,
      slipVerifiedBy: null,
    },
    // Not customer money.
    {
      amountThb: 50,
      method: 'admin_credit',
      status: 'completed',
      slipVerifiedRef: null,
      slipVerifiedBy: null,
    },
    {
      amountThb: 15,
      method: 'refund_credit',
      status: 'completed',
      slipVerifiedRef: null,
      slipVerifiedBy: null,
    },
  ]);
  prismaMock.topUpLog.aggregate
    .mockResolvedValueOnce({ _sum: { amountThb: 25 }, _count: { _all: 1 } }) // pending
    .mockResolvedValueOnce({ _sum: { amountThb: 5 }, _count: { _all: 1 } }); // failed
});

describe('summarizeRange payment provenance', () => {
  it('separates every evidence class and never counts unproven money as cash', async () => {
    const summary = await summarizeRange(resolveRange('30d'));

    // Recognised sales still include the unproven rows.
    expect(summary.grossRevenueThb).toBe(260);

    // P3 only.
    expect(summary.externalReceivedThb).toBe(40);
    expect(summary.externalOrders).toBe(1);
    // P2.
    expect(summary.manualClaimThb).toBe(70);
    expect(summary.manualClaimOrders).toBe(1);
    // P1 failed + pending are recognised but unproven.
    expect(summary.unclassifiedRevenueThb).toBe(150);
    expect(summary.unclassifiedOrders).toBe(2);
    expect(summary.pendingVerificationRevenueThb).toBe(50);
    expect(summary.pendingVerificationOrders).toBe(1);
    expect(summary.failedAttemptRevenueThb).toBe(100);
    expect(summary.failedAttemptOrders).toBe(1);
    expect(summary.unverifiedRevenueThb).toBe(220);
    expect(summary.unverifiedOrders).toBe(3);

    // P4.
    expect(summary.walletDepositsThb).toBe(240);
    expect(summary.walletDepositsCount).toBe(3);
    expect(summary.walletDepositsVerifiedThb).toBe(200);
    expect(summary.walletDepositsVerifiedCount).toBe(1);
    expect(summary.walletDepositsManualThb).toBe(30);
    expect(summary.walletDepositsManualCount).toBe(1);
    expect(summary.walletDepositsUnverifiedThb).toBe(10);
    expect(summary.walletDepositsUnverifiedCount).toBe(1);
    expect(summary.adminGrantedCreditThb).toBe(50);
    expect(summary.refundCreditThb).toBe(15);

    // P5/P6.
    expect(summary.pendingTopUpThb).toBe(25);
    expect(summary.pendingTopUpCount).toBe(1);
    expect(summary.failedTopUpThb).toBe(5);
    expect(summary.failedTopUpCount).toBe(1);
    expect(summary.cashReceivedThb).toBe(40);
    expect(summary.verifiedIncomingCashThb).toBe(240);
    expect(summary.totalIncomingCashThb).toBe(280);
  });
});
