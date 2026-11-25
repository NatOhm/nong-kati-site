/**
 * Real-engine proof for the bank-reference invariants (audit 2026-11-25, §6).
 *
 * `npm test` mocks Prisma, so it can only show what the ROUTE does with a fake
 * transaction. The claims below are about what MariaDB does:
 *
 *   1. A confirmation that rolls back (the `confirmVerifiedSlip` catch path:
 *      stock shortage, delivery write failure, an expired transaction) must
 *      leave the bank reference FREE — a proven payment that failed to record
 *      is recoverable, not poisoned.
 *   2. Once a reference IS recorded, no second order can take it, so one
 *      transfer can never confirm two orders (the duplicate-payment guard the
 *      customer retry meets).
 *   3. A manual confirmation records no reference at all — the documented gap,
 *      asserted here so it stays visible instead of being assumed covered.
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`); run with
 * `npm run test:db`. The spec refuses a non-loopback host.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const orderIds: string[] = [];

async function makeOrder(): Promise<string> {
  const order = await prisma.order.create({
    data: {
      // `confirmationUuid` is unique-but-defaulted to '' — two rows with the
      // default would collide, so every audit order carries its own.
      orderNumber: `NK-PINV-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      confirmationUuid: crypto.randomUUID(),
      customerEmail: 'audit@example.test',
      subtotalThb: 9,
      vatAmountThb: 0,
      totalAmountThb: 9,
      tosAcceptedAt: new Date(),
    },
    select: { id: true },
  });
  orderIds.push(order.id);
  return order.id;
}

function attemptData(orderId: string, ref?: string) {
  return {
    orderId,
    paymentMethod: 'promptpay',
    gatewayName: 'slip2go',
    amountThb: 9,
    status: 'pending',
    ...(ref ? { slipVerifiedRef: ref } : {}),
  };
}

/** True when the rejection is the engine's unique-constraint violation. */
function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

describe.skipIf(!loopback)('bank-reference invariants on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (orderIds.length > 0) {
      // PaymentAttempt → Order is `onDelete: Restrict`: children first.
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    await prisma.$disconnect();
  });

  it('frees the reference when the confirmation rolls back, so a later retry settles', async () => {
    const orderId = await makeOrder();
    const attempt = await prisma.paymentAttempt.create({ data: attemptData(orderId) });
    const ref = `PINV-${crypto.randomUUID()}`;

    // Exactly the shape of `confirmVerifiedSlip`: settle the attempt, then the
    // rest of the work throws (stock shortage / delivery failure / P2028).
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: 'succeeded', slipVerifiedRef: ref, slipVerifiedAt: new Date() },
        });
        throw new Error('DELIVERY_FAILED');
      }),
    ).rejects.toThrow('DELIVERY_FAILED');

    // Rolled back means the reference is not held by anyone — the customer's
    // money is still provable on a retry instead of being unusable forever.
    expect(await prisma.paymentAttempt.count({ where: { slipVerifiedRef: ref } })).toBe(0);

    const retried = await prisma.$transaction(async (tx) => {
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: 'succeeded', slipVerifiedRef: ref, slipVerifiedAt: new Date() },
      });
      return tx.paymentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
        select: { status: true, slipVerifiedRef: true },
      });
    });
    expect(retried.status).toBe('succeeded');
    expect(retried.slipVerifiedRef).toBe(ref);
  });

  it('refuses the same reference to a second order once it is recorded', async () => {
    const first = await makeOrder();
    const second = await makeOrder();
    const ref = `PINV-${crypto.randomUUID()}`;

    await prisma.paymentAttempt.create({
      data: { ...attemptData(first, ref), status: 'succeeded' },
    });

    // The customer retry a second upload would cause: the engine, not the
    // route, is what stops one transfer from confirming two orders.
    const failure = await prisma.paymentAttempt
      .create({ data: attemptData(second, ref) })
      .then(() => null)
      .catch((e: unknown) => e);

    expect(isUniqueViolation(failure)).toBe(true);
    expect(await prisma.paymentAttempt.count({ where: { slipVerifiedRef: ref } })).toBe(1);
  });

  it('records NO reference on a manual confirmation — the documented gap, not a guarantee', async () => {
    const first = await makeOrder();
    const second = await makeOrder();

    // `/admin/orders/[id]/verify-payment` settles an order without a provider
    // read, so it writes no `slipVerifiedRef`. Two hand-confirmations of the
    // same transfer are therefore indistinguishable to the database.
    await prisma.paymentAttempt.create({
      data: { ...attemptData(first), status: 'succeeded', slipVerifiedBy: 'admin:manual' },
    });
    await prisma.paymentAttempt.create({
      data: { ...attemptData(second), status: 'succeeded', slipVerifiedBy: 'admin:manual' },
    });

    const rows = await prisma.paymentAttempt.findMany({
      where: { orderId: { in: [first, second] } },
      select: { slipVerifiedRef: true },
    });
    expect(rows).toHaveLength(2);
    // Asserted so the gap stays visible: the unique index does not protect the
    // manual path. Closing it needs a required bank-reference field, which is a
    // product change, not a test change.
    expect(rows.every((r) => r.slipVerifiedRef === null)).toBe(true);
  });
});
