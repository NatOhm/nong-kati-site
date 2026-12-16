import { access } from 'node:fs/promises';

import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';

import { isSameOrigin } from '@/lib/adminCsrf';
import { getAdminToken } from '@/lib/adminRequest';
import { prisma } from '@/lib/db';
import { imagePath } from '@/lib/imageStore';
import { checkPermission } from '@/lib/rbac';
import {
  normalizeStorefrontContent,
  popupReady,
  STOREFRONT_CONTENT_KEY,
  storefrontImageKey,
} from '@/lib/storefrontContent';
import { readStorefrontContent } from '@/lib/storefrontContentData';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const read = await checkPermission(token, 'settings:read');
  if (!read.allowed) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const setting = await readStorefrontContent();
  const [categories, write] = await Promise.all([
    prisma.category.findMany({
      select: { id: true, name: true, slug: true, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
    }),
    checkPermission(token, 'settings:write'),
  ]);
  return NextResponse.json({ ...setting, categories, canWrite: write.allowed });
}

function bad(message: string, status = 400): NextResponse {
  return NextResponse.json({ message }, { status });
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const permission = await checkPermission(token, 'settings:write');
  if (!permission.allowed || !isSameOrigin(req)) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !body['content']) return bad('ข้อมูลการตั้งค่าไม่ถูกต้อง');
  const revision = body['revision'];
  const current = await readStorefrontContent();
  const conflict = () => bad('มีการบันทึกจากอีกหน้าต่าง กรุณาโหลดการตั้งค่าใหม่ก่อนบันทึก', 409);
  if (revision !== current.revision) return conflict();

  const content = normalizeStorefrontContent(body['content']);
  const raw = body['content'] as Record<string, unknown>;
  const rawPopup = raw['popup'] as Record<string, unknown> | undefined;
  const rawCategory = Object.entries(raw['categoryImages'] ?? {});
  if (
    (raw['heroImage'] && !content.heroImage) ||
    (raw['promoImage'] && !content.promoImage) ||
    (rawPopup?.['image'] && !content.popup.image) ||
    rawCategory.some(([, src]) => !storefrontImageKey(src))
  ) return bad('กรุณาเลือกภาพจากปุ่มอัปโหลด');
  if (rawPopup?.['actionHref'] && !content.popup.actionHref) return bad('ลิงก์ต้องเป็นเส้นทางในร้าน หรือ URL แบบ HTTPS/HTTP');
  if (Boolean(content.popup.actionLabel) !== Boolean(content.popup.actionHref)) {
    return bad('กรุณาระบุทั้งข้อความปุ่มและลิงก์ปลายทาง');
  }
  if (content.popup.image && !content.popup.imageAlt && !content.popup.text && !content.popup.title) {
    return bad('กรุณาใส่คำอธิบายภาพสำหรับประกาศที่มีเฉพาะรูป');
  }
  if (content.popup.enabled && !popupReady(content.popup)) {
    return bad('กรุณาเพิ่มหัวข้อ ข้อความ หรือรูปประกาศก่อนเปิดใช้งาน');
  }

  const ids = Object.keys(content.categoryImages);
  if (ids.length) {
    const categories = await prisma.category.findMany({ where: { id: { in: ids } }, select: { id: true } });
    const valid = new Set(categories.map(({ id }) => id));
    content.categoryImages = Object.fromEntries(Object.entries(content.categoryImages).filter(([id]) => valid.has(id)));
  }
  const paths = new Set([content.heroImage, content.promoImage, content.popup.image, ...Object.values(content.categoryImages)]);
  for (const src of paths) {
    const key = storefrontImageKey(src);
    if (key && !(await access(imagePath(key)).then(() => true, () => false))) {
      const row = await prisma.siteSetting.findUnique({ where: { key: `image:${key}` }, select: { key: true } });
      if (!row) return bad('ไม่พบไฟล์รูป กรุณาอัปโหลดใหม่');
    }
  }

  const value = JSON.stringify(content);
  const data = { value, updatedBy: permission.payload?.sub ?? null };
  let updatedAt: Date;
  if (current.revision === null) {
    try {
      const row = await prisma.siteSetting.create({ data: { key: STOREFRONT_CONTENT_KEY, ...data } });
      updatedAt = row.updatedAt;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return conflict();
      throw error;
    }
  } else {
    updatedAt = new Date(Math.max(Date.now(), Date.parse(current.revision) + 1));
    const result = await prisma.siteSetting.updateMany({
      where: { key: STOREFRONT_CONTENT_KEY, updatedAt: new Date(current.revision) },
      data: { ...data, updatedAt },
    });
    if (!result.count) return conflict();
  }
  return NextResponse.json({ content, revision: updatedAt.toISOString() });
}
