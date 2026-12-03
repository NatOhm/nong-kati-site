import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import {
  DEFAULT_PROMO_BANNER,
  normalizePromoBannerBody,
  parsePromoBanner,
  promoBannerVisible,
  type PromoBannerSettings,
} from '@/lib/promoBanner';
import { checkCtaDestination } from '@/lib/storefrontRoutes';

export type { PromoBannerSettings, PromoBannerTone } from '@/lib/promoBanner';

export const dynamic = 'force-dynamic';

function sameSettings(a: PromoBannerSettings, b: PromoBannerSettings): boolean {
  return (
    a.enabled === b.enabled &&
    a.headline === b.headline &&
    a.body === b.body &&
    a.ctaLabel === b.ctaLabel &&
    a.ctaHref === b.ctaHref &&
    a.tone === b.tone
  );
}

/** GET /api/v1/admin/settings/promo-banner — read saved settings (settings:read). */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'settings:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const row = await prisma.siteSetting.findUnique({ where: { key: 'promoBanner' } });
  if (!row) return NextResponse.json(DEFAULT_PROMO_BANNER, { status: 200 });
  return NextResponse.json(parsePromoBanner(row.value), { status: 200 });
}

/** PUT /api/v1/admin/settings/promo-banner — save settings (settings:write). */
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

  const current = await prisma.siteSetting.findUnique({ where: { key: 'promoBanner' } });
  const currentSettings: PromoBannerSettings = current
    ? parsePromoBanner(current.value)
    : { ...DEFAULT_PROMO_BANNER };
  const next = normalizePromoBannerBody(body as Record<string, unknown>, currentSettings);

  // An enabled banner without a headline would render nothing anyway; refuse
  // the save instead of storing a configuration that silently does nothing.
  if (next.enabled && !promoBannerVisible(next)) {
    return NextResponse.json({ error: 'HEADLINE_REQUIRED' }, { status: 400 });
  }

  // Warn (never block): a destination this build cannot answer is stored as
  // given — the shop may add that page later or use its own host — but the
  // response says so, so no client has to discover the 404 in production.
  const destination = checkCtaDestination(next.ctaHref);
  const ctaWarning =
    destination.kind === 'unknown'
      ? { code: 'CTA_DESTINATION_UNKNOWN', href: next.ctaHref, path: destination.path }
      : null;

  if (sameSettings(next, currentSettings)) {
    return NextResponse.json({ ...currentSettings, ctaWarning }, { status: 200 });
  }

  const value = JSON.stringify(next);
  const saved = await prisma.siteSetting.upsert({
    where: { key: 'promoBanner' },
    update: { value, updatedBy: check.payload?.sub ?? null },
    create: { key: 'promoBanner', value, updatedBy: check.payload?.sub ?? null },
  });

  return NextResponse.json({ ...parsePromoBanner(saved.value), ctaWarning }, { status: 200 });
}
