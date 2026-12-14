/**
 * Ledger drill-down agrees with the summary (NK03-01 / NK04-01 / NK05-03).
 *
 * The ledger used to select every attempt and call any non-manual gateway
 * "provider verified", so a failed attempt and an admin-settled attempt both
 * printed as received money. This test drives the route with a mocked Prisma
 * layer and asserts one row per evidence class.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    order: { findMany: vi.fn() },
    topUpLog: { findMany: vi.fn() },
    refund: { findMany: vi.fn() },
  },
}));

const summaryStub = {
  grossRevenueThb: 0,
  externalReceivedThb: 0,
  walletFundedSalesThb: 0,
  manualClaimThb: 0,
  unclassifiedRevenueThb: 0,
  walletDepositsThb: 0,
  walletDepositsCount: 0,
  walletDepositsVerifiedThb: 0,
  walletDepositsVerifiedCount: 0,
  walletDepositsManualThb: 0,
  walletDepositsManualCount: 0,
  walletDepositsUnverifiedThb: 0,
  walletDepositsUnverifiedCount: 0,
  pendingTopUpThb: 0,
  pendingTopUpCount: 0,
  failedTopUpThb: 0,
  failedTopUpCount: 0,
  verifiedIncomingCashThb: 0,
  pendingVerificationRevenueThb: 0,
  pendingVerificationOrders: 0,
  failedAttemptRevenueThb: 0,
  failedAttemptOrders: 0,
  adminGrantedCreditThb: 0,
  refundCreditThb: 0,
  totalIncomingCashThb: 0,
  unverifiedRevenueThb: 0,
  grossProfitThb: 0,
  knownCostRevenueThb: 0,
  unknownCostRevenueThb: 0,
  recordedCostThb: 0,
  profitCoveragePct: 0,
  ordersCount: 0,
};

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/reports/financials', () => ({
  REVENUE_STATUSES: ['payment_confirmed', 'code_delivered', 'completed'],
  summarizeRange: vi.fn(async () => summaryStub),
}));
vi.mock('@/lib/adminRequest', () => ({ getAdminToken: vi.fn(() => 'token') }));
vi.mock('@/lib/rbac', () => ({
  checkPermission: vi.fn(async () => ({ allowed: true, payload: { sub: 'adm-1' } })),
}));

import { GET } from '@/app/api/v1/admin/finance/ledger/route';

const at = new Date('2026-12-01T05:00:00.000Z');

const orders = [
  {
    id: 'o-provider',
    orderNumber: 'NK-1',
    totalAmountThb: 100,
    paymentMethod: 'promptpay',
    status: 'completed',
    createdAt: at,
    paymentAttempts: [{ status: 'succeeded', gatewayName: 'slip2go', slipVerifiedBy: 'slip2go:auto' }],
  },
  {
    id: 'o-failed',
    orderNumber: 'NK-2',
    totalAmountThb: 90,
    paymentMethod: 'promptpay',
    status: 'completed',
    createdAt: at,
    paymentAttempts: [{ status: 'failed', gatewayName: 'omise' }],
  },
  {
    id: 'o-pending',
    orderNumber: 'NK-3',
    totalAmountThb: 80,
    paymentMethod: 'promptpay',
    status: 'completed',
    createdAt: at,
    paymentAttempts: [{ status: 'pending', gatewayName: 'omise' }],
  },
  {
    id: 'o-manual',
    orderNumber: 'NK-4',
    totalAmountThb: 70,
    paymentMethod: 'promptpay',
    status: 'completed',
    createdAt: at,
    paymentAttempts: [
      { status: 'succeeded', gatewayName: 'omise', slipVerifiedBy: 'admin:adm-1' },
    ],
  },
];

const topups = [
  {
    id: 't-provider',
    amountThb: 200,
    method: 'bank_transfer',
    status: 'completed',
    reference: null,
    slipVerifiedRef: 'P-1',
    slipVerifiedBy: 'slip2go:auto',
    createdAt: at,
    customer: { email: 'a@test.local' },
  },
  {
    id: 't-manual',
    amountThb: 30,
    method: 'bank_transfer',
    status: 'completed',
    reference: null,
    slipVerifiedRef: 'M-1',
    slipVerifiedBy: 'admin:adm-1',
    createdAt: at,
    customer: { email: 'b@test.local' },
  },
  {
    id: 't-legacy',
    amountThb: 10,
    method: 'manual',
    status: 'completed',
    reference: null,
    slipVerifiedRef: null,
    slipVerifiedBy: null,
    createdAt: at,
    customer: { email: 'c@test.local' },
  },
  {
    id: 't-pending',
    amountThb: 25,
    method: 'bank_transfer',
    status: 'pending',
    reference: null,
    slipVerifiedRef: null,
    slipVerifiedBy: null,
    createdAt: at,
    customer: { email: 'd@test.local' },
  },
  {
    id: 't-failed',
    amountThb: 5,
    method: 'bank_transfer',
    status: 'failed',
    reference: null,
    slipVerifiedRef: null,
    slipVerifiedBy: null,
    createdAt: at,
    customer: { email: 'e@test.local' },
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.order.findMany.mockImplementation(
    async (args: { where?: { slipImageUrl?: unknown } }) =>
      args.where?.slipImageUrl ? [] : orders,
  );
  prismaMock.topUpLog.findMany.mockResolvedValue(topups);
  prismaMock.refund.findMany.mockResolvedValue([]);
});

describe('finance ledger row evidence', () => {
  it('names every class by its real provenance', async () => {
    const req = new NextRequest('http://localhost/api/v1/admin/finance/ledger?range=all');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { rows: { id: string; kind: string }[] };
    const kindOf = new Map(body.rows.map((row) => [row.id, row.kind]));

    expect(kindOf.get('order:o-provider')).toBe('external');
    expect(kindOf.get('order:o-manual')).toBe('manual_claim');
    expect(kindOf.get('order:o-pending')).toBe('verification_pending');
    expect(kindOf.get('order:o-failed')).toBe('failed_payment');

    expect(kindOf.get('topup:t-provider')).toBe('deposit');
    expect(kindOf.get('topup:t-manual')).toBe('deposit_manual');
    expect(kindOf.get('topup:t-legacy')).toBe('deposit_unverified');
    expect(kindOf.get('topup:t-pending')).toBe('deposit_pending');
    expect(kindOf.get('topup:t-failed')).toBe('deposit_failed');
  });
});
