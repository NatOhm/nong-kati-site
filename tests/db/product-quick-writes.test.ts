/**
 * PIX-I02 — quick product writes on the real engine (2026-11-29).
 *
 * `npm test` mocks Prisma, so it proves the contracts but not what MariaDB
 * does. This spec drives the actual route handlers against a throwaway schema
 * and asserts the two claims that matter most for a catalogue operator:
 *
 *   DUP  Duplicating a product with 10 stock and 10 deliverable codes produces
 *        a DRAFT with 0 stock, 0 codes and 0 batches, and leaves the source
 *        row-for-row unchanged.
 *   EDIT A quick edit of one package keeps every other package's id, stock and
 *        updatedAt byte-identical, and deletes nothing.
 *   RACE Two quick edits holding the same `expectedUpdatedAt` produce exactly
 *        one 200 and one 409 — no lost update.
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`). Run against a
 * THROWAWAY schema:
 *
 *   mysql -h 127.0.0.1 -u root -e "CREATE DATABASE nk_pix_i02"
 *   DATABASE_URL=mysql://root:@127.0.0.1:3306/nk_pix_i02 \
 *   DATABASE_DIRECT_URL=… npx prisma db push --skip-generate
 *   DATABASE_URL=… DATABASE_DIRECT_URL=… npx vitest run \
 *     --config vitest.db.config.ts tests/db/product-quick-writes.test.ts
 *
 * The spec refuses a non-loopback host, and creates nothing it does not delete.
 */
