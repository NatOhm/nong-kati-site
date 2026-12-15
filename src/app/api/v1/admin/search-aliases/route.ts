import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { writeAuditLog } from '@/lib/auditLog';
import { aliasesMatch, normalizeAliasInput } from '@/lib/search/aliasInput';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  return getAdminToken(req);
}

/**
 * GET /api/v1/admin/search-aliases — products with their staff-maintained
 * search aliases (products:read). Suggestions and full search both read the
 * same ProductAlias rows through the catalogue reader.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const products = await prisma.product.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      slug: true,
      isActive: true,
      category: { select: { name: true } },
      aliases: { orderBy: { createdAt: 'asc' }, select: { id: true, alias: true, createdAt: true } },
    },
  });

  return NextResponse.json({
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      isActive: p.isActive,
      categoryName: p.category.name,
      aliases: p.aliases.map((a) => ({
        id: a.id,
        alias: a.alias,
        createdAt: a.createdAt.toISOString(),
      })),
    })),
  });
}

/**
 * POST /api/v1/admin/search-aliases — add a search alias to one product
 * (products:write). Body { productId, alias }.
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
  const productId = typeof b['productId'] === 'string' ? b['productId'].trim() : '';
  if (productId === '') return NextResponse.json({ error: 'PRODUCT_REQUIRED' }, { status: 400 });
  const parsed = normalizeAliasInput(b['alias']);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, aliases: { select: { id: true, alias: true } } },
  });
  if (!product) return NextResponse.json({ error: 'PRODUCT_NOT_FOUND' }, { status: 404 });
  if (product.aliases.some((a) => aliasesMatch(a.alias, parsed.alias))) {
    return NextResponse.json({ error: 'ALIAS_TAKEN' }, { status: 409 });
  }

  const created = await prisma.productAlias.create({
    data: { productId, alias: parsed.alias },
    select: { id: true, alias: true, createdAt: true },
  });
  await writeAuditLog({
    actorType: 'admin',
    actorId: check.payload?.sub ?? 'unknown',
    actorEmail: check.payload?.email ?? 'unknown',
    action: 'search_alias.create',
    tableName: 'ProductAlias',
    recordId: created.id,
    diff: { before: null, after: { productId, alias: created.alias } },
    ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    metadata: { productId },
  });

  return NextResponse.json(
    {
      id: created.id,
      productId,
      alias: created.alias,
      createdAt: created.createdAt.toISOString(),
    },
    { status: 201 },
  );
}
