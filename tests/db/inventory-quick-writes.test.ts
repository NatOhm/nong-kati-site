/**
 * PIX-I03 — quick inventory writes on the real engine (2026-11-29).
 *
 * `npm test` mocks Prisma, so it can prove the shape of the SQL calls but not
 * what MariaDB does when two writes hit the same variant at once. This spec
 * drives the actual route handlers against a throwaway schema and asserts:
 *
 *   RACE   Two concurrent single-record adds are BOTH accounted: stock moves by
 *          exactly two, and the two StockMove rows carry distinct, truthful
 *          `stockAfter` values (N+1 and N+2) — the defect was a pre-read value
 *          recorded as if it were the post-write one.
 *   DUP    The same record submitted twice, concurrently, lands exactly once:
 *          one code row, one unit of stock, one batch.
 *   CLAMP  `adjustStockAtomic` floors at 0 on the real engine (never negative)
 *          and a later restock is applied to the floored value, not overwritten.
 *
 * Excluded from `npm test` (see `vitest.db.config.ts`). Run against a
 * THROWAWAY schema:
 *
 *   mysql -h 127.0.0.1 -u root -e "CREATE DATABASE nk_pix_i03"
 *   DATABASE_URL=mysql://root:@127.0.0.1:3306/nk_pix_i03 \
 *   DATABASE_DIRECT_URL=… npx prisma db push --skip-generate
 *   DATABASE_URL=… DATABASE_DIRECT_URL=… npx vitest run \
 *     --config vitest.db.config.ts tests/db/inventory-quick-writes.test.ts
 *
 * The spec refuses a non-loopback host and deletes everything it creates.
 */
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { issueAdminJwt } from '@/lib/jwt';
import { hashCode } from '@/lib/crypto/giftCode';
import { ROLE_PERMISSIONS } from '@/types/auth';
import { POST as addRecord } from '@/app/api/v1/admin/stock/record/route';
import { adjustStockAtomic } from '@/lib/inventoryWrite';

// The crypto module reads the key at call time; the DB config only pins JWT.
process.env['NK_GIFT_CODE_ENCRYPTION_KEY'] = 'd'.repeat(64);

const url = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(url);