import crypto from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { issueAdminJwt } from '@/lib/jwt';
import { ROLE_PERMISSIONS, ROUTE_PERMISSIONS } from '@/types/auth';
import { PATCH as patchProduct } from '@/app/api/v1/admin/products/[id]/route';
import { POST as duplicateProduct } from '@/app/api/v1/admin/products/[id]/duplicate/route';

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const suffix = `PIXI02-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let categoryId = '';
let sourceProductId = '';
let v1 = '';
let v2 = '';
let copyId = '';
let adminId = '';
let limitedAdminId = '';
let token = '';
let writeOnlyToken = '';

const ctxFor = (id: string) => ({ params: Promise.resolve({ id }) });

function request(method: string, body?: unknown, bearer?: string): NextRequest {
  return new NextRequest('http://localhost/api/v1/admin/products/x', {
    method,
    headers: {
      authorization: `Bearer ${bearer ?? token}`,
      'content-type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function variantSnapshot(productId: string) {
  return prisma.productVariant.findMany({
    where: { productId },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, label: true, price: true, stock: true, isActive: true, updatedAt: true },
  });
}

describe.skipIf(!loopback)('PIX-I02 quick product writes on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();

    const admin = await prisma.adminUser.create({
      data: {
        email: `pix-i02-${suffix}@example.test`.toLowerCase(),
        fullName: 'PIX I02 fixture',
        role: 'super_admin',
        status: 'active',
        passwordHash: 'scrypt$1$1$1$fixture$fixture',
      },
      select: { id: true, email: true },
    });
    adminId = admin.id;
    token = await issueAdminJwt(admin.id, admin.email, 'super_admin', [
      ...ROLE_PERMISSIONS['super_admin'],
    ]);
    // AUTH-05: effective permissions now come from the live role, so a token
    // cannot be narrower than the account. The permission-scope case therefore
    // needs a REAL lesser account: finance_viewer holds products:read only.
    const limited = await prisma.adminUser.create({
      data: {
        email: `pix-i02-limited-${suffix}@example.test`.toLowerCase(),
        fullName: 'PIX I02 limited fixture',
        role: 'finance_viewer',
        status: 'active',
        passwordHash: 'scrypt$1$1$1$fixture$fixture',
      },
      select: { id: true, email: true },
    });
    limitedAdminId = limited.id;
    writeOnlyToken = await issueAdminJwt(limited.id, limited.email, 'finance_viewer', [
      'products:read',
      'products:write',
    ]);

    const category = await prisma.category.create({
      data: { name: `PIX I02 ${suffix}`, slug: `pix-i02-${suffix}`.toLowerCase() },
      select: { id: true },
    });
    categoryId = category.id;

    const source = await prisma.product.create({
      data: {
        name: `PIX I02 source ${suffix}`,
        slug: `pix-i02-${suffix}`.toLowerCase(),
        sku: `PIXI02-${suffix}`,
        categoryId,
        isActive: true,
        isFeatured: true,
        variants: {
          create: [
            { label: '1 เดือน', price: 100, costThb: 50, stock: 10, sortOrder: 0 },
            { label: '3 เดือน', price: 250, stock: 4, sortOrder: 1 },
          ],
        },
      },
      include: { variants: { orderBy: { sortOrder: 'asc' } } },
    });
    sourceProductId = source.id;
    v1 = source.variants[0]!.id;
    v2 = source.variants[1]!.id;

    const batch = await prisma.codeUploadBatch.create({
      data: {
        variantId: v1,
        uploadedById: adminId,
        originalFilename: 'pix-i02.txt',
        totalRows: 10,
        importedCount: 10,
        status: 'completed',
        completedAt: new Date(),
      },
      select: { id: true },
    });
    await prisma.giftCode.createMany({
      data: Array.from({ length: 10 }, () => ({
        variantId: v1,
        uploadBatchId: batch.id,
        codeEncrypted: Buffer.from(`cipher-${suffix}-${crypto.randomUUID()}`),
        codeHash: crypto.randomBytes(32),
        nonce: crypto.randomBytes(12),
        keyVersion: 1,
        status: 'available',
      })),
    });
  });

  afterAll(async () => {
    const productIds = [sourceProductId, copyId].filter((x) => x !== '');
    const variants = await prisma.productVariant.findMany({
      where: { productId: { in: productIds } },
      select: { id: true },
    });
    const variantIds = variants.map((v) => v.id);
    if (variantIds.length > 0) {
      await prisma.giftCode.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.stockMove.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.codeUploadBatch.deleteMany({ where: { variantId: { in: variantIds } } });
    }
    if (productIds.length > 0) {
      await prisma.inventorySnapshot.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.cartItem.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    }
    await prisma.auditLog.deleteMany({ where: { recordId: { in: productIds } } });
    if (categoryId) await prisma.category.deleteMany({ where: { id: categoryId } });
    if (adminId) await prisma.adminUser.deleteMany({ where: { id: adminId } });
    if (limitedAdminId) await prisma.adminUser.deleteMany({ where: { id: limitedAdminId } });
    await prisma.$disconnect();
  });

  it('DUP — a copy is a draft with zero stock, zero codes and zero batches', async () => {
    const sourceBefore = await variantSnapshot(sourceProductId);
    const codesBefore = await prisma.giftCode.count({ where: { variantId: v1 } });

    const res = await duplicateProduct(request('POST'), ctxFor(sourceProductId));
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      id: string;
      slug: string;
      isActive: boolean;
      variants: { id: string; label: string; stock: number }[];
    };
    copyId = body.id;

    console.info(
      `[PIX-I02] duplicate: ${JSON.stringify({
        slug: body.slug,
        isActive: body.isActive,
        variants: body.variants?.length,
      })}`,
    );

    expect(body.slug).toBe(`${`pix-i02-${suffix}`.toLowerCase()}-copy`);
    const copy = await prisma.product.findUniqueOrThrow({
      where: { id: copyId },
      include: { variants: { orderBy: { sortOrder: 'asc' } } },
    });
    expect(copy.isActive).toBe(false);
    expect(copy.sku).toBeNull();
    expect(copy.imageUrl).toBeNull();
    expect(copy.variants.map((v) => v.stock)).toEqual([0, 0]);
    expect(copy.variants.map((v) => v.label)).toEqual(['1 เดือน', '3 เดือน']);
    expect(copy.variants.map((v) => v.isActive)).toEqual([true, true]);

    const copyVariantIds = copy.variants.map((v) => v.id);
    expect(copyVariantIds.some((id) => id === v1 || id === v2)).toBe(false);
    expect(
      await prisma.giftCode.count({ where: { variantId: { in: copyVariantIds } } }),
    ).toBe(0);
    expect(
      await prisma.codeUploadBatch.count({ where: { variantId: { in: copyVariantIds } } }),
    ).toBe(0);
    expect(await prisma.stockMove.count({ where: { variantId: { in: copyVariantIds } } })).toBe(0);

    // Source unchanged, row for row.
    const sourceAfter = await variantSnapshot(sourceProductId);
    expect(sourceAfter).toEqual(sourceBefore);
    expect(await prisma.giftCode.count({ where: { variantId: v1 } })).toBe(codesBefore);
    expect(
      await prisma.product.findUniqueOrThrow({
        where: { id: sourceProductId },
        select: { isActive: true, sku: true },
      }),
    ).toEqual({ isActive: true, sku: `PIXI02-${suffix}` });

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'product.duplicate', recordId: copyId },
    });
    expect(audit).not.toBeNull();
  });

  it('EDIT — changing one package leaves every other package untouched', async () => {
    const before = await variantSnapshot(sourceProductId);
    const target = before.find((v) => v.id === v1)!;
    const other = before.find((v) => v.id === v2)!;

    const res = await patchProduct(
      request('PATCH', {
        variants: [
          {
            id: v1,
            price: 111,
            expectedUpdatedAt: target.updatedAt.toISOString(),
          },
        ],
      }),
      ctxFor(sourceProductId),
    );
    expect(res.status).toBe(200);

    const after = await variantSnapshot(sourceProductId);
    expect(after).toHaveLength(2);
    const changed = after.find((v) => v.id === v1)!;
    const untouched = after.find((v) => v.id === v2)!;
    expect(Number(changed.price)).toBe(111);
    expect(changed.stock).toBe(target.stock);
    expect(untouched).toEqual(other);
    expect(untouched.id).toBe(v2);

    expect(await prisma.giftCode.count({ where: { variantId: v1 } })).toBe(10);
    expect(await prisma.codeUploadBatch.count({ where: { variantId: v1 } })).toBe(1);
  });

  it('RACE — two edits holding the same snapshot: one 200, one 409, one write', async () => {
    const before = await variantSnapshot(sourceProductId);
    const expected = before.find((v) => v.id === v1)!.updatedAt.toISOString();

    const send = (price: number) =>
      patchProduct(
        request('PATCH', {
          variants: [{ id: v1, price, expectedUpdatedAt: expected }],
        }),
        ctxFor(sourceProductId),
      );

    const [a, b] = await Promise.all([send(200), send(300)]);
    const statuses = [a.status, b.status].sort();
    console.info(`[PIX-I02] concurrent quick edits: ${JSON.stringify(statuses)}`);
    expect(statuses).toEqual([200, 409]);

    const failed = a.status === 409 ? a : b;
    expect(((await failed.json()) as { error: string }).error).toBe('STALE_VARIANT');

    const stored = await prisma.productVariant.findUniqueOrThrow({ where: { id: v1 } });
    expect([200, 300]).toContain(Number(stored.price));
  });

  it('DELETE is refused to an account without the delete permission (D1)', async () => {
    // The split itself is declared once, here:
    expect(ROUTE_PERMISSIONS['DELETE /api/v1/admin/products/:id']).toEqual(['products:delete']);

    const { DELETE } = await import('@/app/api/v1/admin/products/[id]/route');
    const res = await DELETE(request('DELETE', undefined, writeOnlyToken), ctxFor(copyId));
    expect(res.status).toBe(403);
    // Nothing was purged: the draft is still there.
    expect(await prisma.product.count({ where: { id: copyId } })).toBe(1);
  });
});
