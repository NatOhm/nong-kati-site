/**
 * GET  /api/v1/admin/delivery-templates — templates for one product (I05-B).
 * POST /api/v1/admin/delivery-templates — create a template + version 1 (I05-C).
 *
 * Returns DEFINITIONS only: labels, types, header, instructions, hash. There is
 * no `values` member at any depth, because a template has no place to keep one.
 *
 * Ordering is presentation, not precedence: the chosen package's own templates
 * come first, then the product defaults, each newest first. Nothing auto-applies
 * — the picker shows what exists and the server never merges an override with a
 * default (choosing one uses it in full).
 *
 * Gated on `templates:read` / `templates:write`; flag off answers 404.
 */
import { NextRequest, NextResponse } from 'next/server';

import { writeAuditLog } from '@/lib/auditLog';
import { prisma } from '@/lib/db';
import {
  assignFieldKeys,
  contentHash,
  templateScopeKey,
  validateTemplateContent,
  type TemplateContent,
} from '@/lib/deliveryTemplate';
import {
  clientIp,
  guardTemplates,
  readJsonObject,
  serializeTemplate,
  templateError,
  type VersionShape,
} from '@/lib/deliveryTemplateApi';

export const dynamic = 'force-dynamic';

const LIST_CAP = 100;
const ALLOWED_CREATE_MEMBERS = new Set(['productId', 'variantId', 'name', 'content']);
const MAX_NAME_CHARS = 120;

export async function GET(req: NextRequest): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:read');
  if (guard instanceof NextResponse) return guard;

  const url = new URL(req.url);
  const productId = (url.searchParams.get('productId') ?? '').trim();
  const variantId = (url.searchParams.get('variantId') ?? '').trim() || null;
  const includeArchived = /^(1|true|yes)$/i.test(url.searchParams.get('includeArchived') ?? '');

  if (!productId) return templateError(400, 'MISSING_FIELDS', { field: 'productId' });

  const rows = await prisma.deliveryTemplate.findMany({
    where: {
      productId,
      ...(variantId ? { OR: [{ variantId }, { variantId: null }] } : {}),
      ...(includeArchived ? {} : { isArchived: false }),
    },
    orderBy: [{ updatedAt: 'desc' }],
    take: LIST_CAP,
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });

  // Package matches (0), product defaults (1), then anything else (2). `rows`
  // is already newest-first, and a stable sort preserves that inside a rank.
  const rank = (row: { variantId: string | null }): number => {
    if (variantId && row.variantId === variantId) return 0;
    if (row.variantId === null) return 1;
    return 2;
  };
  const ordered = [...rows].sort((a, b) => rank(a) - rank(b));

  return NextResponse.json({
    templates: ordered.map((row) =>
      serializeTemplate(row, (row.versions[0] as VersionShape | undefined) ?? null),
    ),
    count: ordered.length,
    cappedAt: rows.length === LIST_CAP ? LIST_CAP : null,
  });
}

function isP2002(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:write');
  if (guard instanceof NextResponse) return guard;

  const body = await readJsonObject(req);
  if (!body) return templateError(400, 'INVALID_JSON');
  if (Object.keys(body).some((key) => !ALLOWED_CREATE_MEMBERS.has(key))) {
    return templateError(400, 'STRICT_BODY');
  }

  const productId = typeof body['productId'] === 'string' ? body['productId'].trim() : '';
  const variantRaw = body['variantId'];
  const variantId =
    variantRaw === null || variantRaw === undefined
      ? null
      : typeof variantRaw === 'string'
        ? variantRaw.trim() || null
        : undefined;
  if (variantId === undefined) return templateError(400, 'INVALID_FIELD', { field: 'variantId' });

  const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
  if (!productId || !name) return templateError(400, 'MISSING_FIELDS');
  if (name.length > MAX_NAME_CHARS) return templateError(400, 'FIELD_TOO_LONG', { field: 'name' });
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(name)) {
    return templateError(400, 'CONTROL_CHARS', { field: 'name' });
  }

  const content = body['content'];
  if (typeof content !== 'object' || content === null || Array.isArray(content)) {
    return templateError(400, 'STRICT_BODY');
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) return templateError(404, 'NOT_FOUND');

  if (variantId) {
    const variant = await prisma.productVariant.findUnique({
      where: { id: variantId },
      select: { id: true, productId: true },
    });
    if (!variant || variant.productId !== productId) {
      return templateError(409, 'TEMPLATE_SCOPE_MISMATCH');
    }
  }

  const assigned = assignFieldKeys((content as Record<string, unknown>)['fields'], []);
  if (!assigned.ok) {
    return templateError(400, 'VALIDATION_FAILED', {
      reason: assigned.error,
      message: assigned.message,
      ...(assigned.location ? { location: assigned.location } : {}),
    });
  }

  const validated = validateTemplateContent(
    { ...(content as Record<string, unknown>), fields: assigned.value },
    [],
  );
  if (!validated.ok) {
    return templateError(400, 'VALIDATION_FAILED', {
      reason: validated.error,
      message: validated.message,
      ...(validated.location ? { location: validated.location } : {}),
    });
  }

  const definition: TemplateContent = validated.value;
  const hash = await contentHash(definition);
  const scopeKey = templateScopeKey(productId, variantId);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const template = await tx.deliveryTemplate.create({
        data: {
          productId,
          variantId,
          scopeKey,
          name,
          currentVersion: 1,
          createdById: guard.adminId,
          updatedById: guard.adminId,
        },
      });
      const version = await tx.deliveryTemplateVersion.create({
        data: {
          templateId: template.id,
          version: 1,
          deliveryMethod: definition.deliveryMethod,
          destinationKey: definition.destinationKey,
          header: definition.header,
          fields: definition.fields as unknown as object,
          instructions: definition.instructions,
          contentHash: hash,
          createdById: guard.adminId,
        },
      });
      await writeAuditLog({
        actorType: 'admin',
        actorId: guard.adminId,
        actorEmail: guard.adminEmail,
        action: 'delivery_template.create',
        tableName: 'DeliveryTemplate',
        recordId: template.id,
        diff: null,
        ipAddress: clientIp(req),
        // Definitions, ids and shapes only — never instructions, never a value.
        metadata: {
          scopeKey,
          productId,
          variantId,
          version: 1,
          contentHash: hash,
          deliveryMethod: definition.deliveryMethod,
          fieldKeys: definition.fields.map((field) => field.key),
          fieldTypes: definition.fields.map((field) => field.type),
        },
        tx,
      });
      return { template, version };
    });

    return NextResponse.json(
      { template: serializeTemplate(created.template, created.version as VersionShape) },
      { status: 201 },
    );
  } catch (error) {
    if (isP2002(error)) return templateError(409, 'TEMPLATE_NAME_TAKEN');
    console.error('[delivery-templates] create failed', error);
    return templateError(500, 'CREATE_FAILED');
  }
}
