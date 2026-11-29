import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { computeAvailability } from '@/lib/availability';
import { readPendingUnpaidDemand } from '@/lib/holds';
import { normalizeProductShortDescription } from '@/lib/ogShareSettings';
import { writeAuditLog } from '@/lib/auditLog';
import {
  MAX_PRODUCT_NAME,
  MAX_PRODUCT_TEXT,
  MAX_VARIANTS_PER_PRODUCT,
  boundedText,
  isUniqueViolation,
  normalizeSku,
  parseNewVariant,
  slugBaseFor,
} from '@/lib/productInput';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/products — full catalog for the admin table (products:read).
 * Includes inactive products and archives; ordered newest first.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const products = await prisma.product.findMany({
    include: {
      category: { select: { id: true, name: true, slug: true } },
      variants: { orderBy: { sortOrder: 'asc' } },
      tags: { include: { tag: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Availability is additive and read-only (PIX-I01). Two grouped queries for
  // the whole page: available codes per variant, and pending unpaid demand per
  // variant. Neither reads customer identity and neither writes a row.
  const variantIds = products.flatMap((p) => p.variants.map((v) => v.id));
  const codesByVariant = new Map<string, number>();
  if (variantIds.length > 0) {
    const codeRows = await prisma.giftCode.groupBy({
      by: ['variantId'],
      where: { variantId: { in: variantIds }, status: 'available' },
      _count: { _all: true },
    });
    for (const row of codeRows) {
      if (row.variantId) codesByVariant.set(row.variantId, row._count._all);
    }
  }
  const demand = await readPendingUnpaidDemand(variantIds);

  return NextResponse.json(
    products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      description: p.description,
      shortDescription: p.shortDescription,
      imageUrl: p.imageUrl,
      categoryId: p.categoryId,
      categoryName: p.category.name,
      isActive: p.isActive,
      isFeatured: p.isFeatured,
      tags: p.tags.map((pt) => ({ id: pt.tag.id, name: pt.tag.name, slug: pt.tag.slug })),
      variants: p.variants.map((v) => {
        const codesAvailable = codesByVariant.get(v.id) ?? 0;
        return {
          id: v.id,
          label: v.label,
          price: Number(v.price),
          cost: v.costThb === null ? null : Number(v.costThb),
          memberPrice: v.memberPrice === null ? null : Number(v.memberPrice),
          dealerPrice: v.dealerPrice === null ? null : Number(v.dealerPrice),
          stock: v.stock,
          codesAvailable,
          // Quick Edit compares this before writing (409 STALE_VARIANT).
          updatedAt: v.updatedAt.toISOString(),
          ...computeAvailability({
            nominalStock: v.stock,
            readyInventory: codesAvailable,
            pendingUnpaidDemand: demand.byVariant.get(v.id) ?? 0,
          }),
          isActive: v.isActive,
          sortOrder: v.sortOrder,
        };
      }),
      createdAt: p.createdAt.toISOString(),
    })),
  );
}

/**
 * POST /api/v1/admin/products — create a product with variants (products:write).
 *
 * PIX-I02 hardening, all additive to the existing contract:
 *  • `isActive` is accepted explicitly, so Quick Add can create a DRAFT
 *    (omitted still means published, the previous behaviour).
 *  • a duplicate SKU is a 409 `SKU_TAKEN` (pre-check + P2002 catch), not the
 *    Prisma 500 the quick form used to surface as "HTTP 500".
 *  • packages are capped and text is bounded; SKU is normalized once.
 *  • the response carries every created package id so the caller can prove
 *    what it made without a second round trip.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }
  const b = body as Record<string, unknown>;

  const name = typeof b['name'] === 'string' ? boundedText(b['name'], MAX_PRODUCT_NAME) : '';
  if (!name) return NextResponse.json({ error: 'NAME_REQUIRED' }, { status: 400 });

  const categoryId = typeof b['categoryId'] === 'string' ? b['categoryId'] : '';
  if (!categoryId) return NextResponse.json({ error: 'CATEGORY_REQUIRED' }, { status: 400 });
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 400 });

  const slugBase =
    typeof b['slug'] === 'string' && b['slug'].trim() !== ''
      ? b['slug'].trim()
      : slugBaseFor(name);
  const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

  const description =
    typeof b['description'] === 'string'
      ? boundedText(b['description'], MAX_PRODUCT_TEXT)
      : null;
  // Short description — drives og:description on product link previews;
  // normalized the same way as PUT [id] (control chars out, 160 cap).
  const shortDescription =
    typeof b['shortDescription'] === 'string'
      ? normalizeProductShortDescription(b['shortDescription'])
      : null;
  const imageUrl =
    typeof b['imageUrl'] === 'string' && b['imageUrl'].startsWith('/') ? b['imageUrl'] : null;
  const isFeatured = b['isFeatured'] === true;
  // Draft by default? No — omitted means published, matching the old
  // behaviour. Quick Add sends `false` explicitly for a draft.
  const isActive = b['isActive'] !== false;

  const skuParse = normalizeSku(b['sku']);
  if (!skuParse.ok) return NextResponse.json({ error: 'INVALID_SKU' }, { status: 400 });
  const sku = skuParse.value;
  if (sku !== null) {
    const clash = await prisma.product.findUnique({ where: { sku }, select: { id: true } });
    if (clash) return NextResponse.json({ error: 'SKU_TAKEN' }, { status: 409 });
  }

  if (!Array.isArray(b['variants']) || b['variants'].length === 0) {
    return NextResponse.json({ error: 'VARIANTS_REQUIRED' }, { status: 400 });
  }
  if (b['variants'].length > MAX_VARIANTS_PER_PRODUCT) {
    return NextResponse.json(
      { error: 'TOO_MANY_VARIANTS', max: MAX_VARIANTS_PER_PRODUCT },
      { status: 400 },
    );
  }
  const variants = (b['variants'] as Record<string, unknown>[]).map(parseNewVariant);
  if (variants.some((v) => v === null)) {
    return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
  }

  // Optional tags at create time — validate all ids exist.
  let tagConnect: { tagId: string }[] = [];
  if (b['tagIds'] !== undefined) {
    if (!Array.isArray(b['tagIds'])) {
      return NextResponse.json({ error: 'INVALID_TAGS' }, { status: 400 });
    }
    const ids = [
      ...new Set((b['tagIds'] as unknown[]).filter((x): x is string => typeof x === 'string')),
    ];
    const valid = await prisma.tag.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (valid.length !== ids.length) {
      return NextResponse.json({ error: 'TAG_NOT_FOUND' }, { status: 400 });
    }
    tagConnect = ids.map((tagId) => ({ tagId }));
  }

  const dataFor = (productSlug: string) => ({
    name,
    slug: productSlug,
    sku,
    description,
    shortDescription: shortDescription === '' ? null : shortDescription,
    imageUrl,
    categoryId,
    isActive,
    isFeatured,
    variants: {
      create: variants.map((v, i) => ({
        label: v!.label,
        price: v!.price,
        memberPrice: v!.memberPrice,
        dealerPrice: v!.dealerPrice,
        stock: v!.stock,
        costThb: v!.cost,
        isActive: v!.isActive,
        sortOrder: i,
      })),
    },
    tags: { create: tagConnect },
  });

  let created: { id: string; slug: string; variants: { id: string; label: string }[] };
  try {
    created = await prisma.product.create({ data: dataFor(slug), include: { variants: true } });
  } catch (e) {
    if (isUniqueViolation(e, 'sku')) {
      return NextResponse.json({ error: 'SKU_TAKEN' }, { status: 409 });
    }
    if (!isUniqueViolation(e)) throw e;
    // Slug collision (two quick adds of the same name in the same second):
    // one retry with a random suffix, then an honest 409 instead of a 500.
    try {
      created = await prisma.product.create({
        data: dataFor(
          `${slugBase}-${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 6)}`,
        ),
        include: { variants: true },
      });
    } catch (retryError) {
      if (isUniqueViolation(retryError, 'sku')) {
        return NextResponse.json({ error: 'SKU_TAKEN' }, { status: 409 });
      }
      return NextResponse.json({ error: 'SLUG_TAKEN' }, { status: 409 });
    }
  }

  await writeAuditLog({
    actorType: 'admin',
    actorId: check.payload?.sub ?? 'unknown',
    actorEmail: check.payload?.email ?? '',
    action: 'product.create',
    tableName: 'Product',
    recordId: created.id,
    metadata: {
      slug: created.slug,
      sku,
      isActive,
      variants: created.variants.length,
    },
  });

  return NextResponse.json(
    {
      id: created.id,
      slug: created.slug,
      name,
      isActive,
      variants: created.variants.map((v) => ({ id: v.id, label: v.label })),
    },
    { status: 201 },
  );
}
