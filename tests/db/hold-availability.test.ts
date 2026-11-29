/**
 * PIX-I01 — positive unpaid-order demand and timeout on the real engine
 * (2026-11-29).
 *
 * `npm test` mocks Prisma, so it can prove the arithmetic but not that a real
 * `Order`+`OrderItem` row is what the projection counts, nor that expiry
 * releases the demand without touching stock. This spec seeds one isolated
 * product/package with 10 deliverable codes, creates a genuine
 * `pending_payment` order for 2 units, and reads the same projection the admin
 * screens use.
 *
 * WHAT IT ASSERTS
 *   D1  baseline: nominal 10, ready 10, base 10, demand 0, estimate 10.
 *   D2  a +2 unpaid order raises demand to 2 and the estimate to 8, while the
 *       nominal stock, the 10 codes and `GiftCode.reservedAt` are untouched —
 *       the proof that the number is derived, not reserved.
 *   D3  once the order is older than the payment window the demand is 0
 *       (self-releasing), and the expiry sweep flips it to `expired` with no
 *       StockMove and no stock change.
 *   D4  demand beyond base sellable clamps the estimate at 0, never negative.
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`). Run against a THROWAWAY
 * schema, because the sweep is intentionally global:
 *
 *   mysql -h 127.0.0.1 -u root -e "CREATE DATABASE nk_pix_i01"
 *   DATABASE_URL=mysql://root:@127.0.0.1:3306/nk_pix_i01 \
 *   DATABASE_DIRECT_URL=… npx prisma db push --skip-generate
 *   DATABASE_URL=… DATABASE_DIRECT_URL=… npx vitest run \
 *     --config vitest.db.config.ts tests/db/hold-availability.test.ts
 *
 * The spec refuses any non-loopback host, and creates nothing that it does not
 * delete.
 */
