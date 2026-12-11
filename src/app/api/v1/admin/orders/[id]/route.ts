import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission, maskEmail, maskPhone } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { orderReadiness, sellableByVariantFor } from '@/lib/opsQueues';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/orders/[id] — full order detail with items (orders:read).
 * Codes are never included — only their count/status (mask discipline).
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'orders:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { id } = await ctx.params;

  // Response shaping by permission (finding #5): without orders:read:full
  // (support_agent), customer PII leaves this API masked — hiding fields in
  // the UI would not protect the response itself.
  const fullAccess = check.payload!.perms.includes('orders:read:full');

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: {
        include: { _count: { select: { giftCodes: true } } },
        orderBy: { createdAt: 'asc' },
      },
      paymentAttempts: {
        where: { paymentMethod: 'promptpay' },
        select: {
          slipVerifiedRef: true,
          slipVerifiedAt: true,
          slipReceiverAccount: true,
          slipVerifiedBy: true,
          failureReason: true,
          gatewayStatusCode: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 1,
      },
    },
  });
  if (!order) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const slipVerification = order.paymentAttempts[0] ?? null;

  // First-delivery readiness, from the SAME rule the dashboard queue counts
  // (`orderReadiness` + `sellableStock`). The order page needs to name the exact
  // variant and the shortfall; recomputing it here with a second formula is how
  // "ready" and "blocked" start to disagree.
  const sellable = await sellableByVariantFor(order.items.map((item) => item.variantId ?? ''));
  const readiness = orderReadiness(
    order.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
    sellable,
  );
  const readinessLine = new Map(
    order.items.map((item) => {
      const available = item.variantId ? (sellable.get(item.variantId) ?? 0) : 0;
      const short = Math.max(0, item.quantity - available);
      return [
        item.id,
        { variantId: item.variantId, sellable: available, short, blocked: short > 0 },
      ];
    }),
  );

  return NextResponse.json({
    id: order.id,
    orderNumber: order.orderNumber,
    customerEmail: fullAccess ? order.customerEmail : maskEmail(order.customerEmail),
    customerPhone: fullAccess ? order.customerPhone : maskPhone(order.customerPhone),
    status: order.status,
    paymentMethod: order.paymentMethod,
    subtotalThb: Number(order.subtotalThb),
    vatAmountThb: Number(order.vatAmountThb),
    discountThb: Number(order.discountThb),
    totalAmountThb: Number(order.totalAmountThb),
    manualFulfilmentReason: order.manualFulfilmentReason,
    slipVerification: slipVerification?.slipVerifiedRef
      ? {
          ref: slipVerification.slipVerifiedRef,
          verifiedAt: slipVerification.slipVerifiedAt?.toISOString() ?? null,
          receiverAccount: slipVerification.slipReceiverAccount,
          by: slipVerification.slipVerifiedBy ?? null,
        }
      : null,
    slipCheck: slipVerification?.slipVerifiedRef
      ? {
          provider: slipVerification.slipVerifiedBy ?? null,
          error: null,
          checkedAt: slipVerification.slipVerifiedAt?.toISOString() ?? null,
        }
      : slipVerification?.failureReason
        ? {
            provider: slipVerification.gatewayStatusCode ?? null,
            error: slipVerification.failureReason ?? '',
            checkedAt: slipVerification.updatedAt?.toISOString() ?? null,
          }
        : null,
    // Customer-uploaded slip for manual check (ส่งสลิปให้แอดมินตรวจ).
    slipImageUrl: order.slipImageUrl,
    slipUploadedAt: order.slipUploadedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    completedAt: order.completedAt?.toISOString() ?? null,
    // Readiness is per line so the drawer can send staff to the EXACT variant
    // that is short. Counts only — no code, no customer data.
    readiness: {
      ready: readiness.ready,
      blockedLines: readiness.blockedLines,
    },
    items: order.items.map((i) => {
      const line = readinessLine.get(i.id);
      return {
        id: i.id,
        variantId: i.variantId,
        productNameTh: i.productNameTh,
        skuCode: i.skuCode,
        quantity: i.quantity,
        unitPriceThb: Number(i.unitPriceThb),
        lineTotalThb: Number(i.lineTotalThb),
        deliveryStatus: i.deliveryStatus,
        deliveredAt: i.deliveredAt?.toISOString() ?? null,
        codesDelivered: i._count.giftCodes,
        sellable: line?.sellable ?? 0,
        short: line?.short ?? i.quantity,
      };
    }),
  });
}
