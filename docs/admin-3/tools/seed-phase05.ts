// @ts-nocheck
/* eslint-disable */
/**
 * Synthetic fixtures for Phase 05 (finance, customers, support) — LOCAL DB ONLY.
 *
 *   npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase05.ts
 *   npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase05.ts --clean
 *
 * Orders use a NULL variantId on purpose: OrderItem is a snapshot, so no
 * catalogue or stock row is touched and cleanup is exact.
 *
 * Revenue orders (all created "now"):
 *   NK-P5-0001  completed 300  provider-settled attempt   cost snapshot 40 × 2
 *   NK-P5-0002  completed 200  manual attempt only        cost UNKNOWN
 *   NK-P5-0003  completed 100  paid from wallet           cost snapshot 40 × 1
 *   NK-P5-0004  pending_payment 150 with a slip image     → slip-pending value
 *   NK-P5-0005  refunded 90, Refund row 90 (bank)         → refund history
 *
 * Wallet: balance 500, verified deposit 500 + unverified 120 + admin credit 50
 * + refund credit 30 + pending 80. One support ticket with an unread message.
 */
import { prisma } from '@/lib/db';

const EMAIL = 'phase5-verify@test.local';
const OTHER_EMAIL = 'phase5-other@test.local';
const PREFIX = 'NK-P5-';

