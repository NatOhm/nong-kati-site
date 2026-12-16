/**
 * Operational queues for Admin 3.0 (Phase 02).
 *
 * ONE definition per queue, read by both the dashboard and the destination
 * list. A count on the dashboard may only differ from the page it links to
 * because the page is filtered further by the operator — never because two
 * files compute the same question differently.
 *
 * What each queue means, in the database's own terms:
 *
 *  - slip:   an order the customer uploaded a slip for, still awaiting a
 *            verdict (`slipImageUrl` set, status `pending_payment`/`expired`).
 *  - blocked: paid, not delivered, and at least one line needs more units than
 *            can actually be handed over. "Can be handed over" is the
 *            authoritative sellable rule `sellableStock(stock, availableCodes)`
 *            — the same call the storefront and the inventory page make.
 *  - ready:  paid, not delivered, and every line's quantity is within that
 *            same sellable number. First delivery can go out now.
 *  - messages: conversations with at least one customer message no admin has
 *            read (the shared-inbox rule `/api/v1/admin/tickets/unread` uses).
 *  - lowStock: active PRODUCT rows whose summed usable estimate is at or below
 *            LOW_STOCK_THRESHOLD (the unit `/management/inventory` counts).
 *
 * Timestamps: the schema has no "paid at" and no delivery deadline. The slip
 * queue therefore ages from `slipUploadedAt` (exact) and the delivery queues
 * from `createdAt`, which is the order's own clock, not the payment's. The
 * dashboard says so instead of inventing an SLA.
 *
 * Read-only: this module writes nothing and calls no payment code.
 */

import { prisma } from '@/lib/db';
import { LOW_STOCK_THRESHOLD } from '@/lib/lowStock';
import { computeAvailability } from '@/lib/availability';
import { readPendingUnpaidDemand } from '@/lib/holds';
import { sellableStock } from '@/lib/stock';
import {
  QUEUE_AGE_BASIS,
  QUEUE_EMPTY_REASON,
  QUEUE_HREF,
  QUEUE_LABEL,
  type OpsQueueId,
  type OrderQueueId,
} from '@/lib/opsQueueCopy';
import { type Permission } from '@/types/auth';

export const PAID_UNDELIVERED_STATUSES = ['payment_confirmed', 'pending_manual_fulfilment'];
export const SLIP_PENDING_STATUSES = ['pending_payment', 'expired'];

export type { OpsQueueId, OrderQueueId } ;
export { QUEUE_HREF, QUEUE_LABEL };

export const ORDER_QUEUE_PERMISSION: Record<OrderQueueId, Permission> = {
  slip: 'orders:read',
  blocked: 'orders:read',
  ready: 'orders:read',
};

/** Which permission makes a queue's destination reachable. */
export const QUEUE_PERMISSION: Record<OpsQueueId, Permission> = {
  slip: 'orders:read',
  blocked: 'orders:read',
  ready: 'orders:read',
  messages: 'tickets:read',
  lowStock: 'inventory:read',
};


export interface OpsQueueItemView {
  id: string;
  title: string;
  meta: string;
  /** ISO timestamp the age is derived from, or null when none is honest. */
  waitingSince: string | null;
  href: string;
}

export interface OpsQueueView {
  id: OpsQueueId;
  label: string;
  count: number;
  href: string;
  emptyReason: string;
  ageBasis: string | null;
  oldest: string | null;
  /** Money held by this queue (slip only). Never revenue. */
  valueThb?: number;
  items: OpsQueueItemView[];
}

// ─── Pure readiness rule ───────────────────────────────────────────────────

export interface QueueOrderLine {
  variantId: string | null;
  quantity: number;
}

/**
 * First-delivery readiness. A line is blocked when its variant is unknown
 * (a detached historical line cannot be handed anything) or when the sellable
 * number is below the ordered quantity. Never reads the nominal counter alone.
 */
export function orderReadiness(
  lines: QueueOrderLine[],
  sellableByVariant: Map<string, number>,
): { ready: boolean; blockedLines: number } {
  let blockedLines = 0;
  for (const line of lines) {
    const sellable = line.variantId ? (sellableByVariant.get(line.variantId) ?? 0) : 0;
    if (!line.variantId || sellable < Math.max(0, line.quantity)) blockedLines += 1;
  }
  return { ready: blockedLines === 0, blockedLines };
}

/** Sellable units per variant — the one min(stock, available codes) call. */
export async function sellableByVariantFor(variantIds: string[]): Promise<Map<string, number>> {
  const ids = [...new Set(variantIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return new Map();
  const rows = await prisma.productVariant.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      stock: true,
      _count: { select: { giftCodes: { where: { status: 'available' } } } },
    },
  });
  return new Map(rows.map((row) => [row.id, sellableStock(row.stock, row._count.giftCodes)]));
}

