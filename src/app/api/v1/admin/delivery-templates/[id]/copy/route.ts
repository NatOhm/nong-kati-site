/**
 * POST /api/v1/admin/delivery-templates/:id/copy — reuse by COPYING (R-2).
 *
 * The two-table model has product defaults and one-package overrides. "The same
 * format on these three packages" is therefore N independent templates, each
 * created here from the source with ALL of its versions. Copies never share
 * identity: editing the source does not change a copy, and editing a copy does
 * not change another package. That is the point — a shared format that silently
 * mutates three packages is a worse failure than three copies to maintain.
 *
 * All-or-nothing: every target must belong to the source's product, checked
 * before any insert. One foreign variant fails the whole request with
 * TEMPLATE_SCOPE_MISMATCH and nothing is written.
 *
 * No inventory, order or batch row is read or written.
 */
import { NextRequest, NextResponse } from 'next/server';

import { writeAuditLog } from '@/lib/auditLog';
import { prisma } from '@/lib/db';
import {
  MAX_COPY_TARGETS,
  contentHash,
  templateFieldsFromJson,
  templateScopeKey,
  type TemplateContent,
} from '@/lib/deliveryTemplate';
import { isDeliveryMethod } from '@/lib/deliveryRecord';
import {
  clientIp,
  guardTemplates,
  readJsonObject,
  templateError,
} from '@/lib/deliveryTemplateApi';

export const dynamic = 'force-dynamic';

const ALLOWED_COPY_MEMBERS = new Set(['productId', 'variantIds', 'nameSuffix']);
const MAX_NAME_CHARS = 120;
const MAX_SUFFIX_CHARS = 40;
const NAME_ATTEMPTS = 8;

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
  if (Object.keys(body).some((key) => !ALLOWED_COPY_MEMBERS.has(key))) {
    return templateError(400, 'STRICT_BODY');
  }

  const productId = typeof body['productId'] === 'string' ? body['productId'].trim() : '';
  const rawTargets = body['variantIds'];
  const nameSuffix = typeof body['nameSuffix'] === 'string' ? body['nameSuffix'] : '';

  if (!productId || !Array.isArray(rawTargets) || rawTargets.length === 0) {
    return templateError(400, 'MISSING_FIELDS');
  }
  if (rawTargets.length > MAX_COPY_TARGETS) {
    return templateError(400, 'TOO_MANY_TARGETS', { limit: MAX_COPY_TARGETS });
  }
  if (nameSuffix.length > MAX_SUFFIX_CHARS) {
    return templateError(400, 'FIELD_TOO_LONG', { field: 'nameSuffix' });
  }

  const variantIds = rawTargets.map((value) => (typeof value === 'string' ? value.trim() : ''));
  if (variantIds.some((value) => !value)) return templateError(400, 'INVALID_FIELD');
  if (new Set(variantIds).size !== variantIds.length) {
    return templateError(400, 'DUPLICATE_TARGET');
  }

  const source = await prisma.deliveryTemplate.findUnique({
    where: { id },
    include: { versions: { orderBy: { version: 'asc' } } },
  });
  if (!source) return templateError(404, 'TEMPLATE_NOT_FOUND');
  if (source.isArchived) return templateError(409, 'TEMPLATE_ARCHIVED');
  if (source.productId !== productId) return templateError(409, 'TEMPLATE_SCOPE_MISMATCH');
  if (source.versions.length === 0) return templateError(409, 'TEMPLATE_VERSION_CORRUPT');

  // Every target must belong to the product — verified BEFORE the transaction.
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: { id: true, productId: true },
  });
  const owned = new Map(variants.map((variant) => [variant.id, variant.productId]));
  if (variantIds.some((variantId) => owned.get(variantId) !== productId)) {
    return templateError(409, 'TEMPLATE_SCOPE_MISMATCH');
  }

  // Recompute each hash from the stored definition (the source hash is already
  // canonical, but a copied row must be verifiable on its own).
  const definitions: TemplateContent[] = [];
  for (const version of source.versions) {
    const fields = templateFieldsFromJson(version.fields);
    if (!fields || !isDeliveryMethod(version.deliveryMethod)) {
      return templateError(409, 'TEMPLATE_VERSION_CORRUPT', { version: version.version });
    }
    definitions.push({
      deliveryMethod: version.deliveryMethod,
      destinationKey: version.destinationKey,
      header: version.header,
      fields,
      instructions: version.instructions,
    });
  }
  const hashes = await Promise.all(definitions.map((definition) => contentHash(definition)));

  const baseName = `${source.name}${nameSuffix}`.slice(0, MAX_NAME_CHARS);

  try {
    const copies = await prisma.$transaction(async (tx) => {
      const created: { templateId: string; name: string }[] = [];

      for (const variantId of variantIds) {
        const scopeKey = templateScopeKey(productId, variantId);

        let name = '';
        for (let attempt = 1; attempt <= NAME_ATTEMPTS; attempt += 1) {
          const candidate = (
            attempt === 1 ? baseName : `${baseName} (${attempt})`
          ).slice(0, MAX_NAME_CHARS);
          const taken = await tx.deliveryTemplate.findFirst({
            where: { scopeKey, name: candidate },
            select: { id: true },
          });
          if (!taken) {
            name = candidate;
            break;
          }
        }
        if (!name) throw new Error('TEMPLATE_NAME_TAKEN');

        const template = await tx.deliveryTemplate.create({
          data: {
            productId,
            variantId,
            scopeKey,
            name,
            currentVersion: source.currentVersion,
            createdById: guard.adminId,
            updatedById: guard.adminId,
          },
        });

        for (let index = 0; index < source.versions.length; index += 1) {
          const version = source.versions[index]!;
          const definition = definitions[index]!;
          await tx.deliveryTemplateVersion.create({
            data: {
              templateId: template.id,
              version: version.version,
              deliveryMethod: definition.deliveryMethod,
              destinationKey: definition.destinationKey,
              header: definition.header,
              fields: definition.fields as unknown as object,
              instructions: definition.instructions,
              contentHash: hashes[index]!,
              createdById: guard.adminId,
            },
          });
        }

        await writeAuditLog({
          actorType: 'admin',
          actorId: guard.adminId,
          actorEmail: guard.adminEmail,
          action: 'delivery_template.copy',
          tableName: 'DeliveryTemplate',
          recordId: template.id,
          diff: null,
          ipAddress: clientIp(req),
          metadata: {
            sourceTemplateId: source.id,
            sourceVersion: source.currentVersion,
            productId,
            variantId,
            scopeKey,
            versionsCopied: source.versions.length,
          },
          tx,
        });

        created.push({ templateId: template.id, name });
      }

      return created;
    });

    return NextResponse.json(
      {
        copied: copies.length,
        templates: copies,
      },
      { status: 201 },
    );
  } catch (error) {
    if (isP2002(error) || (error instanceof Error && error.message === 'TEMPLATE_NAME_TAKEN')) {
      return templateError(409, 'TEMPLATE_NAME_TAKEN');
    }
    console.error('[delivery-templates] copy failed', error);
    return templateError(500, 'COPY_FAILED');
  }
}

