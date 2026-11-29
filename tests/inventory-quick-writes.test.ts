/**
 * PIX-I03 — quick inventory writes.
 *
 * What actually changed, and what this suite pins:
 *
 *  CLAMP  `POST /admin/inventory` no longer decrements and then writes a blind
 *         `0`. It decrements only while enough stock exists and otherwise floors
 *         the row CONDITIONALLY (`stock < amount`), so a restock that lands
 *         between the two statements is not erased. The mirrored case (restock
 *         wins the race, a second decrement pass succeeds) is exercised too.
 *
 *  AFTER  `stockAfter` comes from the write that produced it, never from the
 *         pre-read value: the bulk paste and the single-record route both record
 *         the stock the DB returned after the increment.
 *
 *  MASK   The preview response carries counts and MASKED samples only. A
 *         response body is a place credentials get logged, and the operator
 *         already has the plaintext in their own textarea.
 *
 *  CAPS   1 MiB of raw UTF-8, 5 000 records, 4 000 chars / 100 lines per record
 *         — refused BEFORE the dedupe queries and the transaction.
 *
 *  ONE    `POST /stock/record` adds exactly one record: explicit product and
 *         package, raw or composed, destination validation, package-prefix
 *         conflict, duplicate no-op, stale-stock 409, and never an echo.
 *
 *  PERM   The paste route now shares `inventory:upload` with manual restock; a
 *         token holding only `products:write` is refused, which is the point of
 *         the alignment (no role loses access — both permissions ship together).
 *
 *  FORMAT `PATCH /inventory/codes/:id` no longer trims the stored account, and
 *         `expectedUpdatedAt` is a compare-and-swap.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'inventory-quick-writes-secret-0123456789abcdef0123';
process.env['NK_GIFT_CODE_ENCRYPTION_KEY'] = 'c'.repeat(64);

const { prismaMock, auditMock } = vi.hoisted(() => {
  const prismaMock: Record<string, unknown> = {
    adminUser: {
      findUnique: vi.fn(async () => ({
        role: 'super_admin',
        status: 'active',
        sessionsInvalidBefore: null,
        mustChangePassword: false,
      })),
    },
    product: {
      findUnique: vi.fn(),
      findMany: vi.fn(async () => []),
    },
    productVariant: {
      findUnique: vi.fn(),
      findMany: vi.fn(async () => []),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    giftCode: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async () => null),
      createMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(async () => 0),
    },
    codeUploadBatch: {
      create: vi.fn(async () => ({ id: 'batch_pix_i03' })),
      delete: vi.fn(async () => ({})),
    },
    stockMove: {
      create: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
    },
    orderItem: { groupBy: vi.fn(async () => []) },
    $transaction: vi.fn(),
  };
  prismaMock['$transaction'] = vi.fn(
    async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
  );
  const auditMock = {
    writeAuditLog: vi.fn(async (_entry: Record<string, unknown>) => ({})),
  };
  return { prismaMock, auditMock };
});

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auditLog', () => auditMock);

const db = prismaMock as any;

let token = '';
let productsWriteOnly = '';

const paths = {
  inventory: '../src/app/api/v1/admin/inventory/route',
  bulk: '../src/app/api/v1/admin/stock/bulk/route',
  record: '../src/app/api/v1/admin/stock/record/route',
  code: '../src/app/api/v1/admin/inventory/codes/[id]/route',
};

async function call(
  path: string,
  method: 'GET' | 'POST' | 'PATCH',
  body: unknown,
  bearer = token,
  ctx?: { params: Promise<Record<string, string>> },
): Promise<Response> {
  const mod = (await import(/* @vite-ignore */ path)) as Record<string, unknown>;
  const fn = mod[method] as (r: NextRequest, c?: unknown) => Promise<Response>;
  const request = new NextRequest('http://localhost/api/v1/admin/x', {
    method,
    headers: {
      cookie: `nk_admin_at=${bearer}`,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return ctx ? fn(request, ctx) : fn(request);
}

function product(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'prod_1',
    name: 'Netflix',
    variants: [{ id: 'var_30', label: '30 วัน', stock: 5 }],
    ...overrides,
  };
}

beforeEach(async () => {
  vi.clearAllMocks();
  db.giftCode.findMany.mockResolvedValue([]);
  db.giftCode.findUnique.mockResolvedValue(null);
  db.giftCode.createMany.mockImplementation(async (args: { data: unknown[] }) => ({
    count: args.data.length,
  }));
  db.productVariant.findUnique.mockResolvedValue({ stock: 5 });
  db.productVariant.update.mockResolvedValue({ stock: 6 });
  if (!token) {
    const { issueAdminJwt } = await import('@/lib/jwt');
    token = await issueAdminJwt('adm_root', 'oil@test.local', 'super_admin', [
      'inventory:upload',
      'inventory:read',
      'inventory:reveal',
    ]);
    productsWriteOnly = await issueAdminJwt('adm_cat', 'cat@test.local', 'catalogue_manager', [
      'products:read',
      'products:write',
    ]);
  }
});

// ── A. Inventory safety corrections ────────────────────────────────────────

describe('POST /admin/inventory — the negative clamp cannot erase a restock', () => {
  it('applies a positive delta atomically and records the stock the write returned', async () => {
    db.productVariant.update.mockResolvedValue({ stock: 12 });
    db.productVariant.findUnique.mockResolvedValue({ label: '30 วัน' });

    const res = await call(paths.inventory, 'POST', { variantId: 'var_30', delta: 7 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stock: 12, label: '30 วัน' });

    const update = db.productVariant.update.mock.calls[0]![0] as {
      data: Record<string, unknown>;
      select: Record<string, unknown>;
    };
    expect(update.data['stock']).toEqual({ increment: 7 });
    expect(update.select['stock']).toBe(true);

    const move = db.stockMove.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(move.data).toMatchObject({ delta: 7, stockAfter: 12 });
  });

  it('floors a short decrement with a CONDITIONAL update, never a blind 0', async () => {
    db.productVariant.updateMany
      .mockResolvedValueOnce({ count: 0 }) // not enough stock
      .mockResolvedValueOnce({ count: 1 }); // floor applied while still short
    db.productVariant.findUnique.mockResolvedValue({ stock: 0, label: '30 วัน' });

    const res = await call(paths.inventory, 'POST', { variantId: 'var_30', delta: -9 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stock: 0 });

    const floor = db.productVariant.updateMany.mock.calls[1]![0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };
    expect(floor.where).toMatchObject({ id: 'var_30', stock: { lt: 9 } });
    expect(floor.data).toEqual({ stock: 0 });

    // The old blind write was an unconditional `update`; it must not happen.
    expect(db.productVariant.update).not.toHaveBeenCalled();
    const move = db.stockMove.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(move.data).toMatchObject({ delta: -9, stockAfter: 0 });
  });

  it('a restock that lands between the two statements survives (retry, not erase)', async () => {
    db.productVariant.updateMany
      .mockResolvedValueOnce({ count: 0 }) // short at first
      .mockResolvedValueOnce({ count: 0 }) // restock landed; floor predicate no longer matches
      .mockResolvedValueOnce({ count: 1 }); // second pass decrements normally
    db.productVariant.findUnique.mockResolvedValue({ stock: 9, label: '30 วัน' });

    const res = await call(paths.inventory, 'POST', { variantId: 'var_30', delta: -5 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stock: 9 });
    expect(db.productVariant.updateMany).toHaveBeenCalledTimes(3);
  });

  it('404 for a variant that no longer exists (Prisma P2025)', async () => {
    db.productVariant.update.mockRejectedValue(Object.assign(new Error('gone'), { code: 'P2025' }));
    const res = await call(paths.inventory, 'POST', { variantId: 'var_30', delta: 3 });
    expect(res.status).toBe(404);
  });
});

describe('POST /stock/bulk — server caps and masked preview', () => {
  it('rejects raw input over 1 MiB before any database read', async () => {
    const res = await call(paths.bulk, 'POST', {
      productId: 'prod_1',
      format: 'short',
      raw: 'x'.repeat(1_048_577),
    });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: string }).error).toBe('PAYLOAD_TOO_LARGE');
    expect(db.product.findUnique).not.toHaveBeenCalled();
  });

  it('rejects more than 5 000 records', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const raw = Array.from({ length: 5_001 }, (_, i) => `user${i}:pass`).join('\n');
    const res = await call(paths.bulk, 'POST', { productId: 'prod_1', format: 'short', raw });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: string }).error).toBe('TOO_MANY_RECORDS');
    expect(db.giftCode.findMany).not.toHaveBeenCalled();
  });

  it('rejects one over-long record by index, without echoing it', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const res = await call(paths.bulk, 'POST', {
      productId: 'prod_1',
      format: 'short',
      raw: `ok:1\n${'y'.repeat(4_001)}`,
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; index: number; reason: string };
    expect(body).toMatchObject({ error: 'RECORD_INVALID', index: 1, reason: 'RECORD_TOO_LONG' });
    expect(JSON.stringify(body)).not.toContain('y'.repeat(50));
  });

  it('preview returns masked samples and NO plaintext', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const raw = 'account-one:secret-one\naccount-two:secret-two';
    const res = await call(paths.bulk, 'POST', { productId: 'prod_1', format: 'short', raw });
    expect(res.status).toBe(200);

    const text = await res.text();
    expect(text).not.toContain('account-one');
    expect(text).not.toContain('secret-one');
    expect(text).not.toContain('"codes"');

    const body = JSON.parse(text) as {
      plans: { count: number; samples: string[]; currentStock: number }[];
    };
    expect(body.plans[0]).toMatchObject({ count: 2, currentStock: 5 });
    expect(body.plans[0]!.samples).toHaveLength(2);
    expect(body.plans[0]!.samples.every((s) => s.length > 0)).toBe(true);
    // Preview writes nothing.
    expect(db.giftCode.createMany).not.toHaveBeenCalled();
    expect(db.codeUploadBatch.create).not.toHaveBeenCalled();
  });

  it('apply records the post-increment stock, not the pre-read value', async () => {
    db.product.findUnique.mockResolvedValue(product());
    db.productVariant.update.mockResolvedValue({ stock: 7 });

    const res = await call(paths.bulk, 'POST', {
      productId: 'prod_1',
      format: 'short',
      raw: 'u1:p1\nu2:p2',
      apply: true,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ totalAdded: 2 });

    const move = db.stockMove.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    // 5 (read) + 2 = 7, but taken from the UPDATE's return, so a concurrent
    // change cannot make it a lie.
    expect(move.data).toMatchObject({ delta: 2, stockAfter: 7, refId: 'batch_pix_i03' });
  });

  it('requires inventory:upload — products:write alone is refused', async () => {
    const res = await call(
      paths.bulk,
      'POST',
      { productId: 'prod_1', format: 'short', raw: 'u:p' },
      productsWriteOnly,
    );
    expect(res.status).toBe(403);
    expect(db.product.findUnique).not.toHaveBeenCalled();
  });
});

