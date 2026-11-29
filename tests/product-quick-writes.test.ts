/**
 * PIX-I02 — quick product writes, serialized-contract level (2026-11-29).
 *
 * Three guarantees the quick surfaces depend on, pinned against mocked Prisma:
 *
 *   1. PATCH never deletes a package. PUT's reconcile removes every row the
 *      payload omits; the quick form sends only the rows it edited, so a
 *      PATCH that reached `productVariant.delete*` would destroy packages.
 *      Asserted by spying on the model, not just by the response.
 *   2. PATCH's `expectedUpdatedAt` is a compare-and-swap: a stale token gets
 *      409 STALE_VARIANT and no write. That is what turns two concurrent
 *      quick edits into one 200 + one 409 instead of a lost update.
 *   3. Duplicate copies catalogue structure with ZERO inventory: stock 0, no
 *      GiftCode / CodeUploadBatch / StockMove / InventorySnapshot access, a
 *      draft (`isActive: false`), `sku: null`, and one audit row.
 *
 * Plus the two error paths the old POST let escape as a Prisma 500: a
 * duplicate SKU is 409 SKU_TAKEN (pre-check and P2002 race), and a slug
 * collision retries instead of failing.
 *
 * Mocked DB, real JWTs, real route modules.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'quick-writes-test-secret-0123456789abcdef0123456789';

const P2002 = (target: string) =>
  Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target } });

const { prismaMock, auditMock } = vi.hoisted(() => {
  const model = () => ({
    findUnique: vi.fn(),
    findMany: vi.fn(async () => [] as unknown[]),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(async () => ({ count: 1 })),
    deleteMany: vi.fn(async () => ({ count: 0 })),
    delete: vi.fn(),
    createMany: vi.fn(async () => ({ count: 0 })),
    count: vi.fn(async () => 0),
  });

  const prismaMock = {
    adminUser: {
      findUnique: vi.fn(async () => ({
        role: 'super_admin',
        status: 'active',
        sessionsInvalidBefore: null,
        mustChangePassword: false,
      })),
    },
    product: model(),
    productVariant: model(),
    giftCode: model(),
    codeUploadBatch: model(),
    stockMove: model(),
    inventorySnapshot: model(),
    cartItem: model(),
    orderItem: model(),
    category: model(),
    tag: model(),
    $transaction: vi.fn(),
  };
  // Every transaction body runs against the same mock client.
  prismaMock.$transaction.mockImplementation(
    async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
  );

  const auditMock = { writeAuditLog: vi.fn(async (_entry: Record<string, unknown>) => ({})) };
  return { prismaMock, auditMock };
});

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auditLog', () => auditMock);

import { issueAdminJwt } from '@/lib/jwt';
import { PATCH as patchProduct, DELETE as deleteProduct } from '@/app/api/v1/admin/products/[id]/route';
import { POST as createProduct } from '@/app/api/v1/admin/products/route';
import { POST as duplicateProduct } from '@/app/api/v1/admin/products/[id]/duplicate/route';

const CTX = { params: Promise.resolve({ id: 'p-1' }) };
let token = '';
let writeOnlyToken = '';

function req(method: string, body?: unknown, bearer?: string): NextRequest {
  return new NextRequest('http://localhost/api/v1/admin/products/p-1', {
    method,
    headers: {
      authorization: `Bearer ${bearer ?? token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const variantRow = (id: string, stock: number, price = 100) => ({
  id,
  productId: 'p-1',
  label: id,
  price,
  memberPrice: null,
  dealerPrice: null,
  costThb: null,
  stock,
  isActive: true,
  sortOrder: 0,
  updatedAt: new Date('2026-11-01T00:00:00.000Z'),
});

beforeEach(async () => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(
    async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
  );
  prismaMock.productVariant.updateMany.mockResolvedValue({ count: 1 });
  if (!token) {
    token = await issueAdminJwt('admin-super_admin', 'root@nong-kati.test', 'super_admin', [
      'products:read',
      'products:write',
      'products:delete',
    ]);
    writeOnlyToken = await issueAdminJwt(
      'admin-catalogue_manager',
      'cat@nong-kati.test',
      'catalogue_manager',
      ['products:read', 'products:write'],
    );
  }
});

describe('PATCH /admin/products/[id] — partial, non-destructive quick edit', () => {
  beforeEach(() => {
    prismaMock.product.findUnique.mockImplementation(async (args: { include?: unknown }) =>
      args?.include
        ? {
            id: 'p-1',
            name: 'Netflix',
            slug: 'netflix',
            isActive: true,
            variants: [variantRow('v-1', 3, 129), variantRow('v-2', 5, 259)],
          }
        : { id: 'p-1', name: 'Netflix' },
    );
    prismaMock.productVariant.findMany.mockResolvedValue([
      { id: 'v-1', stock: 3 },
      { id: 'v-2', stock: 5 },
    ]);
    prismaMock.product.update.mockResolvedValue({ id: 'p-1' });
  });

  it('writes ONLY the addressed package and never issues a variant delete', async () => {
    const res = await patchProduct(
      req('PATCH', {
        variants: [{ id: 'v-1', price: 99, expectedUpdatedAt: '2026-11-01T00:00:00.000Z' }],
      }),
      CTX,
    );
    expect(res.status).toBe(200);

    expect(prismaMock.productVariant.updateMany).toHaveBeenCalledTimes(1);
    const calls = prismaMock.productVariant.updateMany.mock.calls as unknown as Array<
      [{ where: Record<string, unknown>; data: Record<string, unknown> }]
    >;
    const call = calls[0]![0];
    expect(call.where).toMatchObject({
      id: 'v-1',
      productId: 'p-1',
      updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    });
    expect(call.data).toEqual({ price: 99 });
    // The other package is absent from the payload — and therefore untouched.
    expect(JSON.stringify(prismaMock.productVariant.updateMany.mock.calls)).not.toContain('v-2');

    // The destructive PUT semantics must not have leaked into PATCH.
    expect(prismaMock.productVariant.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.productVariant.delete).not.toHaveBeenCalled();
    expect(prismaMock.giftCode.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.stockMove.deleteMany).not.toHaveBeenCalled();
  });

  it('a stale expectedUpdatedAt is 409 STALE_VARIANT with no product write', async () => {
    prismaMock.productVariant.updateMany.mockResolvedValue({ count: 0 });

    const res = await patchProduct(
      req('PATCH', {
        variants: [{ id: 'v-1', price: 89, expectedUpdatedAt: '2026-11-01T00:00:00.000Z' }],
      }),
      CTX,
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'STALE_VARIANT', variantId: 'v-1' });
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.stockMove.create).not.toHaveBeenCalled();
  });

  it('a variant id from another product is rejected before any write', async () => {
    const res = await patchProduct(req('PATCH', { variants: [{ id: 'v-foreign', price: 1 }] }), CTX);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'VARIANT_NOT_FOUND' });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('records a StockMove for an absolute stock change', async () => {
    const res = await patchProduct(req('PATCH', { variants: [{ id: 'v-2', stock: 8 }] }), CTX);
    expect(res.status).toBe(200);
    expect(prismaMock.stockMove.create).toHaveBeenCalledTimes(1);
    const move = prismaMock.stockMove.create.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(move.data).toMatchObject({ variantId: 'v-2', delta: 3, stockAfter: 8 });
  });

  it('never requires the full package list: an empty variants array is a no-op', async () => {
    const res = await patchProduct(req('PATCH', { name: 'Netflix ใหม่', variants: [] }), CTX);
    expect(res.status).toBe(200);
    expect(prismaMock.productVariant.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.productVariant.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p-1' },
      data: { name: 'Netflix ใหม่' },
    });
  });
});

describe('POST /admin/products/[id]/duplicate — structure only, zero inventory', () => {
  beforeEach(() => {
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p-1',
      name: 'Netflix',
      slug: 'netflix',
      sku: 'NF',
      description: 'd',
      shortDescription: 's',
      imageUrl: '/api/v1/images/abc-png',
      categoryId: 'cat-1',
      isActive: true,
      isFeatured: true,
      variants: [
        { ...variantRow('v-1', 10, 100), costThb: 50, label: '1 เดือน' },
        { ...variantRow('v-2', 4, 200), costThb: null, label: '3 เดือน', isActive: false },
      ],
      tags: [{ tagId: 't-1' }],
    });
    prismaMock.product.create.mockImplementation(async (args: { data: Record<string, unknown> }) => ({
      id: 'p-copy',
      name: args.data['name'],
      slug: args.data['slug'],
      isActive: args.data['isActive'],
      variants: [
        { id: 'vc-1', label: '1 เดือน', stock: 0 },
        { id: 'vc-2', label: '3 เดือน', stock: 0 },
      ],
    }));
  });

  it('copies the catalogue as a draft with stock 0 and no inventory rows', async () => {
    const res = await duplicateProduct(req('POST'), CTX);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; slug: string; isActive: boolean };
    expect(body).toMatchObject({ id: 'p-copy', slug: 'netflix-copy', isActive: false });

    const data = prismaMock.product.create.mock.calls[0]![0].data as {
      sku: unknown;
      isActive: unknown;
      variants: { create: { stock: number; label: string; isActive: boolean }[] };
      tags: { create: { tagId: string }[] };
    };
    expect(data.sku).toBeNull();
    expect(data.isActive).toBe(false);
    expect(data.variants.create.map((v) => v.stock)).toEqual([0, 0]);
    // Per-variant availability state is preserved; only stock is zeroed.
    expect(data.variants.create.map((v) => v.isActive)).toEqual([true, false]);
    expect(data.tags.create).toEqual([{ tagId: 't-1' }]);

    // No code, batch, move or snapshot is read or written by a copy.
    for (const model of ['giftCode', 'codeUploadBatch', 'stockMove', 'inventorySnapshot'] as const) {
      expect(prismaMock[model].createMany).not.toHaveBeenCalled();
      expect(prismaMock[model].create).not.toHaveBeenCalled();
    }
    expect(auditMock.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'product.duplicate',
        recordId: 'p-copy',
        metadata: expect.objectContaining({ sourceProductId: 'p-1' }),
      }),
    );
  });

  it('retries the slug suffix on a unique collision', async () => {
    prismaMock.product.create
      .mockRejectedValueOnce(P2002('slug'))
      .mockImplementationOnce(async (args: { data: Record<string, unknown> }) => ({
        id: 'p-copy',
        name: args.data['name'],
        slug: args.data['slug'],
        isActive: false,
        variants: [],
      }));
    const res = await duplicateProduct(req('POST'), CTX);
    expect(res.status).toBe(201);
    expect(((await res.json()) as { slug: string }).slug).toBe('netflix-copy-2');
  });

  it('gives up with 409 SLUG_CONFLICT after the retry budget', async () => {
    prismaMock.product.create.mockRejectedValue(P2002('slug'));
    const res = await duplicateProduct(req('POST'), CTX);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'SLUG_CONFLICT' });
  });

  it('404s a missing source', async () => {
    prismaMock.product.findUnique.mockResolvedValue(null);
    const res = await duplicateProduct(req('POST'), CTX);
    expect(res.status).toBe(404);
  });
});

describe('POST /admin/products — SKU duplicates are a 409, never a 500', () => {
  const body = {
    name: 'Quick add',
    categoryId: 'cat-1',
    sku: 'nf_30',
    isActive: false,
    variants: [
      { label: '1 เดือน', price: 100, stock: 0 },
      { label: '3 เดือน', price: 250, stock: 0 },
      { label: '12 เดือน', price: 900, stock: 0 },
    ],
  };

  beforeEach(() => {
    prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
    prismaMock.product.findUnique.mockResolvedValue(null);
    prismaMock.product.create.mockImplementation(async (args: { data: Record<string, unknown> }) => ({
      id: 'p-new',
      slug: args.data['slug'],
      variants: [
        { id: 'nv-1', label: '1 เดือน' },
        { id: 'nv-2', label: '3 เดือน' },
        { id: 'nv-3', label: '12 เดือน' },
      ],
    }));
  });

  it('creates a draft and returns every package id', async () => {
    const res = await createProduct(req('POST', body));
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      isActive: boolean;
      variants: { id: string }[];
    };
    expect(json.isActive).toBe(false);
    expect(json.variants.map((v) => v.id)).toEqual(['nv-1', 'nv-2', 'nv-3']);

    const data = prismaMock.product.create.mock.calls[0]![0].data as Record<string, unknown>;
    expect(data['isActive']).toBe(false);
    // SKU is normalized once, the same way PUT does.
    expect(data['sku']).toBe('NF_30');
    expect(auditMock.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.create', recordId: 'p-new' }),
    );
  });

  it('pre-checks a taken SKU and answers 409 SKU_TAKEN', async () => {
    prismaMock.product.findUnique.mockResolvedValue({ id: 'other' });
    const res = await createProduct(req('POST', body));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'SKU_TAKEN' });
    expect(prismaMock.product.create).not.toHaveBeenCalled();
  });

  it('catches the P2002 race as 409 SKU_TAKEN', async () => {
    prismaMock.product.create.mockRejectedValue(P2002('sku'));
    const res = await createProduct(req('POST', body));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'SKU_TAKEN' });
  });

  it('rejects more packages than the documented cap', async () => {
    const res = await createProduct(
      req('POST', {
        ...body,
        variants: Array.from({ length: 51 }, (_, i) => ({ label: `p${i}`, price: 1 })),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'TOO_MANY_VARIANTS' });
  });
});

describe('DELETE /admin/products/[id] — products:delete, not products:write (D1)', () => {
  it('refuses a write-only catalogue editor with 403 before the purge', async () => {
    const res = await deleteProduct(req('DELETE', undefined, writeOnlyToken), CTX);
    expect(res.status).toBe(403);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
