/**
 * FIN-01 on the real engine: recognised sales, external payments, wallet
 * purchases and wallet deposits are four different things.
 *
 * Client feedback 2026-12-07: a ฿40 wallet-funded purchase was reported as
 * incoming cash. It is not — the money arrived when the wallet was topped up.
 * A manually typed bank reference is also not proof that money arrived.
 *
 * Contracts pinned here:
 *  1. A provider-settled order (succeeded attempt) counts as external received.
 *  2. A wallet order is a SALE paid from credit — never incoming cash.
 *  3. A manual attempt, even with a reference, is an unproven claim.
 *  4. A revenue-status order with no attempt at all is unclassified legacy.
 *  5. A zero-charge order is complimentary and creates no sales revenue.
 *  6. Completed top-ups are deposits, separate from sales; admin-granted
 *     credit is not customer money, and a top-up without a provider reference
 *     is reported as unverified provenance.
 *  7. One top-up followed by a wallet purchase counts as money in EXACTLY once.
 *
 * Excluded from `npm test` (see vitest.db.config.ts); run with `npm run test:db`.
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { resolveRange } from '@/lib/reports/dateRange';
import { summarizeRange } from '@/lib/reports/financials';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const orderIds: string[] = [];
const customerIds: string[] = [];
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function makeCustomer(): Promise<string> {
  const customer = await prisma.customer.create({
    data: {
      email: `fin01-${stamp}-${customerIds.length}@example.test`,
      fullName: 'FIN-01 Rehearsal',
    },
    select: { id: true },
  });
  customerIds.push(customer.id);
  return customer.id;
}

async function makeOrder(args: {
  day: string;
  total: number;
  paymentMethod: string;
  attempt?: { gatewayName: string; ref: string | null };
}): Promise<string> {
  const customerId = await makeCustomer();
  const createdAt = new Date(`${args.day}T05:00:00.000Z`);
  const order = await prisma.order.create({
    data: {
      orderNumber: `NK-FIN01-${stamp}-${orderIds.length}`,
      confirmationUuid: crypto.randomUUID(),
      customerEmail: 'fin01@example.test',
      customerId,
      status: 'completed',
      completedAt: createdAt,
      createdAt,
      paymentMethod: args.paymentMethod,
      subtotalThb: args.total,
      vatAmountThb: 0,
      totalAmountThb: args.total,
      tosAcceptedAt: createdAt,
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
        status: 'succeeded',
        slipVerifiedRef: args.attempt.ref,
        slipVerifiedAt: args.attempt.ref ? createdAt : null,
        webhookReceivedAt: createdAt,
      },
    });
  }
  return order.id;
}

async function makeTopUp(args: {
  customerId: string;
  day: string;
  amount: number;
  method: string;
  ref: string | null;
}): Promise<void> {
  await prisma.topUpLog.create({
    data: {
      customerId: args.customerId,
      amountThb: args.amount,
      method: args.method,
      status: 'completed',
      reference: args.ref,
      slipVerifiedRef: args.ref,
      slipVerifiedAt: args.ref ? new Date(`${args.day}T05:00:00.000Z`) : null,
      // Provider provenance: the verifier marker, not the ref (which is only a
      // duplicate-prevention claim and is also written by manual approval).
      slipVerifiedBy: args.ref ? 'slip2go:auto' : null,
      createdAt: new Date(`${args.day}T05:00:00.000Z`),
    },
  });
}

describe.skipIf(!loopback)('sales, payments and wallet money on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();
    const depositCustomer = await makeCustomer();
    await makeOrder({
      day: '2019-03-01',
      total: 100,
      paymentMethod: 'promptpay',
      attempt: { gatewayName: 'slip2go', ref: `FIN01-PROVIDER-${stamp}` },
    });
    await makeOrder({ day: '2019-03-01', total: 40, paymentMethod: 'wallet' });
    // The Build 739 manual-confirmation shape: an operator typed a reference.
    await makeOrder({
      day: '2019-03-01',
      total: 30,
      paymentMethod: 'manual_transfer',
      attempt: { gatewayName: 'manual', ref: `FIN01-MANUAL-${stamp}` },
    });
    // Legacy completed row with no PaymentAttempt at all.
    await makeOrder({ day: '2019-03-01', total: 20, paymentMethod: 'promptpay' });
    // Admin-granted / complimentary delivery: fulfilment, no charge, no sales.
    await makeOrder({ day: '2019-03-01', total: 0, paymentMethod: 'manual_transfer' });
    // The ฿100 that funded the wallet purchase above, arriving the same day.
    await makeTopUp({
      customerId: depositCustomer,
      day: '2019-03-01',
      amount: 100,
      method: 'bank_transfer',
      ref: `FIN01-DEPOSIT-${stamp}`,
    });
  });

  afterAll(async () => {
    if (customerIds.length > 0) {
      await prisma.topUpLog.deleteMany({ where: { customerId: { in: customerIds } } });
    }
    if (orderIds.length > 0) {
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (customerIds.length > 0) {
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    }
    await prisma.$disconnect();
  });

  it('splits sales, external payment, wallet purchase and deposit', async () => {
    const summary = await summarizeRange(resolveRange('custom', '2019-03-01', '2019-03-01'));

    expect(summary.ordersCount).toBe(5);
    // Recognised sales still include every charged revenue-status order; the
    // ฿0 complimentary row adds nothing.
    expect(summary.grossRevenueThb).toBe(190);
    expect(summary.complimentaryOrders).toBe(1);
    // Only the provider attempt proves external money.
    expect(summary.externalReceivedThb).toBe(100);
    expect(summary.externalOrders).toBe(1);
    // The wallet purchase is a sale, not a deposit of new money.
    expect(summary.walletFundedSalesThb).toBe(40);
    expect(summary.walletOrders).toBe(1);
    expect(summary.walletDepositsThb).toBe(100);
    expect(summary.walletDepositsCount).toBe(1);
    expect(summary.walletDepositsUnverifiedThb).toBe(0);
    // The manual reference is a claim; the legacy row has no provenance.
    expect(summary.manualClaimThb).toBe(30);
    expect(summary.manualClaimOrders).toBe(1);
    expect(summary.unclassifiedRevenueThb).toBe(20);
    expect(summary.unclassifiedOrders).toBe(1);
    expect(summary.unverifiedRevenueThb).toBe(50);
    expect(summary.unverifiedOrders).toBe(2);
    // Cash for orders is external only; total money in adds today's deposit.
    expect(summary.cashReceivedThb).toBe(100);
    expect(summary.totalIncomingCashThb).toBe(200);
  });
});

describe.skipIf(!loopback)('top-up followed by wallet spending', () => {
  const day = '2019-04-01';

  beforeAll(async () => {
    await prisma.$connect();
    const customer = await makeCustomer();
    await makeTopUp({
      customerId: customer,
      day,
      amount: 100,
      method: 'bank_transfer',
      ref: `FIN01-TOPSPEND-${stamp}`,
    });
    await makeOrder({ day, total: 40, paymentMethod: 'wallet' });
  });

  afterAll(async () => {
    if (customerIds.length > 0) {
      await prisma.topUpLog.deleteMany({ where: { customerId: { in: customerIds } } });
    }
    if (orderIds.length > 0) {
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (customerIds.length > 0) {
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    }
    await prisma.$disconnect();
  });

  it('counts the deposit once and never treats the debit as new cash', async () => {
    const summary = await summarizeRange(resolveRange('custom', day, day));

    expect(summary.grossRevenueThb).toBe(40);
    expect(summary.walletFundedSalesThb).toBe(40);
    expect(summary.walletDepositsThb).toBe(100);
    expect(summary.cashReceivedThb).toBe(0);
    // 100, not 140: the same ฿100 must not be counted again when it is spent.
    expect(summary.totalIncomingCashThb).toBe(100);
  });
});

describe.skipIf(!loopback)('historical and granted credit', () => {
  const day = '2019-05-01';

  beforeAll(async () => {
    await prisma.$connect();
    const customer = await makeCustomer();
    // Legacy manual approval: credited, but no provider reference exists.
    await makeTopUp({
      customerId: customer,
      day,
      amount: 25,
      method: 'manual',
      ref: null,
    });
    // Staff-granted credit is not customer money.
    await makeTopUp({
      customerId: customer,
      day,
      amount: 50,
      method: 'admin_credit',
      ref: null,
    });
  });

  afterAll(async () => {
    if (customerIds.length > 0) {
      await prisma.topUpLog.deleteMany({ where: { customerId: { in: customerIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    }
    await prisma.$disconnect();
  });

  it('reports untrusted top-ups and granted credit without inflating cash', async () => {
    const summary = await summarizeRange(resolveRange('custom', day, day));

    expect(summary.walletDepositsThb).toBe(25);
    expect(summary.walletDepositsUnverifiedThb).toBe(25);
    expect(summary.walletDepositsUnverifiedCount).toBe(1);
    expect(summary.adminGrantedCreditThb).toBe(50);
    expect(summary.cashReceivedThb).toBe(0);
    expect(summary.totalIncomingCashThb).toBe(25);
  });
});
