import { randomUUID } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';

import { isSameOrigin } from '@/lib/adminCsrf';
import { getAdminToken } from '@/lib/adminRequest';
import { prisma } from '@/lib/db';
import { writeImage } from '@/lib/imageStore';
import { imageDimensions, isWithinImageLimits, isWithinImageSize, MAX_IMAGE_BYTES } from '@/lib/imageValidation';
import { checkPermission } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const TYPES: Record<string, readonly string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/webp': ['webp'],
};

function isStaticImage(bytes: Buffer, type: string): boolean {
  if (type === 'image/png') {
    if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return false;
    let hasData = false;
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const size = bytes.readUInt32BE(offset);
      const chunk = bytes.toString('ascii', offset + 4, offset + 8);
      offset += size + 12;
      if (offset > bytes.length || chunk === 'acTL') return false;
      if (chunk === 'IDAT') hasData = true;
      if (chunk === 'IEND') return hasData && size === 0 && offset === bytes.length;
    }
    return false;
  }
  if (type === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 &&
      bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
  }
  return bytes.length >= 30 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' &&
    bytes.readUInt32LE(4) + 8 === bytes.length &&
    !(bytes.toString('ascii', 12, 16) === 'VP8X' && ((bytes[20] ?? 0) & 2));
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const permission = await checkPermission(token, 'settings:write');
  if (!permission.allowed || !isSameOrigin(req)) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }
  const tooLarge = () => NextResponse.json({ message: 'รูปภาพต้องไม่เกิน 5 MB' }, { status: 413 });
  if (Number(req.headers.get('content-length')) > MAX_IMAGE_BYTES + 16_384) return tooLarge();
  const form = await req.formData().catch(() => null);
  const file = form?.get('image');
  const extension = typeof file === 'object' && file ? file.name.toLowerCase().split('.').pop() : undefined;
  if (!file || typeof file === 'string' || !extension || !Object.hasOwn(TYPES, file.type) || !TYPES[file.type]?.includes(extension)) {
    return NextResponse.json({ message: 'รองรับภาพนิ่ง PNG, JPG และ WebP เท่านั้น' }, { status: 400 });
  }
  if (!isWithinImageSize(file.size)) return tooLarge();
  const bytes = Buffer.from(await file.arrayBuffer());
  const dimensions = imageDimensions(bytes, file.type);
  if (!dimensions || !isWithinImageLimits(dimensions) || !isStaticImage(bytes, file.type)) {
    return NextResponse.json({ message: 'ไฟล์ไม่ได้เป็นภาพนิ่งที่รองรับ หรือมีขนาดพิกเซลใหญ่เกินกำหนด' }, { status: 400 });
  }
  const suffix = extension === 'jpeg' ? 'jpg' : extension;
  const key = `storefront-${randomUUID().replaceAll('-', '')}-${suffix}`;
  try {
    await writeImage(key, bytes);
  } catch {
    await prisma.siteSetting.create({
      data: {
        key: `image:${key}`,
        value: `data:${file.type};base64,${bytes.toString('base64')}`,
        updatedBy: permission.payload?.sub ?? null,
      },
    });
  }
  return NextResponse.json({ path: `/api/v1/images/${key}` }, { status: 201 });
}
