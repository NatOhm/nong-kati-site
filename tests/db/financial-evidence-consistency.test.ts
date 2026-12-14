/**
 * One payment-evidence verdict across all three financial surfaces.
 *
 * Unit tests prove the classifier; this suite proves the SURFACES agree on a
 * real MariaDB: `summarizeRange`, `GET /admin/finance/ledger` and
 * `GET /admin/dashboard` read the same rows and must produce the same classes
 * and the same money.
 *
 * Fixtures (all synthetic, per-run suffix, removed afterwards):
 *   provider verified order | manual-settled provider order | failed attempt |
 *   pending attempt | legacy order with no attempt |
 *   provider top-up | admin-approved top-up | legacy completed top-up |
 *   pending top-up | failed top-up.
 *
 * Refuses a non-loopback database. Excluded from `npm test`; run with
 * `npm run test:db`.
 */
import { NextRequest } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { issueAdminJwt } from '@/lib/jwt';
import { resolveRange } from '@/lib/reports/dateRange';
import { summarizeRange } from '@/lib/reports/financials';
import { ALL_PERMISSIONS } from '@/types/auth';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const DAY = '2019-06-02';
const AT = new Date(`${DAY}T05:00:00.000Z`);

const customerIds: string[] = [];
const orderIds: string[] = [];
const topUpIds: string[] = [];
let adminId = '';

async function makeCustomer(): Promise<string> {
  const row = await prisma.customer.create({
    data: { email: `evidence-${stamp}-${customerIds.length}@example.test` },
    select: { id: true },
  });
  customerIds.push(row.id);
  return row.id;
}

async function makeOrder(args: {
  total: number;
  method: string;
  attempt?: {
    status: string;
    gatewayName: string;
    slipVerifiedBy?: string | null;
    ref?: string | null;
  };
}): Promise<string> {
  const customerId = await makeCustomer();
  const order = await prisma.order.create({
    data: {
      orderNumber: `NK-EVID-${stamp}-${orderIds.length}`,
      confirmationUuid: crypto.randomUUID(),
      customerEmail: 'evidence@example.test',
      customerId,
      status: 'completed',
      completedAt: AT,
      createdAt: AT,
      paymentMethod: args.method,
      subtotalThb: args.total,
      vatAmountThb: 0,
      totalAmountThb: args.total,
      tosAcceptedAt: AT,
    },
    select: { id: true },
  });
  orderIds.push(order.id);
  if (args.attempt) {
    await prisma.paymentAttempt.create({
      data: {
        orderId: order.id,
        paymentMethod: 'promptpay',
        gatewayName: args.attempt.gatewayName,
        amountThb: args.total,
        status: args.attempt.status,
        slipVerifiedRef: args.attempt.ref ?? null,
        slipVerifiedAt: args.attempt.ref ? AT : null,
        slipVerifiedBy: args.attempt.slipVerifiedBy ?? null,
        webhookReceivedAt: AT,
      },
    });
  }
  return order.id;
}

async function makeTopUp(args: {
  amount: number;
  method: string;
  status: string;
  ref?: string | null;
  verifiedBy?: string | null;
}): Promise<string> {
  const customerId = await makeCustomer();
  const row = await prisma.topUpLog.create({
    data: {
      customerId,
      amountThb: args.amount,
      method: args.method,
      status: args.status,
      reference: null,
      slipVerifiedRef: args.ref ?? null,
      slipVerifiedAt: args.ref ? AT : null,
      slipVerifiedBy: args.verifiedBy ?? null,
      createdAt: AT,
    },
    select: { id: true },
  });
  topUpIds.push(row.id);
  return row.id;
}

const ids: Record<string, string> = {};

