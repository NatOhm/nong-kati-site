import { NextResponse } from 'next/server';

import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/internal/ops-health — operational signals (roadmap §6) for
 * uptime monitors / cron pingers. Non-secret, but endpoint-level auth via
 * internal token (NK_INTERNAL_TOKEN) or admin JWT — same pair as
 * build-info — so the numbers are not public.
 *
 * Monitored signals (each maps to a roadmap §6 bullet):
 *  - paidUnfulfilledOrders   → "Paid but unfulfilled orders"
 *  - deadLetterEmails        → "Failed email-outbox entries"
 *  - openReconciliations     → reconciliation rows without a settled order
 *  - stuckSendingEmails      → outbox rows claimed >10 min (worker issues)
 *  - migrationDrift          → newest finished migration vs the migrations
 *                              directory shipped with THIS build
 *  - limiterMode             → shared|memory|strict (Redis outage visibility
 *                              — "Redis/rate-limiter outages")
 *
 * Webhook rejection counts land in the admin reconciliation queue via the
 * same AuditLog this reads; amount mismatches are verified inside the
 * webhook handler itself (mismatch → discard + console trail).
 */
export async function GET(req: Request): Promise<NextResponse> {
  const internalToken = process.env['NK_INTERNAL_TOKEN'];
  const header = req.headers.get('authorization');
  const bearerToken = header?.startsWith('Bearer ') ? header.slice(7) : '';

  let authenticated = false;
  if (internalToken && bearerToken && bearerToken === internalToken) authenticated = true;
  if (!authenticated && bearerToken) {
    const { verifyAdminJwt } = await import('@/lib/jwt');
    authenticated = Boolean(await verifyAdminJwt(bearerToken));
  }
  if (!authenticated) {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  // Package C (task 5): the shop's email history carries a long tail of
  // failures from before the outbox was fixed. A single `deadLetterEmails`
  // number therefore stayed high forever, and every reader (monitor, runbook,
  // operator) treated the same old rows as a new incident each time they were
  // looked at. The block below splits the SAME records into four questions a
  // reader can act on, and keeps every historical row untouched:
  //
  //   total              the whole historical backlog (never a threshold)
  //   last24h            what is actually new since the last look
  //   lastFailureAt      when the newest failure happened
  //   pending            queued and not yet attempted/delivered
  const failedSince = new Date(Date.now() - 24 * 60 * 60_000);

  const [
    paidUnfulfilled,
    deadLetters,
    reconciliations,
    stuckSending,
    latestFinished,
    shippedMigrations,
    failedLast24h,
    latestFailure,
    pendingNotifications,
  ] = await Promise.all([
    prisma.order.count({
      where: { status: 'pending_payment', paymentAttempts: { some: { status: 'succeeded' } } },
    }),
    prisma.emailOutbox.count({ where: { status: 'failed' } }),
    prisma.auditLog.count({ where: { action: 'payment_reconciliation_required' } }),
    prisma.emailOutbox.count({
      where: { status: 'sending', updatedAt: { lt: new Date(Date.now() - 10 * 60_000) } },
    }),
    prisma
      .$queryRawUnsafe<
        { migration_name: string }[]
      >('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1')
      .catch(() => [] as { migration_name: string }[]),
    prisma
      .$queryRawUnsafe<
        { count: bigint }[]
      >('SELECT COUNT(*) AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL')
      .catch(() => [] as { count: bigint }[]),
    // New failures only. `updatedAt` is the moment the attempt was last
    // written, which is when a row became `failed` (sentAt stays null).
    prisma.emailOutbox.count({ where: { status: 'failed', updatedAt: { gte: failedSince } } }),
    // Newest failure, not newest row: a 3-week-old backlog still sorts here.
    prisma.emailOutbox.findFirst({
      where: { status: 'failed' },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true },
    }),
    // Queued work — this is the number that responds to the current worker.
    prisma.emailOutbox.count({ where: { status: 'pending' } }),
  ]);

  const strictLimiter = process.env['NK_RATE_LIMIT_STRICT'] === 'true';
  const sharedLimiter = Boolean(
    process.env['UPSTASH_REDIS_REST_URL'] && process.env['UPSTASH_REDIS_REST_TOKEN'],
  );

  return NextResponse.json(
    {
      paidUnfulfilledOrders: paidUnfulfilled,
      // Kept for existing readers; `notifications.failed` is the same number.
      deadLetterEmails: deadLetters,
      // Notification monitoring (Package C): historical failures are context,
      // not an incident. A reader that alerts on `failed` repeats a months-old
      // problem on every check; `failedLast24h` is the field to alert on, and
      // `lastFailureAt` says whether that is minutes or months old.
      notifications: {
        failed: deadLetters,
        failedLast24h,
        lastFailureAt: latestFailure?.updatedAt.toISOString() ?? null,
        pending: pendingNotifications,
      },
      openReconciliations: reconciliations,
      stuckSendingEmails: stuckSending,
      // Live catalog state only. There is deliberately NO `drift` field: it
      // used to be hardcoded `false`, which is not a signal — a monitor that
      // can never go red teaches the reader to trust it (audit finding 3,
      // 2026-10-31). Real drift is caught by `prisma migrate deploy` on every
      // deploy, which compares the shipped directory against the DB. (The RLS
      // half of this sentence retired with the MariaDB port — MariaDB has no
      // row-level security, so there is nothing to verify.)
      migration: {
        latestFinished: latestFinished[0]?.migration_name ?? null,
        finishedCount: Number(shippedMigrations[0]?.count ?? 0),
      },
      limiter: {
        mode: sharedLimiter ? 'shared' : 'memory',
        strict: strictLimiter,
      },
      checkedAt: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
