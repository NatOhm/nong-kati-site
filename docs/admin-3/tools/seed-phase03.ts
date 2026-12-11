// @ts-nocheck
/* eslint-disable */
/**
 * Synthetic fixtures for Phase 03 (orders → inventory → delivery) — LOCAL DB ONLY.
 *
 *   npx tsx docs/admin-3/tools/seed-phase03.ts          # create
 *   npx tsx docs/admin-3/tools/seed-phase03.ts --clean  # remove
 *
 * Everything hangs off a SYNTHETIC product, so the delivery test consumes a
 * synthetic code and no real catalogue row changes stock. Cleaning deletes the
 * product (variants and their StockMoves cascade), the orders and the customer.
 *
 * Created:
 *   NK-P3-0001  paid, needs 2 of the sold-out package   → blocked queue
 *   NK-P3-0002  paid, needs 1 of the stocked package    → ready queue
 *   NK-P3-0003  completed 2 h ago, line delivered       → delivery history + resend
 */
import { createHash } from 'crypto';

import { prisma } from '@/lib/db';
import { encryptCode } from '@/lib/crypto/giftCode';

const EMAIL = 'phase3-verify@test.local';
const PREFIX = 'NK-P3-';
const SKU = 'P3-SYNTH';
const CODE_TEXT = 'P3-DELIVERY-CODE-1';

async function clean(): Promise<void> {
  const orders = await prisma.order.findMany({
    where: { orderNumber: { startsWith: PREFIX } },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);
  const products = await prisma.product.findMany({
    where: { sku: { startsWith: SKU } },
    select: { id: true, variants: { select: { id: true } } },
  });
  const variantIds = products.flatMap((p) => p.variants.map((v) => v.id));

  if (orderIds.length || variantIds.length) {
    await prisma.giftCode.deleteMany({
      where: {
        OR: [
          ...(orderIds.length ? [{ orderId: { in: orderIds } }] : []),
          ...(variantIds.length ? [{ variantId: { in: variantIds } }] : []),
        ],
      },
    });
  }
  if (orderIds.length) {
    await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }
  if (products.length) {
    await prisma.stockMove.deleteMany({ where: { variantId: { in: variantIds } } });
    // Restrict/no-cascade children first: a Quick Add batch and its inventory
    // snapshot would otherwise block the product delete.
    await prisma.inventorySnapshot.deleteMany({
      where: { productVariantId: { in: variantIds } },
    });
    await prisma.codeUploadBatch.deleteMany({ where: { variantId: { in: variantIds } } });
    await prisma.product.deleteMany({ where: { id: { in: products.map((p) => p.id) } } });
  }
  await prisma.customer.deleteMany({ where: { email: EMAIL } });
  console.log('cleaned');
}

async function seed(): Promise<void> {
  await clean();

  const category =
    (await prisma.category.findFirst({ orderBy: { id: 'asc' }, select: { id: true } })) ??
    (await prisma.category.create({
      data: { name: 'สินค้าทดสอบ', slug: 'p3-synthetic', isActive: true },
      select: { id: true },
    }));

  const product = await prisma.product.create({
    data: {
      name: 'สินค้าทดสอบ Phase 03',
      slug: 'p3-synthetic-product',
      sku: SKU,
      description: 'ข้อมูลทดสอบสำหรับตรวจลำดับงาน Phase 03 (ลบได้ด้วย --clean)',
      categoryId: category.id,
      isActive: true,
    },
  });

  const blockedVariant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      label: '30 วัน · ของหมด',
      price: 50,
      stock: 4,
      isActive: true,
      sortOrder: 0,
    },
  });
  const readyVariant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      label: '30 วัน · พร้อมส่ง',
      price: 100,
      stock: 1,
      isActive: true,
      sortOrder: 1,
    },
  });

  // Exactly one sellable unit for the ready package: sellable = min(stock, codes).
  const encrypted = encryptCode(CODE_TEXT);
  await prisma.giftCode.create({
    data: {
      variantId: readyVariant.id,
      codeEncrypted: encrypted.ciphertext,
      nonce: encrypted.nonce,
      keyVersion: encrypted.keyVersion,
      codeHash: createHash('sha256').update(CODE_TEXT).digest(),
      status: 'available',
    },
  });

  const customer = await prisma.customer.create({
    data: { email: EMAIL, phoneNumber: '0800000001', passwordHash: 'x'.repeat(60) },
  });

  const base = {
    customerId: customer.id,
    customerEmail: EMAIL,
    vatAmountThb: 0,
    tosAcceptedAt: new Date(),
  };
  const now = Date.now();

  const mkOrder = async (
    orderNumber: string,
    status: string,
    variantId: string,
    label: string,
    quantity: number,
    total: number,
    createdAt: Date,
  ) => {
    const order = await prisma.order.create({
      data: {
        ...base,
        orderNumber,
        confirmationUuid: `p3-${orderNumber}`,
        status,
        paymentMethod: 'manual_transfer',
        subtotalThb: total,
        totalAmountThb: total,
        createdAt,
        ...(status === 'completed' ? { completedAt: createdAt } : {}),
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id,
        variantId,
        productNameTh: product.name,
        productNameEn: product.name,
        skuCode: label,
        denominationThb: total,
        quantity,
        unitPriceThb: total,
        unitPriceExVat: total,
        unitVatAmount: 0,
        lineTotalThb: total,
        finalLineTotalThb: total,
        finalLineExVat: total,
        finalLineVatAmount: 0,
        ...(status === 'completed'
          ? { deliveryStatus: 'delivered', deliveredAt: createdAt, unitCostThb: 40 }
          : {}),
      },
    });
    return order;
  };

  await mkOrder(`${PREFIX}0001`, 'pending_manual_fulfilment', blockedVariant.id, blockedVariant.label, 2, 100, new Date(now - 3 * 3600_000));
  await mkOrder(`${PREFIX}0002`, 'pending_manual_fulfilment', readyVariant.id, readyVariant.label, 1, 100, new Date(now - 2 * 3600_000));
  await mkOrder(`${PREFIX}0003`, 'completed', readyVariant.id, readyVariant.label, 1, 100, new Date(now - 2 * 3600_000));

  console.log(
    JSON.stringify({
      productId: product.id,
      blockedVariantId: blockedVariant.id,
      readyVariantId: readyVariant.id,
      blockedOrder: `${PREFIX}0001`,
      readyOrder: `${PREFIX}0002`,
      deliveredOrder: `${PREFIX}0003`,
    }),
  );
}

const isClean = process.argv.includes('--clean');
(isClean ? clean() : seed())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
