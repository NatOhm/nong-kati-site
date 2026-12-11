import { NextRequest, NextResponse } from 'next/server';

import { adminListTickets } from '@/api/supportTickets';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/tickets — paged ticket list (tickets:read).
 * Supports ?status=open|answered|closed, ?q= search, ?page, ?pageSize.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'tickets:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const status = req.nextUrl.searchParams.get('status') ?? undefined;
  const q = req.nextUrl.searchParams.get('q') ?? undefined;
  // Dashboard queue link: conversations with an unread customer message.
  const unreadOnly = req.nextUrl.searchParams.get('unread') === '1';
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') ?? '1') || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number(req.nextUrl.searchParams.get('pageSize') ?? '50') || 50),
  );

  const result = await adminListTickets({
    ...(status ? { status } : {}),
    ...(q ? { q } : {}),
    ...(unreadOnly ? { unreadOnly: true } : {}),
    page,
    pageSize,
  });
  return NextResponse.json(result);
}
