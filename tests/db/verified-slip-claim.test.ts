/**
 * Real-engine proof for the global bank-reference claim (Update 01 acceptance).
 *
 * `npm test` mocks Prisma, so it can show what the ROUTE does with a fake
 * transaction but not what MariaDB does when two money movements race one
 * reference. These claims need the engine:
 *
 *   1. A reference that ALREADY settled an order before this release (a plain
 *      `PaymentAttempt.slipVerifiedRef`, with the migration's claim backfill)
 *      cannot settle a top-up afterwards.
 *   2. A historical manually approved top-up cannot be redeemed by an order.
 *   3. Manual order confirmation cannot bypass the same global guard.
 *   4. Automatic and manual approval of ONE top-up credit exactly once.
 *   5. Order and top-up redeeming the same transfer concurrently: one wins.
 *   6. Normalisation (case / inner whitespace) produces the same key.
 *   7. A transaction that fails after claiming rolls the claim back, so a
 *      retry is not poisoned.
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`); run with `npm run
 * test:db`. Refuses a non-loopback host.
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { settleManualPayment } from '@/lib/payment/manualConfirmation';
import { claimVerifiedSlip, normalizeClaimRef } from '@/lib/payment/verifiedSlipClaim';
import { incrementWalletBalance } from '@/lib/walletCredit';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const customerIds: string[] = [];
const orderIds: string[] = [];
const topupIds: string[] = [];
const refs: string[] = [];

function uniqRef(): string {
  const ref = `VSC-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  refs.push(ref);
  return ref;
}

async function makeCustomer(wallet = 0): Promise<string> {
  const customer = await prisma.customer.create({
    data: {
      email: `vsc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`,
      fullName: 'Claim Rehearsal',
      walletBalanceThb: wallet,
    },
    select: { id: true },
  });
  customerIds.push(customer.id);
  return customer.id;
}

async function makeOrder(customerId: string): Promise<string> {
  const order = await prisma.order.create({
    data: {
      orderNumber: `NK-VSC-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      confirmationUuid: crypto.randomUUID(),
      customerEmail: 'vsc@example.test',
      customerId,
      subtotalThb: 50,
      vatAmountThb: 0,
      totalAmountThb: 50,
      tosAcceptedAt: new Date(),
    },
    select: { id: true },
  });
  orderIds.push(order.id);
  return order.id;
}

async function makeTopup(customerId: string, ref?: string, status = 'pending'): Promise<string> {
  const topup = await prisma.topUpLog.create({
    data: {
      customerId,
      amountThb: 50,
      method: 'bank_transfer',
      status,
      ...(ref ? { slipVerifiedRef: ref, slipVerifiedAt: new Date() } : {}),
    },
    select: { id: true },
  });
  topupIds.push(topup.id);
  return topup.id;
}

/** What the deployment migration writes for a pre-release settlement. */
async function backfillHistoricalClaim(ref: string, workflow: 'order' | 'topup', refId: string) {
  await prisma.verifiedSlipClaim.create({
    data: { ref: normalizeClaimRef(ref), workflow, refId, amountThb: 50 },
  });
}

async function balanceOf(customerId: string): Promise<number> {
  const row = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { walletBalanceThb: true },
  });
  return Number(row.walletBalanceThb);
}

