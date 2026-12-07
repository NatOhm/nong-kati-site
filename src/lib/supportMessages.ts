/**
 * Two-way support conversation history.
 *
 * Additive beside the legacy SupportTicket.message / adminReply columns, which
 * are still written so the previously deployed Build 739 reader keeps working
 * during rollout and after a rollback. SupportMessage is the new source of
 * truth for the conversation; the legacy columns are a compatibility mirror.
 *
 * Unread semantics:
 *  - Shared admin inbox: SupportTicket.adminReadAt is per TICKET, not per
 *    admin. One admin opening the conversation clears the team's unread badge
 *    for it; a new customer message sets it unread again for everyone.
 *  - Customer side: SupportTicket.customerReadAt is per ticket (one customer
 *    owns the conversation).
 *  - Reads mark only messages that existed when the snapshot was taken
 *    (`createdAt <= snapshotAt`), so a message arriving concurrently is never
 *    silently marked read.
 */
import { prisma } from '@/lib/db';

export interface SupportMessageView {
  id: string;
  authorType: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

export interface SupportThread {
  messages: SupportMessageView[];
  /** Messages the viewer has not read yet (as of this snapshot). */
  unreadCount: number;
}

function view(m: {
  id: string;
  authorType: string;
  authorName: string | null;
  body: string;
  createdAt: Date;
}): SupportMessageView {
  return {
    id: m.id,
    authorType: m.authorType,
    authorName: m.authorName,
    body: m.body,
    createdAt: m.createdAt.toISOString(),
  };
}

/** Conversation for one ticket, plus the viewer's unread count. */
export async function loadThread(
  ticketId: string,
  viewer: 'customer' | 'admin',
): Promise<SupportThread> {
  const unreadWhere =
    viewer === 'admin' ? { readByAdminAt: null } : { readByCustomerAt: null };
  const [rows, unreadCount] = await Promise.all([
    prisma.supportMessage.findMany({
      where: { ticketId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, authorType: true, authorName: true, body: true, createdAt: true },
    }),
    prisma.supportMessage.count({ where: { ticketId, ...unreadWhere } }),
  ]);
  return { messages: rows.map(view), unreadCount };
}

/**
 * Mark everything up to the given snapshot as read. Rows are matched by id
 * (not by timestamp range) so a concurrent insert is left unread.
 */
export async function markThreadRead(
  ticketId: string,
  viewer: 'customer' | 'admin',
  messageIds: string[],
): Promise<void> {
  if (messageIds.length === 0) return;
  const at = new Date();
  if (viewer === 'admin') {
    await prisma.$transaction([
      prisma.supportMessage.updateMany({
        where: { ticketId, id: { in: messageIds }, readByAdminAt: null },
        data: { readByAdminAt: at },
      }),
      prisma.supportTicket.update({ where: { id: ticketId }, data: { adminReadAt: at } }),
    ]);
  } else {
    await prisma.$transaction([
      prisma.supportMessage.updateMany({
        where: { ticketId, id: { in: messageIds }, readByCustomerAt: null },
        data: { readByCustomerAt: at },
      }),
      prisma.supportTicket.update({ where: { id: ticketId }, data: { customerReadAt: at } }),
    ]);
  }
}

/**
 * Append a customer message, mirror legacy state and flag the ticket unread
 * for the admin inbox. Returns the created message id.
 */
export async function appendCustomerMessage(input: {
  ticketId: string;
  customerId: string | null;
  customerName: string | null;
  body: string;
}): Promise<string> {
  const now = new Date();
  const message = await prisma.supportMessage.create({
    data: {
      ticketId: input.ticketId,
      authorType: 'customer',
      authorId: input.customerId,
      authorName: input.customerName,
      body: input.body,
      readByCustomerAt: now,
    },
    select: { id: true },
  });
  await prisma.supportTicket.update({
    where: { id: input.ticketId },
    data: {
      status: 'open',
      adminReadAt: null,
      // Legacy reader sees the newest customer text in `message`.
      message: input.body,
      updatedAt: now,
    },
  });
  return message.id;
}

/**
 * Append an admin reply, mirror the legacy adminReply column, and create the
 * customer's bell notification. Dedupe key is per message + recipient, so a
 * retry can never duplicate the notification.
 */
export async function appendAdminMessage(input: {
  ticketId: string;
  ticketNumber: string;
  customerId: string | null;
  adminId: string;
  adminName: string | null;
  subject: string;
  body: string;
}): Promise<{ messageId: string; notificationId: string | null }> {
  const now = new Date();
  const message = await prisma.supportMessage.create({
    data: {
      ticketId: input.ticketId,
      authorType: 'admin',
      authorId: input.adminId,
      authorName: input.adminName,
      body: input.body,
      readByAdminAt: now,
    },
    select: { id: true },
  });

  await prisma.supportTicket.update({
    where: { id: input.ticketId },
    data: {
      status: 'answered',
      adminReply: input.body,
      answeredById: input.adminId,
      answeredAt: now,
      adminReadAt: now,
      updatedAt: now,
    },
  });

  let notificationId: string | null = null;
  if (input.customerId) {
    try {
      const n = await prisma.notification.create({
        data: {
          customerId: input.customerId,
          type: 'support_reply',
          title: `แอดมินตอบกลับตั๋ว ${input.ticketNumber}`,
          body: input.subject,
          href: `/account/support?ticket=${encodeURIComponent(input.ticketId)}`,
          dedupeKey: `support_reply:${message.id}`,
        },
        select: { id: true },
      });
      notificationId = n.id;
    } catch {
      // A duplicate notification must not fail the reply itself.
    }
  }

  return { messageId: message.id, notificationId };
}

/** Admin unread count for the queue badge (shared-inbox semantics). */
export async function adminUnreadTicketCount(): Promise<number> {
  return prisma.supportTicket.count({ where: { adminReadAt: null } });
}
