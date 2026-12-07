/**
 * FIN-01 on the real engine: recognised sales must not be reported as money
 * received.
 *
 * The defect seen in the client's document: an order an administrator settled
 * by hand (no bank reference) and a legacy completed order with no payment
 * attempt at all were both inside the dashboard's "revenue" figure, which the
 * screen read as money that came in. They are sales on paper; neither proves a
 * transfer.
 *
 * Contracts pinned here:
 *  1. A provider-settled order (succeeded attempt) counts as received.
 *  2. A wallet order counts as received once — its money arrived at top-up.
 *  3. A manual attempt WITHOUT a bank reference is unverified, not received.
 *  4. A revenue-status order with no attempt at all is unverified.
 *  5. All four still count towards recognised sales, so nothing is hidden.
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
const DAY = '2019-03-01';

async function makeCustomer(): Promise<string> {
  const customer = await prisma.customer.create({
    data: { email: `fin01-${stamp}-${customerIds.length}@example.test`, fullName: 'FIN-01 Rehearsal' },
    select: { id: true },
  });
  customerIds.push(customer.id);
  return customer.id;
}

async function makeOrder(args: {
  total: number;
  paymentMethod: string;
  attempt?: { gatewayName: string; ref: string | null };
}): Promise<string> {
  const customerId = await makeCustomer();
  const createdAt = new Date(`${DAY}T05:00:00.000Z`);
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

describe.skipIf(!loopback)('sales vs money received on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();
    await makeOrder({
      total: 100,
      paymentMethod: 'promptpay',
      attempt: { gatewayName: 'slip2go', ref: `FIN01-PROVIDER-${stamp}` },
    });
    await makeOrder({ total: 40, paymentMethod: 'wallet' });
    // The Build 739 manual-confirmation shape: settled by an operator, no
    // reference to any transfer.
    await makeOrder({
      total: 30,
      paymentMethod: 'manual_transfer',
      attempt: { gatewayName: 'manual', ref: null },
    });
    // Legacy completed row with no PaymentAttempt at all.
    await makeOrder({ total: 20, paymentMethod: 'promptpay' });
  });

  afterAll(async () => {
    if (orderIds.length > 0) {
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (customerIds.length > 0) {
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    }
    await prisma.$disconnect();
  });

  it('counts only proven payments and wallet debits as received', async () => {
    const summary = await summarizeRange(resolveRange('custom', DAY, DAY));

    expect(summary.ordersCount).toBe(4);
    // Recognised sales still include every revenue-status order.
    expect(summary.grossRevenueThb).toBe(190);
    // Money: provider attempt (100) + wallet (40); the operator assertion (30)
    // and the legacy row with no attempt (20) are NOT received.
    expect(summary.verifiedReceivedThb).toBe(100);
    expect(summary.verifiedOrders).toBe(1);
    expect(summary.walletReceivedThb).toBe(40);
    expect(summary.walletOrders).toBe(1);
    expect(summary.unverifiedRevenueThb).toBe(50);
    expect(summary.unverifiedOrders).toBe(2);
    expect(summary.cashReceivedThb).toBe(140);
  });
});
