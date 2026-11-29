import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { computeAvailability, sumAvailability } from '@/lib/availability';
import { readPendingUnpaidDemand } from '@/lib/holds';
import { decryptCode, maskCode } from '@/lib/crypto/giftCode';
import { adjustStockAtomic } from '@/lib/inventoryWrite';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/inventory — live stock per variant with recent activity.
 * Requires inventory:read.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'inventory:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const products = await prisma.product.findMany({
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    include: {
      category: { select: { name: true } },
      variants: {
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
      },
    },
  });

  // One grouped demand query for the whole page — never one per variant
  // (remote MySQL, ~200 ms a round trip). Read-only: PIX-I01 writes nothing.
  const variantIds = products.flatMap((p) => p.variants.map((vv) => vv.id));
  const demand = await readPendingUnpaidDemand(variantIds);
  const availabilityFor = (variantId: string, stock: number, codes: number) =>
    computeAvailability({
      nominalStock: stock,
      readyInventory: codes,
      pendingUnpaidDemand: demand.byVariant.get(variantId) ?? 0,
    });

  // Product-level rows (each product currently has one variant; multi-variant
  // products expose the primary variant for stock ops and a variantCount).
  const items = products.map((p) => {
    const v = p.variants[0] ?? null;
    const codesAvailable = p.variants.reduce((sum, vv) => sum + vv._count.giftCodes, 0);
    // Totals are the SUM of per-package minima — see sumAvailability.
    const productAvailability = sumAvailability(
      p.variants.map((vv) => availabilityFor(vv.id, vv.stock, vv._count.giftCodes)),
    );
    return {
      id: p.id,
      variantId: v?.id ?? null,
      variantLabel: v?.label ?? null,
      variantCount: p.variants.length,
      // Every variant, not just the first — the codes dialog needs real tabs
      // for multi-variant products (previously only variant[0] was reachable).
      variants: p.variants.map((vv) => ({
        id: vv.id,
        label: vv.label,
        // `stock`/`codesAvailable` stay for every existing consumer.
        stock: vv.stock,
        codesAvailable: vv._count.giftCodes,
        ...availabilityFor(vv.id, vv.stock, vv._count.giftCodes),
        // The paste dialog routes only active variants (like stock/bulk), so
        // its live preview needs to know which these are.
        isActive: vv.isActive,
        updatedAt: vv.updatedAt.toISOString(),
      })),
      sku: p.sku,
      name: p.name,
      categoryName: p.category.name,
      imageUrl: p.imageUrl,
      description: p.description,
      price: v ? Number(v.price) : null,
      cost: v && v.costThb !== null ? Number(v.costThb) : null,
      stock: v ? v.stock : 0,
      codesAvailable,
      ...productAvailability,
      isActive: p.isActive,
      isFeatured: p.isFeatured,
    };
  });

  // Recent stock moves (last 50) for the ประวัติการจัดสต๊อก table.
  const moves = await prisma.stockMove.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { variant: { select: { label: true, product: { select: { name: true } } } } },
  });

  // Codes detached from their product (a purge nulls `variantId`, migration
  // 20261025150000) belong to no product row, so before this they appeared in
  // NO admin list at all — while still counting as `available` stock and being
  // sellable by nothing. Production held 13 of them on 2026-11-17. They are
  // listed here, MASKED like every other account, so they can be retired
  // deliberately instead of being invisible.
  const [orphanTotal, orphanAvailable, orphanRows] = await Promise.all([
    prisma.giftCode.count({ where: { variantId: null } }),
    prisma.giftCode.count({ where: { variantId: null, status: 'available' } }),
    prisma.giftCode.findMany({
      where: { variantId: null, status: 'available' },
      orderBy: { createdAt: 'asc' },
      take: 200,
    }),
  ]);

  return NextResponse.json({
    items,
    // Which orders the pending-demand number counted. Advisory data for
    // `inventory:read` holders only; it carries no customer identity and is
    // NOT a reservation — see src/lib/holds.ts.
    pendingDemand: {
      windowMinutes: demand.window.timeoutMinutes,
      cutoff: demand.window.cutoff.toISOString(),
      isReservation: false,
    },
    orphans: {
      /** Every detached code, whatever its status — the honesty line. */
      total: orphanTotal,
      /** The ones that still claim to be sellable: the actionable set. */
      available: orphanAvailable,
      codes: orphanRows.map((r) => {
        let masked: string;
        try {
          masked = maskCode(decryptCode(r.codeEncrypted, r.nonce, r.keyVersion));
        } catch {
          // Same rule as the per-variant list: one unreadable row must not
          // blank the section that exists to show it.
          masked = '(อ่านไม่ได้)';
        }
        return { id: r.id, masked, createdAt: r.createdAt.toISOString() };
      }),
    },
    moves: moves.map((m) => ({
      id: m.id,
      variantLabel: m.variant.label,
      productName: m.variant.product.name,
      delta: m.delta,
      reason: m.reason,
      note: m.note,
      stockAfter: m.stockAfter,
      // Batch correlation for bulk paste/void rows (additive): the chip in
      // the stock history uses it to offer "undo this paste".
      refId: m.refId,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

/**
 * POST /api/v1/admin/inventory — restock or adjust a variant's stock.
 * Body: { variantId, delta, reason?, note? } — delta can be negative.
 * Updates stock and writes a StockMove atomically.
 * Requires inventory:upload (เติมสต๊อก).
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'inventory:upload');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const variantId = String(b['variantId'] ?? '');
  const delta = Number(b['delta'] ?? 0);
  const reason = typeof b['reason'] === 'string' ? b['reason'] : 'restock';
  const note = typeof b['note'] === 'string' ? b['note'] : null;

  if (!variantId || !Number.isInteger(delta) || delta === 0) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  if (!Number.isSafeInteger(delta)) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // One owner for the delta (src/lib/inventoryWrite.ts): the increment is a
      // single atomic statement, and a negative delta is floored CONDITIONALLY
      // (`stock < amount`) instead of a blind `0` — a concurrent restock
      // committing between the two statements is no longer erased. The stock
      // returned here was read AFTER the write, so the ledger cannot record a
      // number that never existed.
      const applied = await adjustStockAtomic(tx, variantId, delta);
      if (!applied) return null;
      await tx.stockMove.create({
        data: {
          variantId,
          delta,
          reason: delta > 0 ? reason : 'adjust',
          refType: 'manual',
          note,
          stockAfter: applied.stock,
          actorType: 'admin',
          actorId: check.payload?.sub ?? null,
        },
      });
      const label = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { label: true },
      });
      return { stock: applied.stock, label: label?.label ?? '' };
    });

    if (!result) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    return NextResponse.json({ stock: result.stock, label: result.label });
  } catch (err) {
    console.error('[inventory] stock adjust failed', err);
    return NextResponse.json({ error: 'ADJUST_FAILED' }, { status: 500 });
  }
}
