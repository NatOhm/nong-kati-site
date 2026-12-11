import { NextRequest, NextResponse } from 'next/server';

import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { loadOpsQueues } from '@/lib/opsQueues';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/ops/queues — the dashboard's "งานที่ต้องจัดการ" panel.
 *
 * Permission: dashboard:read (the page's own gate). Each queue is pruned to the
 * destination's permission, so a finance viewer sees the order queues and a
 * support agent sees the message queue — the same boundary their menus apply.
 *
 * The queues carry no date-range parameter on purpose: changing the reporting
 * period must not change today's operational work.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'dashboard:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const perms = check.payload?.perms ?? [];
  const queues = await loadOpsQueues((permission) => perms.includes(permission));

  return NextResponse.json(
    { queues, generatedAt: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