import { PrismaClient } from '@prisma/client';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { computeAvailability } from '@/lib/availability';
import { readPendingUnpaidDemand } from '@/lib/holds';
import { expireUnpaidOrders } from '@/lib/orderExpiry';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const suffix = `PIXI01-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let categoryId = '';
let productId = '';
let variantId = '';
const orderIds: string[] = [];

/** 10 ready codes: unique 32-byte hashes, opaque ciphertext (never decrypted here). */
async function seedCodes(): Promise<void> {
  await prisma.giftCode.createMany({
    data: Array.from({ length: 10 }, () => ({
      variantId,
      codeEncrypted: Buffer.from(`cipher-${suffix}-${crypto.randomUUID()}`),
      codeHash: crypto.randomBytes(32),
      nonce: crypto.randomBytes(12),
      keyVersion: 1,
      status: 'available',
    })),
  });
}

async function makeUnpaidOrder(quantity: number): Promise<string> {
  const order = await prisma.order.create({
    data: {
      orderNumber: `NK-${suffix}-${quantity}-${crypto.randomUUID().slice(0, 6)}`,
      confirmationUuid: crypto.randomUUID(),
      customerEmail: 'pix-i01@example.test',
      status: 'pending_payment',
      subtotalThb: 9 * quantity,
      vatAmountThb: 0,
      totalAmountThb: 9 * quantity,
      tosAcceptedAt: new Date(),
      items: {
        create: [
          {
            variantId,
            productNameTh: 'PIX I01 fixture',
            productNameEn: 'PIX I01 fixture',
            skuCode: 'PIX-I01',
            denominationThb: 9,
            quantity,
            unitPriceThb: 9,
            unitPriceExVat: 9,
            unitVatAmount: 0,
            lineTotalThb: 9 * quantity,
          },
        ],
      },
    },
    select: { id: true },
  });
  orderIds.push(order.id);
  return order.id;
}

/** The exact read the two admin routes perform. */
async function availabilityNow(timeoutMinutes = 30) {
  const codesAvailable = await prisma.giftCode.count({
    where: { variantId, status: 'available' },
  });
  const variant = await prisma.productVariant.findUniqueOrThrow({
    where: { id: variantId },
    select: { stock: true },
  });
  const { byVariant } = await readPendingUnpaidDemand([variantId], { timeoutMinutes });
  return computeAvailability({
    nominalStock: variant.stock,
    readyInventory: codesAvailable,
    pendingUnpaidDemand: byVariant.get(variantId) ?? 0,
  });
}

/**
 * Print the numbers this run observed. Assertions are the gate; this line is
 * the acceptance evidence a human can read in the `npm run test:db` output
 * without querying the database afterwards.
 */
function logEvidence(phase: string, availability: Awaited<ReturnType<typeof availabilityNow>>) {
  console.info(`[PIX-I01] ${phase}: ${JSON.stringify(availability)}`);
}

describe.skipIf(!loopback)('PIX-I01 pending unpaid demand on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();

    const category = await prisma.category.create({
      data: { name: `PIX I01 ${suffix}`, slug: `pix-i01-${suffix}`.toLowerCase() },
      select: { id: true },
    });
    categoryId = category.id;

    const product = await prisma.product.create({
      data: {
        name: `PIX I01 fixture ${suffix}`,
        slug: `pix-i01-${suffix}`.toLowerCase(),
        categoryId,
        isActive: true,
      },
      select: { id: true },
    });
    productId = product.id;

    const variant = await prisma.productVariant.create({
      data: { productId, label: '1 เดือน', price: 9, stock: 10, isActive: true },
      select: { id: true },
    });
    variantId = variant.id;

    await seedCodes();
  });

  afterAll(async () => {
    // Children first: OrderItem/Order and GiftCode→ProductVariant are Restrict.
    if (orderIds.length > 0) {
      await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (variantId) {
      await prisma.stockMove.deleteMany({ where: { variantId } });
      await prisma.giftCode.deleteMany({ where: { variantId } });
      await prisma.productVariant.deleteMany({ where: { id: variantId } });
    }
    if (productId) await prisma.product.deleteMany({ where: { id: productId } });
    if (categoryId) await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.$disconnect();
  });

  it('D1 — baseline: 10 nominal, 10 ready, 10 base, 0 demand', async () => {
    expect(await availabilityNow()).toEqual({
      nominalStock: 10,
      readyInventory: 10,
      baseSellable: 10,
      pendingUnpaidDemand: 0,
      estimatedAvailable: 10,
    });
  });

  it('D2 — a +2 unpaid order is demand, not a reservation', async () => {
    const before = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { stock: true, updatedAt: true },
    });

    await makeUnpaidOrder(2);
    const observed = await availabilityNow();
    logEvidence('positive unpaid demand +2', observed);

    expect(observed).toEqual({
      nominalStock: 10,
      readyInventory: 10,
      baseSellable: 10,
      pendingUnpaidDemand: 2,
      estimatedAvailable: 8,
    });

    // No reservation row, no stock write, no status change: the claim in the
    // readiness document, pinned against the real engine.
    const codes = await prisma.giftCode.findMany({
      where: { variantId },
      select: { status: true, reservedAt: true },
    });
    expect(codes).toHaveLength(10);
    expect(codes.every((c) => c.status === 'available')).toBe(true);
    expect(codes.every((c) => c.reservedAt === null)).toBe(true);

    const after = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      select: { stock: true, updatedAt: true },
    });
    expect(after.stock).toBe(before.stock);
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(await prisma.stockMove.count({ where: { variantId } })).toBe(0);
  });

  it('D3 — past the window the demand releases itself, and expiry writes no stock', async () => {
    // Age the fixture order beyond the 30-minute window, without relying on
    // wall-clock sleeps. This is the same release the sweep performs.
    const orderId = orderIds[0]!;
    await prisma.order.update({
      where: { id: orderId },
      data: { createdAt: new Date(Date.now() - 31 * 60 * 1000) },
    });

    const released = await availabilityNow(30);
    logEvidence('aged past the 30-minute window', released);
    expect(released).toMatchObject({
      pendingUnpaidDemand: 0,
      estimatedAvailable: 10,
    });

    const result = await expireUnpaidOrders({ timeoutMinutes: 30 });
    expect(result.expired).toBeGreaterThanOrEqual(1);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true, expiredAt: true },
    });
    expect(order.status).toBe('expired');
    expect(order.expiredAt).not.toBeNull();

    expect(await availabilityNow(30)).toMatchObject({
      pendingUnpaidDemand: 0,
      estimatedAvailable: 10,
    });
    expect(await prisma.stockMove.count({ where: { variantId } })).toBe(0);
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } }))
      .toMatchObject({ stock: 10 });
  });

  it('D4 — demand beyond base sellable clamps the estimate at zero', async () => {
    // Fabricated directly: checkout would refuse this quantity, but the
    // read-model must never print a negative availability.
    await makeUnpaidOrder(15);
    const clamped = await availabilityNow(30);
    logEvidence('demand beyond base sellable', clamped);

    expect(clamped).toMatchObject({
      baseSellable: 10,
      pendingUnpaidDemand: 15,
      estimatedAvailable: 0,
    });
  });
});
