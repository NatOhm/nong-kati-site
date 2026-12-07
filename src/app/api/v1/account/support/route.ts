import { NextRequest, NextResponse } from 'next/server';

import { createSupportTicket } from '@/api/supportTickets';
import { getCustomerFromToken } from '@/api/customerAuth';
import { prisma } from '@/lib/db';
import { getClientIp, checkRateLimit } from '@/lib/rateLimit';
import { appendCustomerMessage, loadThread, markThreadRead } from '@/lib/supportMessages';

export const dynamic = 'force-dynamic';

const COOKIE = 'nk_session';

/**
 * GET /api/v1/account/support — the signed-in customer's tickets with any
 * admin replies (โต๊ะของคุณ list on the support page). Guests get an empty
 * list — they track their tickets by the ticket number returned at submit.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = req.cookies.get(COOKIE)?.value;
  const session = token ? await getCustomerFromToken(token) : null;
  if (!session) {
    return NextResponse.json({ tickets: [] });
  }

  // A specific ticket: full conversation + mark the customer's side read.
  const ticketId = req.nextUrl.searchParams.get('ticket');
  if (ticketId) {
    const ticket = await prisma.supportTicket.findFirst({
      where: { id: ticketId, customerId: session.id },
      select: { id: true, ticketNumber: true, subject: true, status: true, createdAt: true },
    });
    if (!ticket) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    const thread = await loadThread(ticket.id, 'customer');
    await markThreadRead(
      ticket.id,
      'customer',
      thread.messages.map((m) => m.id),
    ).catch(() => {});
    return NextResponse.json({
      ticket: { ...ticket, createdAt: ticket.createdAt.toISOString() },
      messages: thread.messages,
    });
  }

  const tickets = await prisma.supportTicket.findMany({
    where: { customerId: session.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      ticketNumber: true,
      subject: true,
      status: true,
      createdAt: true,
      adminReply: true,
      _count: { select: { messages: { where: { readByCustomerAt: null } } } },
    },
  });

  return NextResponse.json({
    tickets: tickets.map(({ _count, ...t }) => ({
      ...t,
      unreadCount: _count.messages,
      createdAt: t.createdAt.toISOString(),
    })),
  });
}

/**
 * POST /api/v1/account/support — submit a real support ticket.
 * Signed-in customers are linked automatically; guests may include
 * email+name in the body. Rate limits: 5/hour per IP, 5/24h per email.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const ip = getClientIp(req);
  // 5 tickets / hour per IP (per-email 5/24h lives in createSupportTicket).
  const ipRl = await checkRateLimit('_support_ticket_ip', ip, {
    route: '_support_ticket_ip',
    maxRequests: 5,
    windowMs: 3_600_000,
    keyBy: 'ip',
  });
  if (!ipRl.allowed) {
    return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 });
  }

  let body: {
    ticketId?: unknown;
    subject?: unknown;
    message?: unknown;
    email?: unknown;
    name?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  // Follow-up message on an existing conversation (signed-in owner only).
  if (typeof body.ticketId === 'string' && body.ticketId) {
    const token = req.cookies.get(COOKIE)?.value;
    const session = token ? await getCustomerFromToken(token) : null;
    if (!session) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 5000) {
      return NextResponse.json({ error: 'MESSAGE_REQUIRED' }, { status: 400 });
    }
    const ticket = await prisma.supportTicket.findFirst({
      where: { id: body.ticketId, customerId: session.id },
      select: { id: true, customerName: true, status: true },
    });
    if (!ticket) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (ticket.status === 'closed') {
      return NextResponse.json({ error: 'TICKET_CLOSED' }, { status: 409 });
    }
    await appendCustomerMessage({
      ticketId: ticket.id,
      customerId: session.id,
      customerName: ticket.customerName,
      body: message,
    });
    return NextResponse.json({ success: true });
  }

  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!subject || subject.length > 200) {
    return NextResponse.json({ error: 'SUBJECT_REQUIRED' }, { status: 400 });
  }
  if (!message || message.length > 5000) {
    return NextResponse.json({ error: 'MESSAGE_REQUIRED' }, { status: 400 });
  }

  // Resolve the customer session (optional — guests can also submit).
  const token = req.cookies.get(COOKIE)?.value;
  const session = token ? await getCustomerFromToken(token) : null;

  let email: string;
  let name: string | null;
  if (session) {
    email = session.email;
    const customer = await prisma.customer.findUnique({
      where: { id: session.id },
      select: { fullName: true },
    });
    name = customer?.fullName ?? null;
  } else {
    const guestEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const guestName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
      return NextResponse.json({ error: 'EMAIL_REQUIRED' }, { status: 400 });
    }
    email = guestEmail;
    name = guestName || null;
  }

  const result = await createSupportTicket({
    subject,
    message,
    email,
    name,
    customerId: session?.id ?? null,
    ip,
  });
  if ('error' in result) {
    return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 });
  }

  return NextResponse.json({
    ticketNumber: result.ticket.ticketNumber,
    createdAt: result.ticket.createdAt.toISOString(),
  });
}
