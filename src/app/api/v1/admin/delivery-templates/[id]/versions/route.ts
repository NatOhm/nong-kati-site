/**
 * GET  /api/v1/admin/delivery-templates/:id/versions — version history (I05-B).
 * POST /api/v1/admin/delivery-templates/:id/versions — create version n+1 (I05-C).
 *
 * Versions are insert-only. An edit writes a new row and moves
 * `currentVersion` with a compare-and-set, so two operators editing the same
 * base produce exactly one winner.
 *
 * AC-01: an optional `assignment: { name?, variantId? }` moves the rename/scope
 * change INTO that same transaction. The editor sends one request when both the
 * assignment and the definition changed, so a failed validation, a naming
 * collision or a lost CAS leaves the original name/package exactly as it was.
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
  templateScopeKey,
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
const ALLOWED_VERSION_MEMBERS = new Set(['expectedVersion', 'content', 'assignment']);
const ALLOWED_ASSIGNMENT_MEMBERS = new Set(['name', 'variantId']);
const MAX_NAME_CHARS = 120;

interface Assignment {
  name: string;
  variantId: string | null;
  scopeKey: string;
}

/**
 * AC-01: renaming/moving and writing a version are ONE decision, so they are
 * one request and one transaction. Parsing/validation happens before any write,
 * and the transaction below carries the assignment — a validation failure, a
 * naming collision or a lost CAS leaves the original assignment untouched.
 */
async function parseAssignment(
  raw: unknown,
  template: { productId: string; name: string; variantId: string | null },
): Promise<{ ok: true; value: Assignment | null } | { ok: false; response: NextResponse }> {
  if (raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, response: templateError(400, 'INVALID_FIELD', { field: 'assignment' }) };
  }
  const body = raw as Record<string, unknown>;
  if (Object.keys(body).some((key) => !ALLOWED_ASSIGNMENT_MEMBERS.has(key))) {
    return { ok: false, response: templateError(400, 'STRICT_BODY') };
  }

  let name = template.name;
  if ('name' in body) {
    name = typeof body['name'] === 'string' ? body['name'].trim() : '';
    if (!name) return { ok: false, response: templateError(400, 'MISSING_FIELDS', { field: 'name' }) };
    if (name.length > MAX_NAME_CHARS) {
      return { ok: false, response: templateError(400, 'FIELD_TOO_LONG', { field: 'name' }) };
    }
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(name)) {
      return { ok: false, response: templateError(400, 'CONTROL_CHARS', { field: 'name' }) };
    }
  }

  let variantId = template.variantId;
  if ('variantId' in body) {
    const rawVariant = body['variantId'];
    if (rawVariant === null || rawVariant === undefined) variantId = null;
    else if (typeof rawVariant === 'string' && rawVariant.trim()) variantId = rawVariant.trim();
    else return { ok: false, response: templateError(400, 'INVALID_FIELD', { field: 'variantId' }) };

    if (variantId) {
      const variant = await prisma.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, productId: true },
      });
      if (!variant || variant.productId !== template.productId) {
        return { ok: false, response: templateError(409, 'TEMPLATE_SCOPE_MISMATCH') };
      }
    }
  }

  return { ok: true, value: { name, variantId, scopeKey: templateScopeKey(template.productId, variantId) } };
}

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
      name: true,
      productId: true,
      variantId: true,
      scopeKey: true,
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

  const parsedAssignment = await parseAssignment(body['assignment'], template);
  if (!parsedAssignment.ok) return parsedAssignment.response;
  const assignment = parsedAssignment.value;
  const nameChanged = assignment !== null && assignment.name !== template.name;
  const scopeChanged = assignment !== null && assignment.scopeKey !== template.scopeKey;

  // Checked before the transaction so the operator gets a named 409; the
  // unique `(scopeKey, name)` index stays the backstop inside it.
  if (assignment && (nameChanged || scopeChanged)) {
    const collision = await prisma.deliveryTemplate.findFirst({
      where: { scopeKey: assignment.scopeKey, name: assignment.name, id: { not: id } },
      select: { id: true },
    });
    if (collision) return templateError(409, 'TEMPLATE_NAME_TAKEN');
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
        data: {
          currentVersion: nextVersion,
          updatedById: guard.adminId,
          // AC-01: the assignment rides the same CAS update, so it can never
          // land without the version (or the version without it).
          ...(nameChanged ? { name: assignment!.name } : {}),
          ...(scopeChanged
            ? { variantId: assignment!.variantId, scopeKey: assignment!.scopeKey }
            : {}),
        },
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
          ...(assignment
            ? {
                assignment: {
                  before: { name: template.name, scopeKey: template.scopeKey },
                  after: { name: assignment.name, scopeKey: assignment.scopeKey },
                },
              }
            : {}),
        },
        tx,
      });

      return version;
    });

    return NextResponse.json(
      {
        version: serializeVersion(created as unknown as VersionShape),
        currentVersion: nextVersion,
        ...(assignment
          ? {
              template: {
                id,
                name: assignment.name,
                variantId: assignment.variantId,
                scopeKey: assignment.scopeKey,
              },
            }
          : {}),
      },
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
