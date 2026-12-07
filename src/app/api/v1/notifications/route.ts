import { NextRequest, NextResponse } from 'next/server';

import { getCustomerFromToken } from '@/api/customerAuth';
import { prisma } from '@/lib/db';
export const dynamic = 'force-dynamic';

const COOKIE = 'nk_session';

async function requireCustomer(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  return getCustomerFromToken(token);
}

/**
 * Live promo notifications (storefront bell) — no mock data.
 * Combines active coupons (code-based) and promotions (automatic).
 * Rendered fresh on every open so nothing goes stale. The only stored
 * state is NotificationRead (per customer per coupon) powering the unread
 * badge; guests see the list with no read-tracking. Promotions aren't
 * tracked as read — they're automatic, always visible.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const now = new Date();

  // Active coupons (code-based)
  const coupons = await prisma.coupon.findMany({
    where: {
      isActive: true,
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
    },
    select: {
      id: true,
      code: true,
      description: true,
      discountType: true,
      discountValue: true,
      minSpendThb: true,
      expiresAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  // Active promotions (automatic, no code needed)
  const promotions = await prisma.promotion.findMany({
    where: {
      isActive: true,
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
    },
    select: {
      id: true,
      name: true,
      description: true,
      discountType: true,
      discountValue: true,
      scope: true,
      products: {
        select: { product: { select: { name: true, slug: true } } },
      },
      minSpendThb: true,
      expiresAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  // Read state only matters for signed-in customers (coupons only).
  const session = await requireCustomer(req);
  let readCouponIds: string[] = [];
  if (session && coupons.length > 0) {
    const reads = await prisma.notificationRead.findMany({
      where: { customerId: session.id, couponId: { in: coupons.map((c) => c.id) } },
      select: { couponId: true },
    });
    readCouponIds = reads.map((r) => r.couponId);
  }

  const items: Array<{
    id: string;
    code?: string;
    title: string;
    body: string;
    expiresAt: string | null;
    read: boolean;
    type?: 'coupon' | 'promotion' | 'support';
    href?: string;
    links?: Array<{ label: string; href: string }>;
  }> = [];

  // Durable events (support replies) first — they are the items a customer
  // must not miss, and they carry their own read state.
  if (session) {
    const events = await prisma.notification.findMany({
      where: { customerId: session.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, type: true, title: true, body: true, href: true, readAt: true },
    });
    for (const n of events) {
      items.push({
        id: `event:${n.id}`,
        title: n.title,
        body: n.body,
        expiresAt: null,
        read: n.readAt !== null,
        type: 'support',
        ...(n.href ? { href: n.href } : {}),
      });
    }
  }

  // Coupons first (code-based, tracked as read)
  for (const c of coupons) {
    const value =
      c.discountType === 'percent'
        ? `${Number(c.discountValue).toLocaleString('th-TH')}%`
        : `${Number(c.discountValue).toLocaleString('th-TH')}฿`;
    items.push({
      id: c.id,
      code: c.code,
      title: `โปรโมชั่น: ส่วนลด ${value}`,
      body:
        c.description ??
        `ใช้โค้ด ${c.code} รับส่วนลด ${value}${
          c.minSpendThb && Number(c.minSpendThb) > 0
            ? ` เมื่อซื้อครบ ${Number(c.minSpendThb).toLocaleString('th-TH')}฿`
            : ''
        }`,
      expiresAt: c.expiresAt?.toISOString() ?? null,
      read: readCouponIds.includes(c.id),
      type: 'coupon',
    });
  }

  // Promotions second (automatic, not tracked as read)
  for (const p of promotions) {
    const value =
      p.discountType === 'percent'
        ? `${Number(p.discountValue).toLocaleString('th-TH')}%`
        : `${Number(p.discountValue).toLocaleString('th-TH')}฿`;
    const productRows = p.products ?? [];
    const scopeLabel =
      p.scope === 'all'
        ? 'ทุกสินค้าในร้าน'
        : productRows.length > 0
          ? `สินค้า: ${productRows.map((row) => row.product.name).join(', ')}`
          : 'สินค้าเจาะจง';
    const conditions = p.minSpendThb && Number(p.minSpendThb) > 0
      ? ` (ขั้นต่ำ ${Number(p.minSpendThb).toLocaleString('th-TH')}฿)`
      : '';
    const details = `ลด ${value} สำหรับ ${scopeLabel}${conditions}`;
    const customDescription = p.description?.trim();
    items.push({
      id: p.id,
      title: `ส่วนลดอัตโนมัติ: ${p.name}`,
      body: customDescription ? `${details} — ${customDescription}` : details,
      expiresAt: p.expiresAt?.toISOString() ?? null,
      read: false, // promotions are automatic — always show as new
      type: 'promotion',
      links: p.scope === 'all'
        ? [{ label: 'ดูสินค้าทั้งหมด', href: '/search' }]
        : productRows.map((row) => ({ label: row.product.name, href: `/product/${encodeURIComponent(row.product.slug)}` })),
    });
  }

  return NextResponse.json({
    items,
    unread: items.filter((i) => !i.read).length,
  });
}

/** POST — mark every currently-visible coupon as read for this customer. */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireCustomer(req);
  if (!session) {
    return NextResponse.json({ error: { code: 'UNAUTHENTICATED' } }, { status: 401 });
  }

  const now = new Date();
  const coupons = await prisma.coupon.findMany({
    where: {
      isActive: true,
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
    },
    select: { id: true },
  });
  if (coupons.length > 0) {
    await prisma.notificationRead.createMany({
      data: coupons.map((c) => ({ customerId: session.id, couponId: c.id })),
      skipDuplicates: true,
    });
  }
  // Event notifications (support replies) are marked read by row, scoped to
  // this customer. Concurrent new events stay unread for the next fetch.
  await prisma.notification.updateMany({
    where: { customerId: session.id, readAt: null },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ success: true });
}
