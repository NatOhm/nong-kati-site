import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/tickets/unread — global support badge.
 *
 * Counts CONVERSATIONS with at least one customer message the shared inbox has
 * not read, so the number on every management page matches the unread badges in
 * /management/tickets (per ticket, not per message: one conversation that got
 * three replies is still one thing to open).
 *
 * Permission: tickets:read — the same gate as the list it points at.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'tickets:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const rows = await prisma.supportMessage.findMany({
    where: { authorType: 'customer', readByAdminAt: null },
    select: { ticketId: true },
    distinct: ['ticketId'],
  });

  return NextResponse.json({ unread: rows.length });
}
