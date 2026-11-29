/**
 * Server helpers shared by every delivery-template route (PIX-I05-B/C).
 *
 * One guard, one serializer, one error vocabulary. The guard order is
 * deliberate:
 *
 *   401  no token            — the caller is not signed in
 *   403  missing permission  — a real denial, with the real reason
 *   404  flag off            — the feature is not available; do not advertise it
 *
 * Flag-after-permission keeps an unprivileged role from learning that a feature
 * exists (403 is the honest answer for them) while a privileged role gets the
 * documented `FEATURE_DISABLED`. The flag is read here and nowhere else on the
 * template surface.
 */
import { NextRequest, NextResponse } from 'next/server';

import { getAdminToken } from '@/lib/adminRequest';
import { prisma } from '@/lib/db';
import { isDeliveryTemplatesEnabled } from '@/lib/featureFlags';
import { checkPermission } from '@/lib/rbac';
import type { Permission } from '@/types/auth';
import { templateFieldsFromJson, type TemplateField } from '@/lib/deliveryTemplate';

export interface TemplateCaller {
  ok: true;
  adminId: string;
  adminEmail: string;
}

export type TemplateGuard = TemplateCaller | NextResponse;

export function templateError(status: number, error: string, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error, ...(extra ?? {}) }, { status });
}

/**
 * Authentication → permission → feature flag. Callers must return the response
 * immediately when the result is a NextResponse.
 */
export async function guardTemplates(
  req: NextRequest,
  permission: Permission,
): Promise<TemplateGuard> {
  const token = getAdminToken(req);
  if (!token) return templateError(401, 'UNAUTHENTICATED');

  const check = await checkPermission(token, permission);
  if (!check.allowed) {
    return templateError(403, check.error ?? 'FORBIDDEN');
  }

  if (!isDeliveryTemplatesEnabled()) return templateError(404, 'FEATURE_DISABLED');

  return {
    ok: true,
    adminId: check.payload?.sub ?? 'unknown',
    adminEmail: check.payload?.email ?? 'unknown',
  };
}

export function clientIp(req: NextRequest): string | null {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
}

export async function readJsonObject(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export interface VersionShape {
  id: string;
  version: number;
  deliveryMethod: string;
  destinationKey: string | null;
  header: string;
  fields: unknown;
  instructions: string;
  contentHash: string;
  createdById: string;
  createdAt: Date;
}

/**
 * Version payload. `fields` is the stored JSON; when it cannot be parsed the
 * response says so instead of pretending the template is usable — a corrupt
 * version must fail loudly at selection, not render something unexpected.
 */
export function serializeVersion(row: VersionShape): Record<string, unknown> {
  const fields: TemplateField[] | null = templateFieldsFromJson(row.fields);
  return {
    id: row.id,
    version: row.version,
    deliveryMethod: row.deliveryMethod,
    destinationKey: row.destinationKey,
    header: row.header,
    fields: fields ?? [],
    ...(fields === null ? { fieldsCorrupt: true } : {}),
    instructions: row.instructions,
    contentHash: row.contentHash,
    createdById: row.createdById,
    createdAt: row.createdAt,
  };
}

export interface TemplateShape {
  id: string;
  name: string;
  productId: string;
  variantId: string | null;
  scopeKey: string;
  isArchived: boolean;
  currentVersion: number;
  createdById: string;
  updatedById: string;
  createdAt: Date;
  updatedAt: Date;
}

export function serializeTemplate(
  row: TemplateShape,
  version: VersionShape | null,
): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    productId: row.productId,
    variantId: row.variantId,
    scopeKey: row.scopeKey,
    isArchived: row.isArchived,
    currentVersion: row.currentVersion,
    createdById: row.createdById,
    updatedById: row.updatedById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: version ? serializeVersion(version) : null,
  };
}

/**
 * The row a pinned apply renders. `version` is REQUIRED — apply never resolves
 * "the current version" (DR-1), so a stale draft keeps the bytes it previewed.
 */
export async function loadPinnedVersion(templateId: string, version: number) {
  return prisma.deliveryTemplateVersion.findUnique({
    where: { templateId_version: { templateId, version } },
  });
}

export function parseIntParam(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isInteger(value) ? value : null;
}
