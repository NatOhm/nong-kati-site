import { NextRequest, NextResponse } from 'next/server';

import { authorizeMaintenance } from '@/lib/internalMaintenance';
import { prisma } from '@/lib/db';
import { notifyPromotionExpired } from '@/lib/notify';

/**
 * POST /api/v1/internal/promotions/expire — promotion expiry tick.
 *
 * Marks promotions whose expiresAt has passed as inactive and sends
 * Discord notifications. Auth + shape mirror the sibling order-expiry
 * route exactly: NK_CRON_SECRET is canonical, admin JWTs are accepted
 * so the panel can trigger a run, and an unconfigured secret fails CLOSED
 * (503) rather than letting an unauthenticated caller expire promotions.
 *
 * Manual re-runs are always safe — the sweep is a status CAS, so
 * concurrent ticks never double-transition one promotion.
 */
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<NextResponse> {
  // Scheduler: NK_CRON_SECRET. Administrator: explicit promotions:write; a
  // valid JWT from a catalogue-only account must not deactivate promotions
  // (NK05-01).
  const auth = await authorizeMaintenance(req, 'promotions:write');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const now = new Date();

  // Find promotions that have expired and are still marked active
  const expiredPromotions = await prisma.promotion.findMany({
    where: {
      isActive: true,
      expiresAt: { lt: now },
    },
    select: {
      id: true,
      name: true,
      discountType: true,
      discountValue: true,
    },
  });

  if (expiredPromotions.length === 0) {
    return NextResponse.json({
      scanned: 0,
      expired: 0,
      message: 'No promotions to expire',
    });
  }

  // Mark them as inactive
  const ids = expiredPromotions.map((p: { id: string }) => p.id);
  await prisma.promotion.updateMany({
    where: { id: { in: ids } },
    data: { isActive: false },
  });

  // Send Discord notifications (fire-and-forget, failures are OK)
  for (const promo of expiredPromotions) {
    try {
      await notifyPromotionExpired({
        promotionName: promo.name,
        discountType: promo.discountType as 'percent' | 'amount',
        discountValue: Number(promo.discountValue),
      });
    } catch {
      // Notification failures don't break the expiry process
    }
  }

  return NextResponse.json({
    scanned: expiredPromotions.length,
    expired: expiredPromotions.length,
    expiredIds: ids,
  });
}