describe('POST /stock/record — one explicit record', () => {
  it('previews a raw record masked and writes nothing', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'raw',
      raw: 'mail: someone@example.com\npass: hunter2',
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('someone@example.com');
    expect(text).not.toContain('hunter2');
    const body = JSON.parse(text) as { count: number; masked: string; variant: { label: string } };
    expect(body.count).toBe(1);
    expect(body.variant.label).toBe('30 วัน');
    expect(db.giftCode.createMany).not.toHaveBeenCalled();
  });

  it('applies one encrypted row, one batch, one move and an audit row', async () => {
    db.product.findUnique.mockResolvedValue(product());
    db.productVariant.update.mockResolvedValue({ stock: 6 });

    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'raw',
      raw: 'mail: someone@example.com\npass: hunter2',
      apply: true,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { added: number; stockAfter: number; masked: string };
    expect(body).toMatchObject({ added: 1, stockAfter: 6 });
    expect(JSON.stringify(body)).not.toContain('hunter2');

    const created = db.giftCode.createMany.mock.calls[0]![0] as { data: Record<string, unknown>[] };
    expect(created.data).toHaveLength(1);
    expect(created.data[0]).toMatchObject({ status: 'available', uploadBatchId: 'batch_pix_i03' });

    const audit = auditMock.writeAuditLog.mock.calls[0]![0] as {
      action: string;
      metadata: Record<string, unknown>;
    };
    expect(audit.action).toBe('inventory.restock');
    expect(audit.metadata['accountsAdded']).toBe(1);

    const move = db.stockMove.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(move.data).toMatchObject({ delta: 1, stockAfter: 6, note: 'single record' });
  });

  it('structured entry produces the same text a paste would (byte-identical)', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const { composeStructuredRecord, validateDeliveryRecord } = await import('@/lib/deliveryRecord');
    const composed = composeStructuredRecord({
      header: 'HBO MAX 4K 7 days',
      fields: [
        { label: 'Mail', value: 'example@email.com' },
        { label: 'pass', value: 'demo-pass-123' },
      ],
      instructions: 'เข้าได้ 1 อุปกรณ์',
    });

    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'structured',
      deliveryMethod: 'email',
      structured: {
        header: 'HBO MAX 4K 7 days',
        fields: [
          { label: 'Mail', value: 'example@email.com' },
          { label: 'pass', value: 'demo-pass-123' },
        ],
        instructions: 'เข้าได้ 1 อุปกรณ์',
      },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { length: number; lines: number };
    expect(body.length).toBe(composed.length);
    expect(body.lines).toBe(composed.split('\n').length);

    // The validator the route uses accepts the composed record and the plain
    // paste of the same text identically.
    const labels = ['30 วัน'];
    expect(validateDeliveryRecord({ record: composed, method: 'email', destination: 'example@email.com', packageLabels: labels })).toEqual({ ok: true });
  });

  it('rejects a record that already opens with the package label', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'raw',
      raw: '30 วัน: mail: a@b.co\npass: x',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: 'VALIDATION_FAILED',
      reason: 'PACKAGE_PREFIX_CONFLICT',
    });
    expect(db.giftCode.createMany).not.toHaveBeenCalled();
  });

  it('rejects a destination that does not match the delivery method', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'structured',
      deliveryMethod: 'email',
      structured: { fields: [{ label: 'อีเมล', value: 'not-an-email' }] },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ reason: 'DESTINATION_INVALID' });
  });

  it('a duplicate submission is a 200 no-op, not a second row', async () => {
    db.product.findUnique.mockResolvedValue(product());
    db.giftCode.findUnique.mockResolvedValue({ id: 'gc_existing' });
    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'raw',
      raw: 'u:p',
      apply: true,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ added: 0, duplicate: true });
    expect(db.giftCode.createMany).not.toHaveBeenCalled();
    expect(db.stockMove.create).not.toHaveBeenCalled();
  });

  it('a stale expectedStock is a 409 and writes nothing', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'raw',
      raw: 'u:p',
      apply: true,
      expectedStock: 4, // the variant is at 5
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'STALE_STOCK' });
    expect(db.giftCode.createMany).not.toHaveBeenCalled();
  });

  it('refuses a record over the single-record byte cap', async () => {
    db.product.findUnique.mockResolvedValue(product());
    const res = await call(paths.record, 'POST', {
      productId: 'prod_1',
      variantId: 'var_30',
      mode: 'raw',
      raw: 'z'.repeat(8_001),
    });
    expect(res.status).toBe(413);
    expect(db.giftCode.createMany).not.toHaveBeenCalled();
  });
});

