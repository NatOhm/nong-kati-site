import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { writeAuditLog } from '@/lib/auditLog';
import { isUniqueViolation } from '@/lib/productInput';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  return getAdminToken(req);
}

/** How many `<slug>-copy[-n]` candidates to try before giving up. */
const SLUG_ATTEMPTS = 8;

/**
 * POST /api/v1/admin/products/[id]/duplicate — copy a product as a DRAFT
 * (products:write).
 *
 * The copy is catalogue structure only. It deliberately copies **no**
 * inventory and **no** history:
 *   • every variant starts at `stock: 0` — a copied stock number would claim
 *     deliverable units that do not exist;
 *   • no GiftCode, CodeUploadBatch, StockMove, InventorySnapshot, CartItem or
 *     OrderItem is created or linked — duplicating codes would sell the same
 *     credential twice;
 *   • `sku: null` because a SKU identifies one real catalogue entry;
 *   • `isActive: false`, so nothing reaches the storefront until an operator
 *     publishes it;
 *   • `imageUrl` is SHARED by path, not re-uploaded: the media sweeps only
 *     delete a file nothing references, and the copy references it too. See
 *     docs/quality-gates.md (shared images are never orphans).
 *
 * The display name gets a ` (สำเนา)` suffix. Every other field is a literal
 * copy, but two rows with the SAME name in the catalogue list is a real
 * operational hazard — the browser pass for PIX-I02 produced exactly that and
 * an operator could not tell which row they were editing.
 *
 * Failure modes: 404 NOT_FOUND, 409 SLUG_CONFLICT (after the retry budget).
 * One AuditLog row (`product.duplicate`) commits inside the transaction.
 */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { id } = await ctx.params;
  const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;

  const source = await prisma.product.findUnique({
    where: { id },
    include: {
      variants: { orderBy: { sortOrder: 'asc' } },
      tags: { select: { tagId: true } },
    },
  });
  if (!source) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
    const slug = attempt === 0 ? `${source.slug}-copy` : `${source.slug}-copy-${attempt + 1}`;
    try {
      const created = await prisma.$transaction(
        async (tx) => {
          const copy = await tx.product.create({
            data: {
              name: `${source.name} (สำเนา)`,
              slug,
              sku: null,
              description: source.description,
              shortDescription: source.shortDescription,
              imageUrl: source.imageUrl,
              categoryId: source.categoryId,
              isActive: false,
              isFeatured: false,
              variants: {
                create: source.variants.map((v) => ({
                  label: v.label,
                  price: v.price,
                  costThb: v.costThb,
                  memberPrice: v.memberPrice,
                  dealerPrice: v.dealerPrice,
                  // Zero inventory: the copy has no codes behind it.
                  stock: 0,
                  isActive: v.isActive,
                  sortOrder: v.sortOrder,
                })),
              },
              ...(source.tags.length > 0
                ? { tags: { create: source.tags.map((t) => ({ tagId: t.tagId })) } }
                : {}),
            },
            include: { variants: { orderBy: { sortOrder: 'asc' } } },
          });

          await writeAuditLog({
            actorType: 'admin',
            actorId: check.payload?.sub ?? 'unknown',
            actorEmail: check.payload?.email ?? '',
            action: 'product.duplicate',
            tableName: 'Product',
            recordId: copy.id,
            ipAddress,
            metadata: {
              sourceProductId: source.id,
              sourceSlug: source.slug,
              slug: copy.slug,
              variants: copy.variants.length,
              isActive: false,
            },
            tx,
          });
          return copy;
        },
        { timeout: 15000 },
      );

      return NextResponse.json(
        {
          id: created.id,
          slug: created.slug,
          name: created.name,
          isActive: created.isActive,
          variants: created.variants.map((v) => ({ id: v.id, label: v.label, stock: v.stock })),
        },
        { status: 201 },
      );
    } catch (e) {
      // Another copy took this slug between our read and our write: try the
      // next candidate. Anything else is a real failure.
      if (isUniqueViolation(e)) continue;
      console.error('[admin products] duplicate failed', id, e);
      return NextResponse.json({ error: 'DUPLICATE_FAILED' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'SLUG_CONFLICT' }, { status: 409 });
}
