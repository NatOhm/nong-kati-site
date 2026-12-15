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
 * PATCH /api/v1/admin/search-aliases/[id] — rename one alias
 * (products:write). Body { alias }.
 */
export async function PATCH(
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }
  const parsed = normalizeAliasInput((body as Record<string, unknown>)['alias']);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const existing = await prisma.productAlias.findUnique({
    where: { id },
    select: {
      id: true,
      alias: true,
      productId: true,
      product: { select: { aliases: { select: { id: true, alias: true } } } },
    },
  });
  if (!existing) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (
    existing.product.aliases.some(
      (a) => a.id !== id && aliasesMatch(a.alias, parsed.alias),
    )
  ) {
    return NextResponse.json({ error: 'ALIAS_TAKEN' }, { status: 409 });
  }

  const updated = await prisma.productAlias.update({
    where: { id },
    data: { alias: parsed.alias },
    select: { id: true, alias: true },
  });
  await writeAuditLog({
    actorType: 'admin',
    actorId: check.payload?.sub ?? 'unknown',
    actorEmail: check.payload?.email ?? 'unknown',
    action: 'search_alias.update',
    tableName: 'ProductAlias',
    recordId: id,
    diff: { before: { alias: existing.alias }, after: { alias: updated.alias } },
    ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    metadata: { productId: existing.productId },
  });

  return NextResponse.json({ id: updated.id, alias: updated.alias });
}

/**
 * DELETE /api/v1/admin/search-aliases/[id] — remove one alias
 * (products:write). The product itself is untouched.
 */
export async function DELETE(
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

  const existing = await prisma.productAlias.findUnique({
    where: { id },
    select: { id: true, alias: true, productId: true },
  });
  if (!existing) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  await prisma.productAlias.delete({ where: { id } });
  await writeAuditLog({
    actorType: 'admin',
    actorId: check.payload?.sub ?? 'unknown',
    actorEmail: check.payload?.email ?? 'unknown',
    action: 'search_alias.delete',
    tableName: 'ProductAlias',
    recordId: id,
    diff: { before: { productId: existing.productId, alias: existing.alias }, after: null },
    ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    metadata: { productId: existing.productId },
  });

  return NextResponse.json({ ok: true });
}
