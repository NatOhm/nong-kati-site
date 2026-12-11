// @ts-nocheck
/* eslint-disable */
/**
 * Synthetic queue fixtures for Phase 02 verification — LOCAL DATABASE ONLY.
 *
 *   npx tsx docs/admin-3/tools/seed-queues.ts          # create
 *   npx tsx docs/admin-3/tools/seed-queues.ts --clean  # remove
 *
 * Every row is tagged: orderNumber starts NK-QV-, customer email
 * queue-verify@test.local, ticket QV-0001, code QUEUE-VERIFY-CODE-1.
 */
import { prisma } from '@/lib/db';
import { encryptCode } from '@/lib/crypto/giftCode';
import { createHash } from 'crypto';

const EMAIL = 'queue-verify@test.local';
const PREFIX = 'NK-QV-';

async function clean(): Promise<void> {
  const orders = await prisma.order.findMany({ where: { orderNumber: { startsWith: PREFIX } }, select: { id: true } });
  const ids = orders.map((o) => o.id);
  if (ids.length) {
    await prisma.giftCode.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: ids } } });
    await prisma.order.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.giftCode.deleteMany({ where: { codeHash: createHash('sha256').update('QUEUE-VERIFY-CODE-1').digest() } });
  const tickets = await prisma.supportTicket.findMany({ where: { customerEmail: EMAIL }, select: { id: true } });
  if (tickets.length) {
    await prisma.supportMessage.deleteMany({ where: { ticketId: { in: tickets.map((t) => t.id) } } });
    await prisma.supportTicket.deleteMany({ where: { id: { in: tickets.map((t) => t.id) } } });
  }
  await prisma.customer.deleteMany({ where: { email: EMAIL } });
  console.log('cleaned');
}

async function seed(): Promise<void> {
  await clean();

  const customer = await prisma.customer.create({
    data: { email: EMAIL, phoneNumber: '0800000000', passwordHash: 'x'.repeat(60) },
  });

  const variants = await prisma.productVariant.findMany({
    orderBy: { id: 'asc' },
    take: 2,
    select: { id: true, label: true, stock: true, price: true, product: { select: { name: true } } },
  });
  if (variants.length < 2) throw new Error('need two variants');
  const [blockedVariant, readyVariant] = variants;

  // Give the second variant exactly one usable code → sellable 1.
  const encrypted = encryptCode('QUEUE-VERIFY-CODE-1');
  await prisma.giftCode.create({
    data: {
      variantId: readyVariant.id,
      codeEncrypted: encrypted.ciphertext,
      nonce: encrypted.nonce,
      keyVersion: encrypted.keyVersion,
      codeHash: createHash('sha256').update('QUEUE-VERIFY-CODE-1').digest(),
      status: 'available',
    },
  });

  const base = {
    customerId: customer.id,
    customerEmail: EMAIL,
    vatAmountThb: 0,
    tosAcceptedAt: new Date(),
  };

  const mkOrder = async (
    orderNumber: string,
    status: string,
    variant: (typeof variants)[number],
    quantity: number,
    total: number,
    createdAt: Date,
    slip: boolean,
  ) => {
    const order = await prisma.order.create({
      data: {
        ...base,
        orderNumber,
        confirmationUuid: `qv-${orderNumber}`,
        status,
        paymentMethod: 'manual_transfer',
        subtotalThb: total,
        totalAmountThb: total,
        createdAt,
        ...(slip ? { slipImageUrl: '/api/v1/payments/slip/QV-DEMO.png', slipUploadedAt: createdAt } : {}),
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id,
        variantId: variant.id,
        productNameTh: variant.product.name,
        productNameEn: variant.product.name,
        skuCode: variant.label,
        denominationThb: total,
        quantity,
        unitPriceThb: total,
        unitPriceExVat: total,
        unitVatAmount: 0,
        lineTotalThb: total,
        finalLineTotalThb: total,
        finalLineExVat: total,
        finalLineVatAmount: 0,
      },
    });
    return order;
  };

  const now = Date.now();
  await mkOrder(`${PREFIX}0001`, 'pending_manual_fulfilment', blockedVariant, 2, 100, new Date(now - 3 * 3600_000), false);
  await mkOrder(`${PREFIX}0002`, 'pending_manual_fulfilment', readyVariant, 1, 200, new Date(now - 2 * 3600_000), false);
  await mkOrder(`${PREFIX}0003`, 'pending_payment', blockedVariant, 1, 300, new Date(now - 40 * 60_000), true);
  // One confirmed sale with a known cost, so the financial card has a real
  // number to label (never a fabricated dashboard value).
  const sale = await mkOrder(`${PREFIX}0004`, 'completed', readyVariant, 1, 500, new Date(now - 90 * 60_000), false);
  await prisma.order.update({ where: { id: sale.id }, data: { completedAt: new Date(now - 90 * 60_000) } });
  await prisma.orderItem.updateMany({
    where: { orderId: sale.id },
    data: { unitCostThb: 200, deliveryStatus: 'delivered', deliveredAt: new Date(now - 90 * 60_000) },
  });

  const ticket = await prisma.supportTicket.create({
    data: {
      ticketNumber: 'QV-0001',
      customerId: customer.id,
      customerEmail: EMAIL,
      customerName: 'Synthetic Queue Verify',
      subject: 'สอบถามสถานะคำสั่งซื้อ (ข้อมูลทดสอบ)',
      message: 'ข้อความทดสอบสำหรับคิวข้อความรอตอบ',
      status: 'open',
    },
  });
  await prisma.supportMessage.create({
    data: {
      ticketId: ticket.id,
      authorType: 'customer',
      authorName: 'Synthetic Queue Verify',
      body: 'ข้อความทดสอบสำหรับคิวข้อความรอตอบ',
      readByCustomerAt: new Date(now - 45 * 60_000),
      readByAdminAt: null,
      createdAt: new Date(now - 45 * 60_000),
    },
  });

  console.log('seeded: blocked=1, ready=1, slip=1, message=1, confirmedSale=500/cost200');
}

const isClean = process.argv.includes('--clean');
(isClean ? clean() : seed())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