const prisma = new PrismaClient();
const suffix = `PIXI03-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let adminId = '';
let categoryId = '';
let productId = '';
let variantId = '';
let token = '';

function request(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/v1/admin/stock/record', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

function addRecordBody(raw: string): Record<string, unknown> {
  return {
    productId,
    variantId,
    mode: 'raw',
    raw,
    apply: true,
  };
}

async function stockNow(): Promise<number> {
  const row = await prisma.productVariant.findUnique({
    where: { id: variantId },
    select: { stock: true },
  });
  return row?.stock ?? -1;
}

async function setStock(stock: number): Promise<void> {
  await prisma.productVariant.update({ where: { id: variantId }, data: { stock } });
}

describe.skipIf(!loopback)('PIX-I03 quick inventory writes on the real engine', () => {
  beforeAll(async () => {
    await prisma.$connect();

    const admin = await prisma.adminUser.create({
      data: {
        email: `pix-i03-${suffix}@example.test`.toLowerCase(),
        fullName: 'PIX I03 fixture',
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

    const category = await prisma.category.create({
      data: { name: `PIX I03 ${suffix}`, slug: `pix-i03-${suffix}`.toLowerCase() },
      select: { id: true },
    });
    categoryId = category.id;

    const product = await prisma.product.create({
      data: {
        name: `PIX I03 ${suffix}`,
        slug: `pix-i03-${suffix}`.toLowerCase(),
        categoryId,
        variants: {
          create: [{ label: '30 วัน', price: 100, stock: 0, sortOrder: 0, isActive: true }],
        },
      },
      include: { variants: true },
    });
    productId = product.id;
    variantId = product.variants[0]!.id;
  });

  afterAll(async () => {
    // Children first, then the product (its variants cascade), then the rest.
    await prisma.giftCode.deleteMany({ where: { variantId } });
    await prisma.codeUploadBatch.deleteMany({ where: { variantId } });
    await prisma.stockMove.deleteMany({ where: { variantId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
    await prisma.adminUser.deleteMany({ where: { id: adminId } });
    await prisma.$disconnect();
  });

  it('two concurrent record adds are both accounted with truthful stockAfter', async () => {
    await setStock(10);
    const before = 10;

    const [a, b] = await Promise.all([
      addRecord(request(addRecordBody(`race-a-${suffix}:pass-a`))),
      addRecord(request(addRecordBody(`race-b-${suffix}:pass-b`))),
    ]);
    const bodies = [await a.clone().text(), await b.clone().text()];
    expect([a.status, b.status], bodies.join(' | ')).toEqual([200, 200]);

    expect(await stockNow()).toBe(before + 2);

    const moves = await prisma.stockMove.findMany({
      where: { variantId, note: 'single record' },
      orderBy: { createdAt: 'asc' },
      select: { delta: true, stockAfter: true },
    });
    expect(moves.map((m) => m.delta)).toEqual([1, 1]);
    // Two DISTINCT, truthful values: the pre-read bug would have written
    // 11 and 11 (or 10 and 10) instead of 11 and 12.
    expect(moves.map((m) => m.stockAfter).sort((x, y) => x - y)).toEqual([11, 12]);
    expect(Math.max(...moves.map((m) => m.stockAfter))).toBe(await stockNow());

    const codes = await prisma.giftCode.count({
      where: { variantId, status: 'available' },
    });
    expect(codes).toBe(2);
  });

  it('the same record submitted twice concurrently lands exactly once', async () => {
    const stockBefore = await stockNow();
    const codesBefore = await prisma.giftCode.count({ where: { variantId } });
    const raw = `dup-${suffix}:pass`;

    const [a, b] = await Promise.all([
      addRecord(request(addRecordBody(raw))),
      addRecord(request(addRecordBody(raw))),
    ]);
    const bodies = (await Promise.all([a.clone().json(), b.clone().json()])) as {
      added: number;
      duplicate?: boolean;
      error?: string;
    }[];
    expect(bodies.reduce((s, r) => s + r.added, 0)).toBe(1);
    expect(bodies.some((r) => r.duplicate)).toBe(true);

    expect(await stockNow()).toBe(stockBefore + 1);
    expect(await prisma.giftCode.count({ where: { variantId } })).toBe(codesBefore + 1);
  });

  it('five rapid repeats of one record land exactly once (PIX-I04 add-another)', async () => {
    const stockBefore = await stockNow();
    const raw = `burst-${suffix}:pass`;

    // Save & Add Another invites fast repeats; a double-tap is just the 2-way
    // case. Five at once proves the unique `codeHash` still decides a winner
    // when every request passed the pre-check before any insert committed.
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => addRecord(request(addRecordBody(raw)))),
    );
    const bodies = (await Promise.all(responses.map((r) => r.clone().json()))) as {
      added: number;
      duplicate?: boolean;
    }[];
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(bodies.reduce((sum, r) => sum + (r.added ?? 0), 0)).toBe(1);
    expect(bodies.filter((r) => r.duplicate === true)).toHaveLength(4);

    expect(await stockNow()).toBe(stockBefore + 1);
    expect(
      await prisma.giftCode.count({ where: { variantId, codeHash: hashCode(raw) } }),
    ).toBe(1);
  });

  it('adjustStockAtomic floors at 0 and a later restock is not erased', async () => {
    await setStock(3);

    const floored = await prisma.$transaction((tx) => adjustStockAtomic(tx, variantId, -5));
    expect(floored).toEqual({ stock: 0 });
    expect(await stockNow()).toBe(0);

    const restocked = await prisma.$transaction((tx) => adjustStockAtomic(tx, variantId, 10));
    expect(restocked).toEqual({ stock: 10 });
    expect(await stockNow()).toBe(10);

    // The floor never writes a negative, even when the delta is much larger.
    await prisma.$transaction((tx) => adjustStockAtomic(tx, variantId, -100));
    expect(await stockNow()).toBe(0);
  });
});
