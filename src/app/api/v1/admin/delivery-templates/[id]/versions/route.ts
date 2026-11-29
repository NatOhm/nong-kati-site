/**
 * GET  /api/v1/admin/delivery-templates/:id/versions — version history (I05-B).
 * POST /api/v1/admin/delivery-templates/:id/versions — create version n+1 (I05-C).
 *
 * Versions are insert-only. An edit writes a new row and moves
 * `currentVersion` with a compare-and-set, so two operators editing the same
 * base produce exactly one winner:
 *
 *   T1  update currentVersion 3 → 4  (matched)
 *   T2  update currentVersion 3 → 4  (0 rows)  → 409 TEMPLATE_CONFLICT
 *
 * The unique `(templateId, version)` key is the backstop if the guard is ever
 * bypassed. A conflict writes NOTHING — no version row, no audit row.
 *
 * `fields` is omitted from the history list by default (see the GET). Pinned
 * reads include it.
 */
import { NextRequest, NextResponse } from 'next/server';

import { writeAuditLog } from '@/lib/auditLog';
import { prisma } from '@/lib/db';
import {
  assignFieldKeys,
  contentHash,
  templateFieldsFromJson,
  validateTemplateContent,
  type TemplateContent,
  type TemplateField,
} from '@/lib/deliveryTemplate';
import {
  clientIp,
  guardTemplates,
  parseIntParam,
  readJsonObject,
  serializeVersion,
  templateError,
  type VersionShape,
} from '@/lib/deliveryTemplateApi';

export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 50;
const ALLOWED_VERSION_MEMBERS = new Set(['expectedVersion', 'content']);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:read');
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const url = new URL(req.url);
  const includeFields = /^(1|true|yes)$/i.test(url.searchParams.get('includeFields') ?? '');
  const beforeVersion = parseIntParam(url.searchParams.get('beforeVersion'));
  const requested = parseIntParam(url.searchParams.get('limit'));
  const limit = Math.min(MAX_LIMIT, Math.max(1, requested ?? DEFAULT_LIMIT));

  const template = await prisma.deliveryTemplate.findUnique({
    where: { id },
    select: { id: true, isArchived: true },
  });
  if (!template) return templateError(404, 'TEMPLATE_NOT_FOUND');

  const rows = await prisma.deliveryTemplateVersion.findMany({
    where: {
      templateId: id,
      ...(beforeVersion !== null ? { version: { lt: beforeVersion } } : {}),
    },
    orderBy: { version: 'desc' },
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  return NextResponse.json({
    templateId: id,
    isArchived: template.isArchived,
    versions: page.map((row) => {
      const version = serializeVersion(row as unknown as VersionShape);
      if (!includeFields) delete (version as Record<string, unknown>)['fields'];
      return version;
    }),
    nextBeforeVersion: hasMore ? (page[page.length - 1]?.version ?? null) : null,
  });
}

function isP2002(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:write');
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  const body = await readJsonObject(req);
  if (!body) return templateError(400, 'INVALID_JSON');
  if (Object.keys(body).some((key) => !ALLOWED_VERSION_MEMBERS.has(key))) {
    return templateError(400, 'STRICT_BODY');
  }

  const expectedVersion = body['expectedVersion'];
  if (
    typeof expectedVersion !== 'number' ||
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 1
  ) {
    return templateError(400, 'MISSING_FIELDS', { field: 'expectedVersion' });
  }

  const content = body['content'];
  if (typeof content !== 'object' || content === null || Array.isArray(content)) {
    return templateError(400, 'STRICT_BODY');
  }

  const template = await prisma.deliveryTemplate.findUnique({
    where: { id },
    select: {
      id: true,
      productId: true,
      variantId: true,
      isArchived: true,
      currentVersion: true,
      versions: { orderBy: { version: 'asc' }, select: { version: true, fields: true } },
    },
  });
  if (!template) return templateError(404, 'TEMPLATE_NOT_FOUND');
  if (template.isArchived) return templateError(409, 'TEMPLATE_ARCHIVED');
  if (template.currentVersion !== expectedVersion) {
    return templateError(409, 'TEMPLATE_CONFLICT', { currentVersion: template.currentVersion });
  }

  const history: TemplateField[][] = [];
  for (const version of template.versions) {
    const fields = templateFieldsFromJson(version.fields);
    if (!fields) return templateError(409, 'TEMPLATE_VERSION_CORRUPT', { version: version.version });
    history.push(fields);
  }

  const assigned = assignFieldKeys((content as Record<string, unknown>)['fields'], history);
  if (!assigned.ok) {
    return templateError(400, 'VALIDATION_FAILED', {
      reason: assigned.error,
      message: assigned.message,
      ...(assigned.location ? { location: assigned.location } : {}),
    });
  }

  const validated = validateTemplateContent(
    { ...(content as Record<string, unknown>), fields: assigned.value },
    history,
  );
  if (!validated.ok) {
    return templateError(400, 'VALIDATION_FAILED', {
      reason: validated.error,
      message: validated.message,
      ...(validated.location ? { location: validated.location } : {}),
    });
  }

  const definition: TemplateContent = validated.value;
  const nextVersion = expectedVersion + 1;
  const hash = await contentHash(definition);

  try {
    const created = await prisma.$transaction(async (tx) => {
      // Compare-and-set FIRST: a second editor matched nothing and never
      // reaches the insert, so no duplicate version row is even attempted.
      const moved = await tx.deliveryTemplate.updateMany({
        where: { id, currentVersion: expectedVersion, isArchived: false },
        data: { currentVersion: nextVersion, updatedById: guard.adminId },
      });
      if (moved.count !== 1) throw new Error('TEMPLATE_CONFLICT');

      const version = await tx.deliveryTemplateVersion.create({
        data: {
          templateId: id,
          version: nextVersion,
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
        action: 'delivery_template.version',
        tableName: 'DeliveryTemplateVersion',
        recordId: version.id,
        diff: null,
        ipAddress: clientIp(req),
        metadata: {
          templateId: id,
          version: nextVersion,
          previousVersion: expectedVersion,
          contentHash: hash,
          deliveryMethod: definition.deliveryMethod,
          fieldKeys: definition.fields.map((field) => field.key),
          fieldTypes: definition.fields.map((field) => field.type),
        },
        tx,
      });

      return version;
    });

    return NextResponse.json(
      { version: serializeVersion(created as unknown as VersionShape), currentVersion: nextVersion },
      { status: 201 },
    );
  } catch (error) {
    if (isP2002(error)) {
      return templateError(409, 'TEMPLATE_CONFLICT', { currentVersion: expectedVersion });
    }
    if (error instanceof Error && error.message === 'TEMPLATE_CONFLICT') {
      return templateError(409, 'TEMPLATE_CONFLICT', { currentVersion: expectedVersion });
    }
    console.error('[delivery-templates] version create failed', error);
    return templateError(500, 'VERSION_FAILED');
  }
}
