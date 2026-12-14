/**
 * POST /api/v1/internal/orders/expire — unpaid-order expiry tick.
 *
 * Checkout creates a `pending_payment` order before the customer commits to
 * a payment action, so abandoned checkouts leave real rows behind. Before
 * this endpoint nothing in the repository ever expired them (review
 * finding #2, 2026-10-05): `updateOrderStatus` (since deleted) permitted
 * `pending_payment → expired` but had no caller, and the inventory queue
 * in the since-deleted `src/lib/jobs/mockQueue.ts` had no registered
 * handlers.
 *
 * Auth + shape mirror the sibling email-outbox drain route exactly: the
 * shared secret header must equal NK_CRON_SECRET, admin JWTs are accepted
 * so the panel can trigger a run without holding the cron secret, and an
 * unconfigured secret fails CLOSED (503) rather than letting an
 * unauthenticated caller expire live orders.
 *
 * Manual re-runs are always safe — the sweep is a status CAS, so
 * concurrent ticks never double-transition one order.
 */
import { NextRequest, NextResponse } from 'next/server';

import { authorizeMaintenance } from '@/lib/internalMaintenance';
import { expireUnpaidOrders } from '@/lib/orderExpiry';
import { notifyOrderExpired } from '@/lib/notify';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<NextResponse> {
  // The scheduler authenticates with NK_CRON_SECRET; an administrator needs
  // the explicit orders:write capability. A bare valid JWT no longer suffices
  // (NK05-01).
  const auth = await authorizeMaintenance(req, 'orders:write');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limitParam = Number(req.nextUrl.searchParams.get('batch') ?? '100');
  const batchSize = Number.isFinite(limitParam)
    ? Math.min(Math.max(1, Math.floor(limitParam)), 500)
    : 100;

  const result = await expireUnpaidOrders({ batchSize });

  // Zero expired → zero messages: the sweep ticks every 10 minutes and most
  // runs clear nothing, so announcing every run would bury the channel.
  if (result.expired > 0) void notifyOrderExpired({ count: result.expired });

  return NextResponse.json({ ok: true, ...result });
}