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
 *   3. A manual confirmation records its reference on the SAME column and
 *      index, so a hand confirmation cannot reuse another order's transfer —
 *      including when the two confirmations run concurrently.
 *   4. (Removed 2026-11-30) The old third claim asserted the opposite: the
 *      manual path wrote no reference at all. That gap is closed now, so the
 *      assertion moved from "the index cannot see it" to "the index refuses".
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`); run with
 * `npm run test:db`. The spec refuses a non-loopback host.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { settleManualPayment } from '@/lib/payment/manualConfirmation';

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

  it('records the manual confirmation reference and refuses it to a second order', async () => {
    const first = await makeOrder();
    const second = await makeOrder();
    const ref = `PINV-${crypto.randomUUID()}`;

    // The shape `/admin/orders/[id]/verify-payment` now writes: settle through
    // `settleManualPayment`, inside the confirmation transaction.
    const one = await prisma.$transaction((tx) =>
      settleManualPayment(tx, { orderId: first, amountThb: 9, bankRef: ref, verifiedBy: 'admin:a' }),
    );
    expect(one.ok).toBe(true);

    const two = await prisma.$transaction((tx) =>
      settleManualPayment(tx, { orderId: second, amountThb: 9, bankRef: ref, verifiedBy: 'admin:b' }),
    );
    expect(two).toEqual({ ok: false, reason: 'BANK_REF_ALREADY_USED' });
    expect(await prisma.paymentAttempt.count({ where: { slipVerifiedRef: ref } })).toBe(1);
  });

  it('lets exactly one of two CONCURRENT confirmations take the reference', async () => {
    const first = await makeOrder();
    const second = await makeOrder();
    const ref = `PINV-${crypto.randomUUID()}`;

    // Both transactions read "nobody holds it" before either writes, so the
    // pre-check cannot be the thing that decides — the unique index is. A
    // loser must reject (P2002 surfaces from settleManualPayment's write) and
    // leave nothing settled behind.
    const settle = (orderId: string) =>
      prisma
        .$transaction((tx) =>
          settleManualPayment(tx, { orderId, amountThb: 9, bankRef: ref, verifiedBy: 'admin:race' }),
        )
        .then((result) => ({ ok: true as const, result }))
        .catch((e: unknown) => ({ ok: false as const, e }));

    const [a, b] = await Promise.all([settle(first), settle(second)]);
    const winners = [a, b].filter((r) => r.ok && r.result.ok);
    expect(winners).toHaveLength(1);

    const loser = [a, b].find((r) => r !== winners[0]);
    // Either the pre-check saw the winner's committed row or the index refused
    // the write — both are refusals, neither may look like a success.
    expect(loser).toBeDefined();
    if (loser && loser.ok) {
      expect(loser.result).toEqual({ ok: false, reason: 'BANK_REF_ALREADY_USED' });
    } else if (loser) {
      expect(isUniqueViolation(loser.e)).toBe(true);
    }

    expect(await prisma.paymentAttempt.count({ where: { slipVerifiedRef: ref } })).toBe(1);
    const settled = await prisma.paymentAttempt.findMany({
      where: { orderId: { in: [first, second] } },
      select: { status: true },
    });
    expect(settled.filter((row) => row.status === 'succeeded')).toHaveLength(1);
  });

  it('keeps existing payments valid: the index allows many rows with no reference', async () => {
    // Backward compatibility. Every attempt settled before this change — and
    // every QR/wallet attempt that never carries a bank reference — holds
    // NULL, and MySQL's UNIQUE permits many NULLs. Requiring a reference on a
    // NEW settlement must not invalidate or collide with what is already
    // recorded.
    const first = await makeOrder();
    const second = await makeOrder();
    for (const orderId of [first, second]) {
      await prisma.paymentAttempt.create({
        data: { ...attemptData(orderId), status: 'succeeded', slipVerifiedBy: 'admin:legacy' },
      });
    }

    const rows = await prisma.paymentAttempt.findMany({
      where: { orderId: { in: [first, second] } },
      select: { slipVerifiedRef: true, status: true },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.slipVerifiedRef === null)).toBe(true);
    expect(rows.every((row) => row.status === 'succeeded')).toBe(true);
  });
});