// ─── Order ids per queue (used by the destination list too) ────────────────

/**
 * The exact order ids a queue holds. `/api/v1/admin/orders/search?queue=` puts
 * this list into `where.id`, so the destination shows the same rows the count
 * counted — no second implementation to drift.
 */
export async function orderIdsInQueue(queue: OrderQueueId): Promise<string[]> {
  if (queue === 'slip') {
    const rows = await prisma.order.findMany({
      where: { status: { in: SLIP_PENDING_STATUSES }, slipImageUrl: { not: null } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  const candidates = await prisma.order.findMany({
    where: { status: { in: PAID_UNDELIVERED_STATUSES } },
    select: {
      id: true,
      items: { select: { variantId: true, quantity: true } },
    },
  });
  if (candidates.length === 0) return [];

  const sellable = await sellableByVariantFor(
    candidates.flatMap((order) => order.items.map((line) => line.variantId ?? '')),
  );

  return candidates
    .filter((order) => orderReadiness(order.items, sellable).ready === (queue === 'ready'))
    .map((order) => order.id);
}

// ─── The dashboard's queue panel ───────────────────────────────────────────

const ITEMS_PER_QUEUE = 4;

async function slipQueue(): Promise<OpsQueueView> {
  const rows = await prisma.order.findMany({
    where: { status: { in: SLIP_PENDING_STATUSES }, slipImageUrl: { not: null } },
    orderBy: { slipUploadedAt: 'asc' },
    select: {
      id: true,
      orderNumber: true,
      slipUploadedAt: true,
      createdAt: true,
      totalAmountThb: true,
      items: { select: { productNameTh: true, quantity: true }, take: 1 },
    },
  });

  return {
    id: 'slip',
    label: QUEUE_LABEL.slip,
    count: rows.length,
    href: QUEUE_HREF.slip,
    emptyReason: QUEUE_EMPTY_REASON.slip,
    ageBasis: QUEUE_AGE_BASIS.slip,
    // What the customers say they paid, awaiting a verdict. Reported beside
    // confirmed sales and never added to them.
    valueThb: rows.reduce((sum, order) => sum + Number(order.totalAmountThb), 0),
    oldest: (rows[0]?.slipUploadedAt ?? rows[0]?.createdAt)?.toISOString() ?? null,
    items: rows.slice(0, ITEMS_PER_QUEUE).map((order) => ({
      id: order.id,
      title: order.orderNumber,
      meta: `${order.items[0]?.productNameTh ?? 'ไม่ทราบสินค้า'} · ${order.items[0]?.quantity ?? 0} หน่วย`,
      waitingSince: (order.slipUploadedAt ?? order.createdAt).toISOString(),
      href: `/management/orders?queue=slip&order=${encodeURIComponent(order.id)}`,
    })),
  };
}

async function deliveryQueues(): Promise<{ blocked: OpsQueueView; ready: OpsQueueView }> {
  const candidates = await prisma.order.findMany({
    where: { status: { in: PAID_UNDELIVERED_STATUSES } },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      orderNumber: true,
      createdAt: true,
      items: { select: { variantId: true, quantity: true, productNameTh: true } },
    },
  });

  const sellable = await sellableByVariantFor(
    candidates.flatMap((order) => order.items.map((line) => line.variantId ?? '')),
  );

  const blocked: typeof candidates = [];
  const ready: typeof candidates = [];
  for (const order of candidates) {
    if (orderReadiness(order.items, sellable).ready) ready.push(order);
    else blocked.push(order);
  }

  const view = (
    id: 'blocked' | 'ready',
    rows: typeof candidates,
  ): OpsQueueView => ({
    id,
    label: QUEUE_LABEL[id],
    count: rows.length,
    href: QUEUE_HREF[id],
    emptyReason: QUEUE_EMPTY_REASON[id],
    ageBasis: QUEUE_AGE_BASIS[id],
    oldest: rows[0]?.createdAt.toISOString() ?? null,
    items: rows.slice(0, ITEMS_PER_QUEUE).map((order) => ({
      id: order.id,
      title: order.orderNumber,
      meta:
        id === 'blocked'
          ? `ของไม่พอส่ง · ${order.items[0]?.productNameTh ?? 'ไม่ทราบสินค้า'}`
          : `${order.items[0]?.productNameTh ?? 'ไม่ทราบสินค้า'} · ${order.items.reduce((sum, line) => sum + line.quantity, 0)} หน่วย`,
      waitingSince: order.createdAt.toISOString(),
      href: `/management/orders?queue=${id}&order=${encodeURIComponent(order.id)}`,
    })),
  });

  return { blocked: view('blocked', blocked), ready: view('ready', ready) };
}

async function messageQueue(): Promise<OpsQueueView> {
  const where = { messages: { some: { authorType: 'customer', readByAdminAt: null } } } as const;
  const [count, rows] = await Promise.all([
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: ITEMS_PER_QUEUE,
      select: {
        id: true,
        ticketNumber: true,
        subject: true,
        createdAt: true,
        messages: {
          where: { authorType: 'customer', readByAdminAt: null },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { createdAt: true },
        },
      },
    }),
  ]);

  return {
    id: 'messages',
    label: QUEUE_LABEL.messages,
    count,
    href: QUEUE_HREF.messages,
    emptyReason: QUEUE_EMPTY_REASON.messages,
    ageBasis: QUEUE_AGE_BASIS.messages,
    oldest: (rows[0]?.messages[0]?.createdAt ?? rows[0]?.createdAt)?.toISOString() ?? null,
    items: rows.map((ticket) => ({
      id: ticket.id,
      title: ticket.ticketNumber,
      meta: ticket.subject,
      waitingSince: (ticket.messages[0]?.createdAt ?? ticket.createdAt).toISOString(),
      href: `/management/tickets?unread=1&ticket=${encodeURIComponent(ticket.id)}`,
    })),
  };
}

/**
 * Low stock, counted in the same unit `/management/inventory` counts: active
 * PRODUCT rows whose summed `estimatedAvailable` is at or below the threshold.
 */
export async function loadLowStockQueue(): Promise<{
  queue: OpsQueueView;
  products: Array<{ id: string; name: string; available: number }>;
}> {
  const variants = await prisma.productVariant.findMany({
    select: {
      id: true,
      productId: true,
      isActive: true,
      stock: true,
      product: { select: { name: true, isActive: true } },
      _count: { select: { giftCodes: { where: { status: 'available' } } } },
    },
  });
  const demand = await readPendingUnpaidDemand(variants.map((variant) => variant.id));

  const byProduct = new Map<string, { id: string; name: string; available: number }>();
  for (const variant of variants) {
    if (!variant.product.isActive) continue;
    const availability = computeAvailability({
      nominalStock: variant.stock,
      readyInventory: variant._count.giftCodes,
      pendingUnpaidDemand: demand.byVariant.get(variant.id) ?? 0,
    });
    const current = byProduct.get(variant.productId) ?? {
      id: variant.productId,
      name: variant.product.name,
      available: 0,
    };
    current.available += availability.estimatedAvailable;
    byProduct.set(variant.productId, current);
  }

  const low = [...byProduct.values()]
    .filter((product) => product.available <= LOW_STOCK_THRESHOLD)
    .sort((a, b) => a.available - b.available);

  return {
    queue: {
      id: 'lowStock',
      label: QUEUE_LABEL.lowStock,
      count: low.length,
      href: QUEUE_HREF.lowStock,
      emptyReason: QUEUE_EMPTY_REASON.lowStock,
      ageBasis: QUEUE_AGE_BASIS.lowStock,
      oldest: null,
      items: low.slice(0, ITEMS_PER_QUEUE).map((product) => ({
        id: product.id,
        title: product.name,
        meta: `ขายได้ประมาณ ${product.available} · เกณฑ์ ${LOW_STOCK_THRESHOLD}`,
        waitingSince: null,
        href: QUEUE_HREF.lowStock,
      })),
    },
    products: low,
  };
}

/**
 * All five queues. `allowed` prunes to the caller's permissions — the same
 * check the destination route performs, so a queue never advertises work the
 * role cannot open.
 */
export async function loadOpsQueues(
  allowed: (permission: Permission, queue: OpsQueueId) => boolean,
): Promise<OpsQueueView[]> {
  const wants = {
    slip: allowed(QUEUE_PERMISSION.slip, 'slip'),
    blocked: allowed(QUEUE_PERMISSION.blocked, 'blocked'),
    ready: allowed(QUEUE_PERMISSION.ready, 'ready'),
    messages: allowed(QUEUE_PERMISSION.messages, 'messages'),
    lowStock: allowed(QUEUE_PERMISSION.lowStock, 'lowStock'),
  };

  const [delivery, slip, messages, lowStock] = await Promise.all([
    wants.blocked || wants.ready ? deliveryQueues() : null,
    wants.slip ? slipQueue() : null,
    wants.messages ? messageQueue() : null,
    wants.lowStock ? loadLowStockQueue() : null,
  ]);

  const out: OpsQueueView[] = [];
  if (slip) out.push(slip);
  if (delivery && wants.blocked) out.push(delivery.blocked);
  if (delivery && wants.ready) out.push(delivery.ready);
  if (messages) out.push(messages);
  if (lowStock) out.push(lowStock.queue);
  return out;
}