describe.skipIf(!loopback)('financial evidence agrees on the real engine', () => {
  let token = '';

  beforeAll(async () => {
    await prisma.$connect();

    const admin = await prisma.adminUser.create({
      data: {
        email: `evidence-admin-${stamp}@test.local`,
        fullName: 'Evidence Consistency',
        role: 'super_admin',
        status: 'active',
        passwordHash: 'unused-in-this-suite',
      },
      select: { id: true, email: true },
    });
    adminId = admin.id;
    token = await issueAdminJwt(admin.id, admin.email, 'super_admin', [...ALL_PERMISSIONS]);

    ids['providerOrder'] = await makeOrder({
      total: 100,
      method: 'promptpay',
      attempt: { status: 'succeeded', gatewayName: 'slip2go', slipVerifiedBy: 'slip2go:auto' },
    });
    ids['manualOrder'] = await makeOrder({
      total: 70,
      method: 'promptpay',
      attempt: {
        status: 'succeeded',
        gatewayName: 'omise',
        slipVerifiedBy: 'admin:adm-1',
        ref: `EVID-M-${stamp}`,
      },
    });
    ids['failedOrder'] = await makeOrder({
      total: 90,
      method: 'promptpay',
      attempt: { status: 'failed', gatewayName: 'omise' },
    });
    ids['pendingOrder'] = await makeOrder({
      total: 60,
      method: 'promptpay',
      attempt: { status: 'pending', gatewayName: 'omise' },
    });
    ids['legacyOrder'] = await makeOrder({ total: 30, method: 'promptpay' });

    ids['providerTopUp'] = await makeTopUp({
      amount: 200,
      method: 'bank_transfer',
      status: 'completed',
      ref: `EVID-P-${stamp}`,
      verifiedBy: 'slip2go:auto',
    });
    ids['manualTopUp'] = await makeTopUp({
      amount: 30,
      method: 'bank_transfer',
      status: 'completed',
      ref: `EVID-A-${stamp}`,
      verifiedBy: 'admin:adm-1',
    });
    ids['legacyTopUp'] = await makeTopUp({
      amount: 10,
      method: 'manual',
      status: 'completed',
    });
    ids['pendingTopUp'] = await makeTopUp({
      amount: 25,
      method: 'bank_transfer',
      status: 'pending',
    });
    ids['failedTopUp'] = await makeTopUp({
      amount: 5,
      method: 'bank_transfer',
      status: 'failed',
    });
  });

  afterAll(async () => {
    if (orderIds.length > 0) {
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (topUpIds.length > 0) {
      await prisma.topUpLog.deleteMany({ where: { id: { in: topUpIds } } });
    }
    if (customerIds.length > 0) {
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    }
    if (adminId) {
      await prisma.adminUser.deleteMany({ where: { id: adminId } });
    }
    await prisma.$disconnect();
  });

  it('summary, ledger and dashboard classify the same rows identically', async () => {
    const summary = await summarizeRange(resolveRange('custom', DAY, DAY));

    const ledgerReq = new NextRequest(
      `http://localhost/api/v1/admin/finance/ledger?range=custom&from=${DAY}&to=${DAY}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    const { GET: ledgerGet } = await import('@/app/api/v1/admin/finance/ledger/route');
    const ledgerRes = await ledgerGet(ledgerReq);
    expect(ledgerRes.status).toBe(200);
    const ledger = (await ledgerRes.json()) as {
      rows: { id: string; kind: string }[];
      summary: Record<string, number>;
    };

    const dashReq = new NextRequest(
      `http://localhost/api/v1/admin/dashboard?range=custom&from=${DAY}&to=${DAY}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    const { GET: dashGet } = await import('@/app/api/v1/admin/dashboard/route');
    const dashRes = await dashGet(dashReq);
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as {
      revenue: Record<string, number>;
    };

    // ── Summary (the single owner) ────────────────────────────────────────
    expect(summary.externalReceivedThb).toBe(100);
    expect(summary.manualClaimThb).toBe(70);
    expect(summary.unclassifiedRevenueThb).toBe(180); // failed 90 + pending 60 + legacy 30
    expect(summary.failedAttemptRevenueThb).toBe(90);
    expect(summary.pendingVerificationRevenueThb).toBe(60);
    expect(summary.walletDepositsThb).toBe(240);
    expect(summary.walletDepositsVerifiedThb).toBe(200);
    expect(summary.walletDepositsManualThb).toBe(30);
    expect(summary.walletDepositsUnverifiedThb).toBe(10);
    expect(summary.pendingTopUpThb).toBe(25);
    expect(summary.failedTopUpThb).toBe(5);
    expect(summary.verifiedIncomingCashThb).toBe(300);

    // ── Ledger rows: one class per fixture ────────────────────────────────
    const kindOf = new Map(ledger.rows.map((row) => [row.id, row.kind]));
    expect(kindOf.get(`order:${ids['providerOrder']}`)).toBe('external');
    expect(kindOf.get(`order:${ids['manualOrder']}`)).toBe('manual_claim');
    expect(kindOf.get(`order:${ids['failedOrder']}`)).toBe('failed_payment');
    expect(kindOf.get(`order:${ids['pendingOrder']}`)).toBe('verification_pending');
    expect(kindOf.get(`order:${ids['legacyOrder']}`)).toBe('unclassified');
    expect(kindOf.get(`topup:${ids['providerTopUp']}`)).toBe('deposit');
    expect(kindOf.get(`topup:${ids['manualTopUp']}`)).toBe('deposit_manual');
    expect(kindOf.get(`topup:${ids['legacyTopUp']}`)).toBe('deposit_unverified');
    expect(kindOf.get(`topup:${ids['pendingTopUp']}`)).toBe('deposit_pending');
    expect(kindOf.get(`topup:${ids['failedTopUp']}`)).toBe('deposit_failed');

    // ── Ledger summary equals the summary ─────────────────────────────────
    expect(ledger.summary['externalReceived']).toBe(summary.externalReceivedThb);
    expect(ledger.summary['manualClaim']).toBe(summary.manualClaimThb);
    expect(ledger.summary['unclassifiedRevenue']).toBe(summary.unclassifiedRevenueThb);
    expect(ledger.summary['walletDeposits']).toBe(summary.walletDepositsThb);
    expect(ledger.summary['walletDepositsVerified']).toBe(summary.walletDepositsVerifiedThb);
    expect(ledger.summary['walletDepositsManual']).toBe(summary.walletDepositsManualThb);
    expect(ledger.summary['walletDepositsUnverified']).toBe(summary.walletDepositsUnverifiedThb);
    expect(ledger.summary['pendingTopUp']).toBe(summary.pendingTopUpThb);
    expect(ledger.summary['failedTopUp']).toBe(summary.failedTopUpThb);
    expect(ledger.summary['verifiedIncomingCash']).toBe(summary.verifiedIncomingCashThb);

    // ── Dashboard carries the same numbers ────────────────────────────────
    expect(dash.revenue['verifiedReceived']).toBe(summary.externalReceivedThb);
    expect(dash.revenue['manualClaim']).toBe(summary.manualClaimThb);
    expect(dash.revenue['unclassifiedRevenue']).toBe(summary.unclassifiedRevenueThb);
    expect(dash.revenue['walletDeposits']).toBe(summary.walletDepositsThb);
    expect(dash.revenue['walletDepositsVerified']).toBe(summary.walletDepositsVerifiedThb);
    expect(dash.revenue['walletDepositsManual']).toBe(summary.walletDepositsManualThb);
    expect(dash.revenue['walletDepositsUnverified']).toBe(summary.walletDepositsUnverifiedThb);
    expect(dash.revenue['pendingTopUp']).toBe(summary.pendingTopUpThb);
    expect(dash.revenue['failedTopUp']).toBe(summary.failedTopUpThb);
    expect(dash.revenue['verifiedIncomingCash']).toBe(summary.verifiedIncomingCashThb);
    expect(dash.revenue['cashReceived']).toBe(100);
  });
});