async function clean(): Promise<void> {
  const tickets = await prisma.supportTicket.findMany({
    where: {
      OR: [
        { customerEmail: { in: [EMAIL, OTHER_EMAIL, 'phase5-guest@test.local'] } },
        { ticketNumber: { startsWith: 'NK-P5-T-' } },
      ],
    },
    select: { id: true },
  });
  const ticketIds = tickets.map((t) => t.id);
  if (ticketIds.length) {
    await prisma.supportMessage.deleteMany({ where: { ticketId: { in: ticketIds } } });
    await prisma.supportTicket.deleteMany({ where: { id: { in: ticketIds } } });
  }
  const orders = await prisma.order.findMany({
    where: { customerEmail: { in: [EMAIL, OTHER_EMAIL] } },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);
  if (orderIds.length) {
    await prisma.giftCode.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.refund.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }
  await prisma.topUpLog.deleteMany({ where: { customer: { email: { in: [EMAIL, OTHER_EMAIL] } } } });
  await prisma.customer.deleteMany({ where: { email: { in: [EMAIL, OTHER_EMAIL] } } });
  console.log('cleaned');
}

async function seed(): Promise<void> {
  await clean();

  const [customer, other] = await Promise.all([
    prisma.customer.create({
      data: {
        email: EMAIL,
        fullName: 'ลูกค้าทดสอบ Phase 05',
        phoneNumber: '0890000005',
        passwordHash: 'x'.repeat(60),
        walletBalanceThb: 500,
        emailVerified: true,
      },
    }),
    prisma.customer.create({
      data: {
        email: OTHER_EMAIL,
        fullName: 'ลูกค้าควบคุม Phase 05',
        phoneNumber: '0890000006',
        passwordHash: 'x'.repeat(60),
        walletBalanceThb: 100,
      },
    }),
  ]);

  const base = {
    customerId: customer.id,
    customerEmail: EMAIL,
    vatAmountThb: 0,
    tosAcceptedAt: new Date(),
    subtotalThb: 0,
  };

  const mkOrder = async (args: {
    number: string;
    status: string;
    total: number;
    method: string;
    cost: number | null;
    quantity?: number;
    attempts?: { gatewayName: string; status: string; ref: string }[];
    slip?: boolean;
    completedAt?: Date;
  }) => {
    const now = new Date();
    const quantity = args.quantity ?? 1;
    const order = await prisma.order.create({
      data: {
        ...base,
        orderNumber: args.number,
        confirmationUuid: `p5-${args.number}`,
        status: args.status,
        paymentMethod: args.method,
        subtotalThb: args.total,
        totalAmountThb: args.total,
        createdAt: now,
        ...(args.slip ? { slipImageUrl: '/api/v1/payments/slip-download/p5-synthetic', slipUploadedAt: now } : {}),
        ...(args.completedAt ? { completedAt: args.completedAt } : {}),
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id,
        variantId: null,
        productNameTh: 'สินค้าทดสอบ Phase 05',
        productNameEn: 'Phase 05 test product',
        skuCode: 'P5-SYNTH',
        denominationThb: args.total,
        quantity,
        unitPriceThb: args.total / quantity,
        unitPriceExVat: args.total / quantity,
        unitVatAmount: 0,
        lineTotalThb: args.total,
        finalLineTotalThb: args.total,
        finalLineExVat: args.total,
        finalLineVatAmount: 0,
        unitCostThb: args.cost,
        deliveryStatus: args.status === 'completed' ? 'delivered' : 'pending',
        ...(args.status === 'completed' ? { deliveredAt: now } : {}),
      },
    });
    for (const attempt of args.attempts ?? []) {
      await prisma.paymentAttempt.create({
        data: {
          orderId: order.id,
          paymentMethod: args.method,
          status: attempt.status,
          amountThb: args.total,
          gatewayName: attempt.gatewayName,
          gatewayRef: attempt.ref,
        },
      });
    }
    return order;
  };

  const external = await mkOrder({
    number: `${PREFIX}0001`,
    status: 'completed',
    total: 300,
    method: 'promptpay',
    cost: 40,
    quantity: 2,
    attempts: [{ gatewayName: 'promptpay', status: 'succeeded', ref: 'P5-GW-1' }],
    completedAt: new Date(),
  });
  await mkOrder({
    number: `${PREFIX}0002`,
    status: 'completed',
    total: 200,
    method: 'manual_transfer',
    cost: null,
    attempts: [{ gatewayName: 'manual', status: 'succeeded', ref: 'P5-MAN-1' }],
    completedAt: new Date(),
  });
  await mkOrder({
    number: `${PREFIX}0003`,
    status: 'completed',
    total: 100,
    method: 'wallet',
    cost: 40,
    completedAt: new Date(),
  });
  await mkOrder({
    number: `${PREFIX}0004`,
    status: 'pending_payment',
    total: 150,
    method: 'manual_transfer',
    cost: null,
    slip: true,
  });
  const refunded = await mkOrder({
    number: `${PREFIX}0005`,
    status: 'refunded',
    total: 90,
    method: 'manual_transfer',
    cost: 40,
    attempts: [{ gatewayName: 'manual', status: 'succeeded', ref: 'P5-MAN-2' }],
    completedAt: new Date(),
  });
  await prisma.refund.create({
    data: {
      orderId: refunded.id,
      amountThb: 90,
      reasonCategory: 'customer_request',
      reasonDetail: 'ทดสอบการคืนเงิน Phase 05',
      gatewayRefundReference: 're_p5_bank_ref',
      codesVoidedCount: 1,
      initiatedBy: 'phase5-seed',
    },
  });

  const now = new Date();
  await prisma.topUpLog.createMany({
    data: [
      {
        customerId: customer.id,
        amountThb: 500,
        method: 'bank_transfer',
        status: 'completed',
        reference: 'P5-TOPUP-VERIFIED',
        slipVerifiedRef: 'P5-SLIP-REF-1',
        slipVerifiedAt: now,
        createdAt: now,
      },
      {
        customerId: customer.id,
        amountThb: 120,
        method: 'manual',
        status: 'completed',
        reference: null,
        createdAt: now,
      },
      {
        customerId: customer.id,
        amountThb: 50,
        method: 'admin_credit',
        status: 'completed',
        reference: ' adjustments test ',
        createdAt: now,
      },
      {
        customerId: customer.id,
        amountThb: 30,
        method: 'refund_credit',
        status: 'completed',
        reference: 'คืนเงิน NK-P5-0005',
        createdAt: now,
      },
      {
        customerId: other.id,
        amountThb: 80,
        method: 'promptpay',
        status: 'pending',
        reference: 'P5-TOPUP-PENDING',
        createdAt: now,
      },
    ],
  });

  const ticket = await prisma.supportTicket.create({
    data: {
      ticketNumber: 'NK-P5-T-001',
      customerId: customer.id,
      customerEmail: EMAIL,
      customerName: customer.fullName,
      subject: 'สอบถามคำสั่งซื้อ NK-P5-0001',
      message: 'สอบถามสถานะคำสั่งซื้อค่ะ',
      status: 'open',
    },
  });
  await prisma.supportMessage.create({
    data: {
      ticketId: ticket.id,
      authorType: 'customer',
      authorId: customer.id,
      authorName: customer.fullName,
      body: 'สอบถามสถานะคำสั่งซื้อค่ะ',
      readByCustomerAt: now,
      dedupeKey: `initial:${ticket.id}`,
    },
  });
  // A guest conversation: no customerId, so no order may be inferred from it.
  await prisma.supportTicket.create({
    data: {
      ticketNumber: 'NK-P5-T-002',
      customerId: null,
      customerEmail: 'phase5-guest@test.local',
      customerName: null,
      subject: 'สอบถามทั่วไป (ไม่ได้เข้าสู่ระบบ)',
      message: 'อยากสอบถามเรื่องการชำระเงิน',
      status: 'open',
    },
  });

  console.log(
    JSON.stringify({
      customerId: customer.id,
      otherCustomerId: other.id,
      externalOrder: `${PREFIX}0001`,
      externalOrderId: external.id,
      refundedOrderId: refunded.id,
      ticketId: ticket.id,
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