describe.skipIf(!loopback)('global bank-reference claim on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (refs.length > 0) {
      await prisma.verifiedSlipClaim.deleteMany({ where: { ref: { in: refs.map(normalizeClaimRef) } } });
    }
    if (topupIds.length > 0) await prisma.topUpLog.deleteMany({ where: { id: { in: topupIds } } });
    if (orderIds.length > 0) {
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (customerIds.length > 0) await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    await prisma.$disconnect();
  });

  it('refuses a reference that already settled an order before the upgrade', async () => {
    const customerId = await makeCustomer();
    const orderId = await makeOrder(customerId);
    const topupId = await makeTopup(customerId);
    const ref = uniqRef();

    // Build 739 state: the attempt holds the reference, the new claim table was
    // empty until the migration backfilled it.
    await prisma.paymentAttempt.create({
      data: {
        orderId,
        paymentMethod: 'promptpay',
        gatewayName: 'slip2go',
        amountThb: 50,
        status: 'succeeded',
        slipVerifiedRef: ref,
        slipVerifiedAt: new Date(),
      },
    });
    await backfillHistoricalClaim(ref, 'order', orderId);

    const result = await prisma.$transaction((tx) =>
      claimVerifiedSlip(tx, { ref, workflow: 'topup', refId: topupId, amountThb: 50 }),
    );
    expect(result).toEqual({ ok: false, holder: { workflow: 'order', refId: orderId } });
    expect(await prisma.topUpLog.findUniqueOrThrow({ where: { id: topupId } })).toMatchObject({
      status: 'pending',
      slipVerifiedRef: null,
    });
  });

  it('refuses an order the reference of a historical manual top-up', async () => {
    const customerId = await makeCustomer(100);
    const orderId = await makeOrder(customerId);
    const ref = uniqRef();
    const topupId = await makeTopup(customerId, ref, 'completed');
    await backfillHistoricalClaim(ref, 'topup', topupId);

    const settlement = await prisma.$transaction((tx) =>
      settleManualPayment(tx, {
        orderId,
        amountThb: 50,
        bankRef: ref,
        verifiedBy: 'admin:rehearsal',
      }),
    );
    expect(settlement).toEqual({ ok: false, reason: 'BANK_REF_ALREADY_USED' });
    expect(await prisma.paymentAttempt.count({ where: { orderId } })).toBe(0);
  });

  it('manual order confirmation cannot bypass a claim an order already holds', async () => {
    const customerId = await makeCustomer();
    const first = await makeOrder(customerId);
    const second = await makeOrder(customerId);
    const ref = uniqRef();
    await backfillHistoricalClaim(ref, 'order', first);

    const settlement = await prisma.$transaction((tx) =>
      settleManualPayment(tx, {
        orderId: second,
        amountThb: 50,
        bankRef: ref,
        verifiedBy: 'admin:rehearsal',
      }),
    );
    expect(settlement).toEqual({ ok: false, reason: 'BANK_REF_ALREADY_USED' });
  });

  it('credits ONE top-up when automatic and manual approval race', async () => {
    const customerId = await makeCustomer(10);
    const topupId = await makeTopup(customerId);
    const ref = uniqRef();

    // The automatic path's shape: claim + CAS pending→completed + credit.
    const automatic = () =>
      prisma
        .$transaction(async (tx) => {
          const claim = await claimVerifiedSlip(tx, {
            ref,
            workflow: 'topup',
            refId: topupId,
            amountThb: 50,
          });
          if (!claim.ok) throw new Error('DUPLICATE_REF');
          const moved = await tx.topUpLog.updateMany({
            where: { id: topupId, status: 'pending' },
            data: { status: 'completed', slipVerifiedRef: ref, slipVerifiedAt: new Date() },
          });
          if (moved.count !== 1) throw new Error('ALREADY_REVIEWED');
          return incrementWalletBalance(tx, customerId, 50);
        })
        .then((balance) => ({ ok: true as const, balance }))
        .catch((e: unknown) => ({ ok: false as const, error: e }));

    // The admin path's shape after Update 01: same claim + same CAS + credit.
    const manual = () =>
      prisma
        .$transaction(async (tx) => {
          const claim = await claimVerifiedSlip(tx, {
            ref,
            workflow: 'topup',
            refId: topupId,
            amountThb: 50,
          });
          if (!claim.ok) throw new Error('DUPLICATE_REF');
          const moved = await tx.topUpLog.updateMany({
            where: { id: topupId, status: 'pending' },
            data: { status: 'completed', slipVerifiedRef: ref, slipVerifiedAt: new Date() },
          });
          if (moved.count !== 1) throw new Error('ALREADY_REVIEWED');
          return incrementWalletBalance(tx, customerId, 50);
        })
        .then((balance) => ({ ok: true as const, balance }))
        .catch((e: unknown) => ({ ok: false as const, error: e }));

    const results = await Promise.all([automatic(), manual()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await balanceOf(customerId)).toBe(60);
    expect((await prisma.topUpLog.findUniqueOrThrow({ where: { id: topupId } })).status).toBe(
      'completed',
    );
  });

  it('lets only one of an order and a top-up redeem the same transfer concurrently', async () => {
    const customerId = await makeCustomer();
    const orderId = await makeOrder(customerId);
    const topupId = await makeTopup(customerId);
    const ref = uniqRef();

    const orderClaim = () =>
      prisma
        .$transaction((tx) =>
          claimVerifiedSlip(tx, { ref, workflow: 'order', refId: orderId, amountThb: 50 }),
        )
        .then((r) => ({ side: 'order' as const, ok: r.ok }))
        .catch(() => ({ side: 'order' as const, ok: false }));

    const topupClaim = () =>
      prisma
        .$transaction((tx) =>
          claimVerifiedSlip(tx, { ref, workflow: 'topup', refId: topupId, amountThb: 50 }),
        )
        .then((r) => ({ side: 'topup' as const, ok: r.ok }))
        .catch(() => ({ side: 'topup' as const, ok: false }));

    const results = await Promise.all([orderClaim(), topupClaim()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);

    const holders = await prisma.verifiedSlipClaim.count({
      where: { ref: normalizeClaimRef(ref) },
    });
    expect(holders).toBe(1);
  });

  it('normalises case and inner whitespace to one key', async () => {
    const customerId = await makeCustomer();
    const first = await makeTopup(customerId);
    const second = await makeTopup(customerId);
    // Bank references can arrive lower-cased and with padded/repeated spaces.
    const ref = `${uniqRef()} EXTRA`;
    refs.push(ref);

    const a = await prisma.$transaction((tx) =>
      claimVerifiedSlip(tx, { ref: `  ${ref.toLowerCase()}  `, workflow: 'topup', refId: first, amountThb: 50 }),
    );
    const b = await prisma.$transaction((tx) =>
      claimVerifiedSlip(tx, { ref: ref.replace(/\s+/g, '   '), workflow: 'topup', refId: second, amountThb: 50 }),
    );
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(false);
    expect(b.ok === false && b.holder?.refId).toBe(first);
  });

  it('rolls the claim back when the money movement fails, so a retry still works', async () => {
    const customerId = await makeCustomer();
    const topupId = await makeTopup(customerId);
    const ref = uniqRef();

    await expect(
      prisma.$transaction(async (tx) => {
        const claim = await claimVerifiedSlip(tx, {
          ref,
          workflow: 'topup',
          refId: topupId,
          amountThb: 50,
        });
        if (!claim.ok) throw new Error('DUPLICATE_REF');
        await incrementWalletBalance(tx, customerId, 50);
        throw new Error('LEDGER_WRITE_FAILED');
      }),
    ).rejects.toThrow('LEDGER_WRITE_FAILED');

    expect(await prisma.verifiedSlipClaim.count({ where: { ref: normalizeClaimRef(ref) } })).toBe(0);
    expect(await balanceOf(customerId)).toBe(0);

    // The same reference is claimable by a genuine retry afterwards.
    const retry = await prisma.$transaction((tx) =>
      claimVerifiedSlip(tx, { ref, workflow: 'topup', refId: topupId, amountThb: 50 }),
    );
    expect(retry.ok).toBe(true);
  });
});