describe('PATCH /inventory/codes/:id — formatting and stale writes', () => {
  function ctx(id: string) {
    return { params: Promise.resolve({ id }) };
  }

  async function availableRow(plaintext: string, updatedAt: Date) {
    const { encryptCode } = await import('@/lib/crypto/giftCode');
    const enc = encryptCode(plaintext);
    return {
      id: 'gc_1',
      codeEncrypted: enc.ciphertext,
      nonce: enc.nonce,
      keyVersion: enc.keyVersion,
      status: 'available',
      updatedAt,
      variantId: 'var_30',
      variant: { label: '30 วัน', product: { name: 'Netflix' } },
    };
  }

  it('keeps the original formatting (no trim) — a whitespace-only change is a real edit', async () => {
    const updatedAt = new Date('2026-11-29T10:00:00Z');
    db.giftCode.findUnique.mockResolvedValue(await availableRow('user:pass', updatedAt));
    db.giftCode.updateMany.mockResolvedValue({ count: 1 });

    const res = await call(
      paths.code,
      'PATCH',
      { code: '  user:pass  ' },
      token,
      ctx('gc_1'),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ changed: true });

    // The new plaintext is `  user:pass  `, so the update must have happened —
    // the old route trimmed first and answered changed:false.
    expect(db.giftCode.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects a value that is empty apart from whitespace', async () => {
    const res = await call(paths.code, 'PATCH', { code: '   ' }, token, ctx('gc_1'));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'CODE_EMPTY' });
  });

  it('expectedUpdatedAt is a compare-and-swap → 409 STALE_CODE', async () => {
    const updatedAt = new Date('2026-11-29T10:00:00Z');
    db.giftCode.findUnique
      .mockResolvedValueOnce(await availableRow('user:pass', updatedAt)) // read
      .mockResolvedValueOnce(null) // hash collision check
      .mockResolvedValueOnce({ status: 'available', updatedAt: new Date('2026-11-29T11:00:00Z') });
    db.giftCode.updateMany.mockResolvedValue({ count: 0 });

    const res = await call(
      paths.code,
      'PATCH',
      { code: 'user:pass2', expectedUpdatedAt: updatedAt.toISOString() },
      token,
      ctx('gc_1'),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'STALE_CODE' });

    const where = db.giftCode.updateMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(where.where).toMatchObject({
      id: 'gc_1',
      status: 'available',
      updatedAt,
    });
  });
});
