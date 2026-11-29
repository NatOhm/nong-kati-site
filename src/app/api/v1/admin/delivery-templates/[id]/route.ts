/**
 * GET   /api/v1/admin/delivery-templates/:id — one template + current version.
 * PATCH /api/v1/admin/delivery-templates/:id — rename, move, archive, unarchive.
 *
 * Archive is the ONLY administrative removal (D7). There is no DELETE handler,
 * and none will be added: archived rows keep every version and every batch
 * provenance link, disappear from pickers by default, and stay readable with
 * `?includeArchived=1` for audit. Reversible and idempotent.
 *
 * A move (product never changes, package may) recomputes `scopeKey` server-side
 * and re-validates that the package belongs to the template's product. A name
 * collision in the new scope is a 409 and nothing moves.
 */
import { NextRequest, NextResponse } from 'next/server';

import { writeAuditLog } from '@/lib/auditLog';
import { prisma } from '@/lib/db';
import { templateScopeKey } from '@/lib/deliveryTemplate';
import {
  clientIp,
  guardTemplates,
  readJsonObject,
  serializeTemplate,
  templateError,
  type VersionShape,
} from '@/lib/deliveryTemplateApi';

export const dynamic = 'force-dynamic';

const ALLOWED_PATCH_MEMBERS = new Set(['name', 'variantId', 'isArchived']);
const MAX_NAME_CHARS = 120;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:read');
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const includeArchived = /^(1|true|yes)$/i.test(
    new URL(req.url).searchParams.get('includeArchived') ?? '',
  );

  const row = await prisma.deliveryTemplate.findUnique({
    where: { id },
    include: {
      versions: { orderBy: { version: 'desc' }, take: 1 },
      _count: { select: { versions: true } },
    },
  });
  if (!row) return templateError(404, 'TEMPLATE_NOT_FOUND');
  if (row.isArchived && !includeArchived) return templateError(409, 'TEMPLATE_ARCHIVED');

  return NextResponse.json({
    template: serializeTemplate(row, (row.versions[0] as VersionShape | undefined) ?? null),
    versionCount: row._count.versions,
  });
}

function isP2002(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:write');
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const body = await readJsonObject(req);
  if (!body) return templateError(400, 'INVALID_JSON');
  if (Object.keys(body).some((key) => !ALLOWED_PATCH_MEMBERS.has(key))) {
    return templateError(400, 'STRICT_BODY');
  }
  if (Object.keys(body).length === 0) return templateError(400, 'MISSING_FIELDS');

  const template = await prisma.deliveryTemplate.findUnique({
    where: { id },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });
  if (!template) return templateError(404, 'TEMPLATE_NOT_FOUND');

  let nextName = template.name;
  if ('name' in body) {
    nextName = typeof body['name'] === 'string' ? body['name'].trim() : '';
    if (!nextName) return templateError(400, 'MISSING_FIELDS', { field: 'name' });
    if (nextName.length > MAX_NAME_CHARS) {
      return templateError(400, 'FIELD_TOO_LONG', { field: 'name' });
    }
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(nextName)) {
      return templateError(400, 'CONTROL_CHARS', { field: 'name' });
    }
  }

  let nextVariantId = template.variantId;
  if ('variantId' in body) {
    const raw = body['variantId'];
    if (raw === null) nextVariantId = null;
    else if (typeof raw === 'string' && raw.trim()) nextVariantId = raw.trim();
    else return templateError(400, 'INVALID_FIELD', { field: 'variantId' });

    if (nextVariantId) {
      const variant = await prisma.productVariant.findUnique({
        where: { id: nextVariantId },
        select: { id: true, productId: true },
      });
      if (!variant || variant.productId !== template.productId) {
        return templateError(409, 'TEMPLATE_SCOPE_MISMATCH');
      }
    }
  }

  let nextArchived = template.isArchived;
  if ('isArchived' in body) {
    if (typeof body['isArchived'] !== 'boolean') {
      return templateError(400, 'INVALID_FIELD', { field: 'isArchived' });
    }
    nextArchived = body['isArchived'];
  }

  const nextScopeKey = templateScopeKey(template.productId, nextVariantId);
  const scopeChanged = nextScopeKey !== template.scopeKey;
  const nameChanged = nextName !== template.name;
  const archivedChanged = nextArchived !== template.isArchived;

  if (!scopeChanged && !nameChanged && !archivedChanged) {
    return NextResponse.json({
      template: serializeTemplate(
        template,
        (template.versions[0] as VersionShape | undefined) ?? null,
      ),
      unchanged: true,
    });
  }

  if (nameChanged || scopeChanged) {
    const collision = await prisma.deliveryTemplate.findFirst({
      where: { scopeKey: nextScopeKey, name: nextName, id: { not: id } },
      select: { id: true },
    });
    if (collision) return templateError(409, 'TEMPLATE_NAME_TAKEN');
  }

  const action = archivedChanged
    ? nextArchived
      ? 'delivery_template.archive'
      : 'delivery_template.unarchive'
    : 'delivery_template.update';

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.deliveryTemplate.update({
        where: { id },
        data: {
          ...(nameChanged ? { name: nextName } : {}),
          ...(scopeChanged ? { variantId: nextVariantId, scopeKey: nextScopeKey } : {}),
          ...(archivedChanged ? { isArchived: nextArchived } : {}),
          ...(nameChanged || scopeChanged || archivedChanged ? { updatedById: guard.adminId } : {}),
        },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      });

      await writeAuditLog({
        actorType: 'admin',
        actorId: guard.adminId,
        actorEmail: guard.adminEmail,
        action,
        tableName: 'DeliveryTemplate',
        recordId: id,
        diff: {
          before: { name: template.name, scopeKey: template.scopeKey, isArchived: template.isArchived },
          after: { name: row.name, scopeKey: row.scopeKey, isArchived: row.isArchived },
        },
        ipAddress: clientIp(req),
        metadata: {
          productId: template.productId,
          variantId: row.variantId,
          currentVersion: row.currentVersion,
        },
        tx,
      });

      return row;
    });

    return NextResponse.json({
      template: serializeTemplate(
        updated,
        (updated.versions[0] as VersionShape | undefined) ?? null,
      ),
    });
  } catch (error) {
    if (isP2002(error)) return templateError(409, 'TEMPLATE_NAME_TAKEN');
    console.error('[delivery-templates] patch failed', error);
    return templateError(500, 'UPDATE_FAILED');
  }
}
