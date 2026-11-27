import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import {
  DEFAULT_PRODUCT_FRAME_SETTINGS,
  normalizeProductFrameSettings,
  parseProductFrameSettings,
  type ProductFrameSettings,
} from '@/lib/productFrames';

export type { ProductFrameSettings } from '@/lib/productFrames';

export const dynamic = 'force-dynamic';

function sameSettings(a: ProductFrameSettings, b: ProductFrameSettings): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** GET /api/v1/admin/settings/product-frames — full settings (settings:read). */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'settings:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const row = await prisma.siteSetting.findUnique({ where: { key: 'productFrames' } });
  if (!row) return NextResponse.json(DEFAULT_PRODUCT_FRAME_SETTINGS, { status: 200 });
  return NextResponse.json(parseProductFrameSettings(row.value), { status: 200 });
}

/**
 * PUT /api/v1/admin/settings/product-frames — save settings (settings:write).
 *
 * Validation is the lib's: unknown preset ids, unparseable or inverted
 * timestamps and overlapping windows are refused with a 400 and a named error,
 * never silently repaired. Overlay URLs are not part of the payload — the only
 * accepted identity for a frame is one of the four registry ids — so this
 * endpoint cannot be pointed at arbitrary remote assets.
 */
export async function PUT(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'settings:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  const currentRow = await prisma.siteSetting.findUnique({ where: { key: 'productFrames' } });
  const current: ProductFrameSettings = currentRow
    ? parseProductFrameSettings(currentRow.value)
    : { ...DEFAULT_PRODUCT_FRAME_SETTINGS };

  const result = normalizeProductFrameSettings(body as Record<string, unknown>, current);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  const next = result.settings;

  if (sameSettings(next, current)) {
    return NextResponse.json(current, { status: 200 });
  }

  const value = JSON.stringify(next);
  const saved = await prisma.siteSetting.upsert({
    where: { key: 'productFrames' },
    update: { value, updatedBy: check.payload?.sub ?? null },
    create: { key: 'productFrames', value, updatedBy: check.payload?.sub ?? null },
  });

  return NextResponse.json(parseProductFrameSettings(saved.value), { status: 200 });
}
