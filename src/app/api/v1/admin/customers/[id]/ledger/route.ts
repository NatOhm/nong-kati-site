import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { WALLET_METHOD_LABEL } from '@/lib/walletCredit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/customers/[id]/ledger — one customer's wallet and support
 * record for the Phase 05 customer workspace (customers:read, read-only).
 *
 * Read-only on purpose: every adjustment still goes through the existing
 * PATCH `/customers/:id` and refunds through `POST /orders/:id/refund`.
 *
 * It returns no email: the caller already has the masked customer detail.
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'customers:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const { id } = await ctx.params;
  const customer = await prisma.customer.findUnique({
    where: { id },
    select: { id: true, walletBalanceThb: true },
  });
  if (!customer) return NextResponse.json({ error: 'CUSTOMER_NOT_FOUND' }, { status: 404 });

  const [topups, refunds, tickets] = await Promise.all([
    prisma.topUpLog.findMany({
      where: { customerId: id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        amountThb: true,
        method: true,
        status: true,
        reference: true,
        slipVerifiedRef: true,
        createdAt: true,
      },
    }),
    prisma.refund.findMany({
      where: { order: { customerId: id } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        amountThb: true,
        reasonCategory: true,
        reasonDetail: true,
        gatewayRefundReference: true,
        codesVoidedCount: true,
        createdAt: true,
        order: { select: { id: true, orderNumber: true } },
      },
    }),
    prisma.supportTicket.findMany({
      where: { customerId: id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        ticketNumber: true,
        subject: true,
        status: true,
        createdAt: true,
        _count: { select: { messages: { where: { readByAdminAt: null } } } },
      },
    }),
  ]);

  return NextResponse.json({
    customerId: id,
    walletBalanceThb: Number(customer.walletBalanceThb),
    topups: topups.map((t) => ({
      id: t.id,
      amountThb: Number(t.amountThb),
      method: t.method,
      methodLabel: WALLET_METHOD_LABEL[t.method] ?? t.method,
      status: t.status,
      reference: t.reference,
      verified: Boolean(t.slipVerifiedRef),
      createdAt: t.createdAt.toISOString(),
    })),
    refunds: refunds.map((r) => ({
      id: r.id,
      amountThb: Number(r.amountThb),
      reasonCategory: r.reasonCategory,
      reasonDetail: r.reasonDetail,
      reference: r.gatewayRefundReference,
      toCredit: r.gatewayRefundReference === 'wallet-credit',
      codesVoidedCount: r.codesVoidedCount,
      createdAt: r.createdAt.toISOString(),
      orderId: r.order.id,
      orderNumber: r.order.orderNumber,
    })),
    tickets: tickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      status: t.status,
      unreadCount: t._count.messages,
      createdAt: t.createdAt.toISOString(),
    })),
  });
}
