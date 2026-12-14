/**
 * POST /api/v1/internal/email-outbox/drain — delivery worker tick.
 *
 * Outbox rows are written tx-bound inside the fulfilment transaction
 * (audit #2); delivery is decoupled. On serverless there is no long-lived
 * worker, so delivery runs in three complementary ways:
 *   1. `after()` drain scheduled by every enqueue (primary, best-effort);
 *   2. an external cron pinging this endpoint (recovery for anything the
 *      after()-drain missed — serverless freeze, crash, provider outage);
 *   3. manual re-runs are always safe: claiming is a status CAS, so
 *      concurrent ticks never double-send one row.
 *
 * Auth: shared secret header `x-outbox-token` (or Authorization Bearer)
 * must equal NK_CRON_SECRET; admin JWTs are also accepted so the panel can
 * trigger a drain without holding the cron secret. Returns per-run
 * counters for observability.
 */
import { NextRequest, NextResponse } from 'next/server';

import { authorizeMaintenance } from '@/lib/internalMaintenance';
import { prisma } from '@/lib/db';
import { processDueEmails } from '@/lib/email/outbox';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest): Promise<NextResponse> {
  // Scheduler: NK_CRON_SECRET. Administrator: explicit orders:write, not just
  // any valid panel session (NK05-01).
  const auth = await authorizeMaintenance(req, 'orders:write', 'OUTBOX_DISABLED');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? '20');
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(1, Math.floor(limitParam)), 100)
    : 20;

  const stats = await processDueEmails(limit);
  const pendingRemaining = await prisma.emailOutbox.count({ where: { status: 'pending' } });
  const failedRemaining = await prisma.emailOutbox.count({ where: { status: 'failed' } });

  return NextResponse.json({
    ok: true,
    ...stats,
    pendingRemaining,
    failedRemaining,
  });
}
