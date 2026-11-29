/**
 * GET /api/v1/admin/delivery-templates/:id/versions/:version
 *
 * One immutable version, for diff and restore-as-new-version. Versions are
 * insert-only, so this read never changes: a pinned `(templateId, version)` is
 * exactly the definition an operator previewed.
 */
import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import {
  guardTemplates,
  serializeVersion,
  templateError,
  type VersionShape,
} from '@/lib/deliveryTemplateApi';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; version: string }> },
): Promise<NextResponse> {
  const guard = await guardTemplates(req, 'templates:read');
  if (guard instanceof NextResponse) return guard;

  const { id, version } = await params;
  const parsed = Number(version);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return templateError(400, 'INVALID_VERSION');
  }

  const row = await prisma.deliveryTemplateVersion.findUnique({
    where: { templateId_version: { templateId: id, version: parsed } },
  });
  if (!row) return templateError(404, 'VERSION_NOT_FOUND');

  return NextResponse.json({ version: serializeVersion(row as unknown as VersionShape) });
}
