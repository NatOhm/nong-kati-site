/**
 * Real-HTTP financial concurrency proof (Phase 07 transaction-safety clearance).
 *
 * Runs against the isolated local application and its real MariaDB. Requires:
 *
 *   NK_TEST_BASE_URL=http://127.0.0.1:3103
 *   DATABASE_URL=mysql://…127.0.0.1…/nk_admin3
 *   NK_GIFT_CODE_ENCRYPTION_KEY=… (the same key the running app uses)
 *
 * Run with `npx vitest run --config vitest.db.config.ts
 * tests/db/financial-concurrency.test.ts`, or through
 * `docs/admin-3/tools/verify-transaction-safety.mjs`.
 *
 * What the business endpoints must do when the same action arrives twice at
 * the same moment:
 *
 *   1. First delivery: one confirmation wins, one set of codes is allocated,
 *      one StockMove, one PaymentAttempt, one verified-slip claim, one audit
 *      row. Every loser is refused and rolls back.
 *   2. Payment resume after a restock: one resume fulfils, the rest are
 *      refused; still exactly one allocation and one attempt.
 *   3. One bank reference on two orders: exactly one order settles.
 *   4. Refund: exactly one Refund row and one wallet credit, even with five
 *      concurrent submissions.
 *   5. Credit adjustment: the endpoint has NO idempotency key. This suite
 *      MEASURES that (two identical concurrent adjustments apply twice) so the
 *      release decision rests on observed behaviour, not on a reading of the
 *      code.
 *
 * Fixtures are synthetic, carry a per-run suffix, and are removed afterwards.
 * The suite refuses a non-loopback database and does not touch seeded
 * owner-acceptance data.
 */
import { createHmac } from 'node:crypto';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { encryptCode, hashCode } from '@/lib/crypto/giftCode';

const BASE = process.env['NK_TEST_BASE_URL'] ?? '';
const DB_URL = process.env['DATABASE_URL'] ?? '';
const loopback = /@(127\.0\.0\.1|localhost)[:/]/.test(DB_URL);

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const TEST_START = new Date();
const REQUEST_TIMEOUT_MS = 120_000;
// The login route rate-limits per client IP (30 per 30 min). Present a
// synthetic loopback-range address per run so repeated acceptance runs do not
// share one bucket; the limiter itself still applies to every request.
const IP_SEED = parseInt(RUN.slice(-6), 36) >>> 0;
const CLIENT_IP = `10.${(IP_SEED >> 16) & 255}.${(IP_SEED >> 8) & 255}.${IP_SEED & 255}`;

const SUPER = {
  email: process.env['NK_SUPER_EMAIL'] ?? 'owner@test.local',
  password: process.env['NK_SUPER_PASSWORD'] ?? 'Admin3-Local-Verify-01',
  secret: process.env['NK_SUPER_SECRET'] ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};

const prisma = new PrismaClient();
const categoryIds: string[] = [];
const productIds: string[] = [];
const variantIds: string[] = [];
const customerIds: string[] = [];
const orderIds: string[] = [];
const refs: string[] = [];
const adminIds: string[] = [];

const VIEWER = {
  email: process.env['NK_VIEWER_EMAIL'] ?? 'viewer@test.local',
  password: process.env['NK_VIEWER_PASSWORD'] ?? 'Admin3-Local-Viewer-01',
  secret: process.env['NK_VIEWER_SECRET'] ?? 'DD6CZTPWOMYIXI27NZQU3YMB24BFMJH5',
};

// ── requests ────────────────────────────────────────────────────────────────

type Reply = { status: number; body: Record<string, unknown> };

async function call(
  path: string,
  body: unknown,
  token?: string,
  method = 'POST',
): Promise<Reply> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': CLIENT_IP,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: parsed };
}

// ── TOTP (RFC 6238, SHA-1, 6 digits) — the same local account the harness uses

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of input.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    const idx = ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function totp(secret: string, at = Date.now()): string {
  const counter = Math.floor(at / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const mac = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin =
    ((mac[offset]! & 0x7f) << 24) |
    (mac[offset + 1]! << 16) |
    (mac[offset + 2]! << 8) |
    mac[offset + 3]!;
  return String(bin % 1_000_000).padStart(6, '0');
}

async function signIn(account = SUPER): Promise<string> {
  const login = await call('/api/v1/auth/admin/login', {
    email: account.email,
    password: account.password,
  });
  if (login.status !== 200) {
    throw new Error(`login failed ${login.status}: ${JSON.stringify(login.body)}`);
  }
  const challengeToken = String(login.body['challengeToken'] ?? '');
  if (!challengeToken) throw new Error('login returned no challengeToken');
  const twofa = await call('/api/v1/auth/admin/2fa', {
    challengeToken,
    code: totp(account.secret),
  });
  if (twofa.status !== 200) {
    throw new Error(`2fa failed ${twofa.status}: ${JSON.stringify(twofa.body)}`);
  }
  const token = String(twofa.body['accessToken'] ?? '');
  if (!token) throw new Error('2fa returned no accessToken');
  return token;
}

// ── fixtures ────────────────────────────────────────────────────────────────

interface Fixture {
  orderId: string;
  orderNumber: string;
  customerId: string;
  variantId: string;
  totalThb: number;
}

async function makeFixture(opts: {
  quantity: number;
  stock: number;
  availableCodes: number;
  wallet?: number;
  status?: string;
}): Promise<Fixture> {
  const suffix = `${RUN}-${Math.random().toString(36).slice(2, 8)}`;
  const totalThb = 100 * opts.quantity;

  const category = await prisma.category.create({
    data: { name: `Financial concurrency ${suffix}`, slug: `fin-conc-${suffix}` },
    select: { id: true },
  });
  categoryIds.push(category.id);

  const product = await prisma.product.create({
    data: {
      name: `Financial concurrency ${suffix}`,
      slug: `fin-conc-${suffix}`,
      categoryId: category.id,
      isActive: false,
    },
    select: { id: true },
  });
  productIds.push(product.id);

  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      label: '฿100',
      price: 100,
      costThb: 50,
      stock: opts.stock,
      isActive: false,
    },
    select: { id: true },
  });
  variantIds.push(variant.id);

  for (let i = 0; i < opts.availableCodes; i++) {
    const plain = `FIN-${suffix}-${i}`.toUpperCase();
    const enc = encryptCode(plain);
    await prisma.giftCode.create({
      data: {
        variantId: variant.id,
        codeEncrypted: enc.ciphertext,
        codeHash: hashCode(plain),
        nonce: enc.nonce,
        keyVersion: enc.keyVersion,
        status: 'available',
      },
    });
  }

  const customer = await prisma.customer.create({
    data: {
      email: `fin-conc-${suffix}@example.test`,
      fullName: 'Financial Concurrency',
      walletBalanceThb: opts.wallet ?? 0,
    },
    select: { id: true, email: true },
  });
  customerIds.push(customer.id);

  const orderNumber = `NK-FIN-${suffix}`;
  const order = await prisma.order.create({
    data: {
      orderNumber,
      confirmationUuid: crypto.randomUUID(),
      customerId: customer.id,
      customerEmail: customer.email ?? `fin-conc-${suffix}@example.test`,
      status: opts.status ?? 'pending_payment',
      subtotalThb: totalThb,
      vatAmountThb: 0,
      totalAmountThb: totalThb,
      tosAcceptedAt: new Date(),
    },
    select: { id: true },
  });
  orderIds.push(order.id);

  await prisma.orderItem.create({
    data: {
      orderId: order.id,
      variantId: variant.id,
      productNameTh: `Financial concurrency ${suffix}`,
      productNameEn: `Financial concurrency ${suffix}`,
      skuCode: `FIN-${suffix}`,
      denominationThb: 100,
      quantity: opts.quantity,
      unitPriceThb: 100,
      unitPriceExVat: 100,
      unitVatAmount: 0,
      lineTotalThb: totalThb,
      finalLineTotalThb: totalThb,
      finalLineExVat: totalThb,
      deliveryStatus: 'pending',
    },
  });

  return {
    orderId: order.id,
    orderNumber,
    customerId: customer.id,
    variantId: variant.id,
    totalThb,
  };
}

function newRef(): string {
  const ref = `FIN-${RUN}-${Math.random().toString(36).slice(2, 10)}`.toUpperCase();
  refs.push(ref);
  return ref;
}

const verify = (f: Fixture, token: string, bankRef: string) =>
  call(`/api/v1/admin/orders/${f.orderId}/verify-payment`, { bankRef }, token);

const credit = (customerId: string, body: Record<string, unknown>, tok: string) =>
  call(`/api/v1/admin/customers/${customerId}`, body, tok, 'PATCH');

const creditKey = (label: string): string => `credit-${RUN}-${label}`;

async function creditAuditPairs(
  customerId: string,
): Promise<Array<{ before: number; after: number }>> {
  const rows = await prisma.auditLog.findMany({
    where: { action: 'customer_wallet_adjusted', recordId: customerId },
    select: { diffBefore: true, diffAfter: true },
  });
  return rows
    .map((r) => ({
      before: Number(
        (r.diffBefore as { walletBalanceThb?: number } | null)?.walletBalanceThb,
      ),
      after: Number((r.diffAfter as { walletBalanceThb?: number } | null)?.walletBalanceThb),
    }))
    .sort((x, y) => x.before - y.before);
}

// ── suite ───────────────────────────────────────────────────────────────────

const d = BASE && loopback ? describe : describe.skip;

d('financial concurrency on the isolated local app', () => {
  let token = '';

  beforeAll(async () => {
    await prisma.$connect();
    // Warm the routes so the timed bursts measure concurrency, not compilation.
    await fetch(`${BASE}/management/login`, {
      headers: { 'X-Forwarded-For': CLIENT_IP },
      signal: AbortSignal.timeout(120_000),
    }).catch(() => null);
    token = await signIn();
  }, 180_000);

  afterAll(async () => {
    const orderIdList = orderIds;
    try {
      await prisma.refund.deleteMany({ where: { orderId: { in: orderIdList } } });
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: orderIdList } } });
      await prisma.giftCode.deleteMany({ where: { variantId: { in: variantIds } } });
      await prisma.stockMove.deleteMany({ where: { refId: { in: orderIdList } } });
      await prisma.emailOutbox.deleteMany({
        where: { idempotencyKey: { in: orderIdList.map((id) => `code_delivery:${id}`) } },
      });
      await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIdList } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIdList } } });
      await prisma.topUpLog.deleteMany({ where: { customerId: { in: customerIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
      await prisma.verifiedSlipClaim.deleteMany({
        where: { ref: { in: refs.map((r) => r.normalize('NFKC').trim().toUpperCase()) } },
      });
      await prisma.auditLog.deleteMany({
        where: {
          createdAt: { gte: TEST_START },
          OR: [
            { recordId: { in: orderIdList } },
            { recordId: { in: customerIds } },
            { action: 'refund_issued' },
          ],
        },
      });
      await prisma.adminSession.deleteMany({ where: { adminUserId: { in: adminIds } } });
      await prisma.adminUser.deleteMany({ where: { id: { in: adminIds } } });
      await prisma.productVariant.deleteMany({ where: { id: { in: variantIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    } finally {
      await prisma.$disconnect();
    }
  }, 120_000);

  it(
    'six simultaneous first-deliveries of one order: one winner, one allocation, one payment, one claim',
    { timeout: 180_000 },
    async () => {
      const f = await makeFixture({ quantity: 2, stock: 3, availableCodes: 5 });
      const ref = newRef();

      const results = await Promise.all(Array.from({ length: 6 }, () => verify(f, token, ref)));
      const winners = results.filter((r) => r.status === 200);
      expect(
        winners,
        `exactly one confirmation may win: ${JSON.stringify(results.map((r) => [r.status, r.body]))}`,
      ).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(5);

      const order = await prisma.order.findUniqueOrThrow({
        where: { id: f.orderId },
        select: { status: true },
      });
      expect(order.status).toBe('completed');

      // Inventory: exactly the ordered quantity left available, and no more.
      const delivered = await prisma.giftCode.count({
        where: { orderId: f.orderId, status: 'delivered' },
      });
      expect(delivered).toBe(2);
      const available = await prisma.giftCode.count({
        where: { variantId: f.variantId, status: 'available' },
      });
      expect(available).toBe(3);
      const variant = await prisma.productVariant.findUniqueOrThrow({
        where: { id: f.variantId },
        select: { stock: true },
      });
      expect(variant.stock).toBe(1);

      // One sale movement, not one per racer.
      const moves = await prisma.stockMove.findMany({
        where: { refId: f.orderId, reason: 'sale' },
        select: { delta: true },
      });
      expect(moves).toEqual([{ delta: -2 }]);

      // One payment record and one claim for the transfer.
      const attempts = await prisma.paymentAttempt.findMany({
        where: { orderId: f.orderId },
        select: { status: true, slipVerifiedRef: true },
      });
      expect(attempts).toHaveLength(1);
      expect(attempts[0]?.status).toBe('succeeded');
      expect(attempts[0]?.slipVerifiedRef).toBe(ref);
      expect(await prisma.verifiedSlipClaim.count({ where: { ref } })).toBe(1);

      // One audit row for the confirmation.
      expect(
        await prisma.auditLog.count({
          where: { action: 'order.payment_verified', recordId: f.orderId },
        }),
      ).toBe(1);
    },
  );

  it(
    'six simultaneous first-deliveries with DIFFERENT refs: still one winner and one claim',
    { timeout: 180_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 2, availableCodes: 3 });
      const distinct = Array.from({ length: 6 }, () => newRef());

      const results = await Promise.all(distinct.map((ref) => verify(f, token, ref)));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(5);

      expect(
        await prisma.giftCode.count({ where: { orderId: f.orderId, status: 'delivered' } }),
      ).toBe(1);
      expect(await prisma.paymentAttempt.count({ where: { orderId: f.orderId } })).toBe(1);
      expect(await prisma.verifiedSlipClaim.count({ where: { ref: { in: distinct } } })).toBe(1);
      expect(
        await prisma.auditLog.count({
          where: { action: 'order.payment_verified', recordId: f.orderId },
        }),
      ).toBe(1);
    },
  );

  it(
    'six simultaneous payment resumes after restock: one fulfils, one code, one attempt',
    { timeout: 180_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0 });
      const ref = newRef();

      // First confirmation parks the paid order for restock.
      const parked = await verify(f, token, ref);
      expect(parked.status, JSON.stringify(parked.body)).toBe(200);
      expect(parked.body['status']).toBe('pending_manual_fulfilment');

      // Restock one account.
      await prisma.productVariant.update({
        where: { id: f.variantId },
        data: { stock: 1 },
      });
      const plain = `FIN-${RUN}-RESUME`.toUpperCase();
      const enc = encryptCode(plain);
      await prisma.giftCode.create({
        data: {
          variantId: f.variantId,
          codeEncrypted: enc.ciphertext,
          codeHash: hashCode(plain),
          nonce: enc.nonce,
          keyVersion: enc.keyVersion,
          status: 'available',
        },
      });

      // Six resumes: no body needed (the settlement already exists).
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          call(`/api/v1/admin/orders/${f.orderId}/verify-payment`, {}, token),
        ),
      );
      expect(
        results.filter((r) => r.status === 200),
        `exactly one resume may win: ${JSON.stringify(results.map((r) => [r.status, r.body]))}`,
      ).toHaveLength(1);
      expect(results.filter((r) => r.status !== 200)).toHaveLength(5);

      const order = await prisma.order.findUniqueOrThrow({
        where: { id: f.orderId },
        select: { status: true },
      });
      expect(order.status).toBe('completed');
      expect(
        await prisma.giftCode.count({ where: { orderId: f.orderId, status: 'delivered' } }),
      ).toBe(1);
      expect(await prisma.paymentAttempt.count({ where: { orderId: f.orderId } })).toBe(1);
      expect(await prisma.verifiedSlipClaim.count({ where: { ref } })).toBe(1);
      const audit = await prisma.auditLog.findMany({
        where: { action: 'order.payment_verified', recordId: f.orderId },
        select: { metadata: true },
      });
      // Two rows total: the deferred first confirmation and exactly one resume.
      expect(audit).toHaveLength(2);
      expect(audit.filter((a) => (a.metadata as { resumed?: boolean })?.resumed === true)).toHaveLength(1);
    },
  );

  it(
    'one bank reference on two orders raced together: one settles, one is refused',
    { timeout: 180_000 },
    async () => {
      const a = await makeFixture({ quantity: 1, stock: 2, availableCodes: 2 });
      const b = await makeFixture({ quantity: 1, stock: 2, availableCodes: 2 });
      const ref = newRef();

      const results = await Promise.all([verify(a, token, ref), verify(b, token, ref)]);
      expect(
        results.filter((r) => r.status === 200),
        JSON.stringify(results.map((r) => [r.status, r.body])),
      ).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(1);

      const statuses = await prisma.order.findMany({
        where: { id: { in: [a.orderId, b.orderId] } },
        select: { id: true, status: true },
      });
      expect(statuses.filter((o) => o.status === 'completed')).toHaveLength(1);
      expect(statuses.filter((o) => o.status === 'pending_payment')).toHaveLength(1);
      expect(await prisma.paymentAttempt.count({ where: { slipVerifiedRef: ref } })).toBe(1);
      expect(await prisma.verifiedSlipClaim.count({ where: { ref } })).toBe(1);
      // The losing order delivered nothing.
      const loser = statuses.find((o) => o.status === 'pending_payment')!;
      expect(await prisma.giftCode.count({ where: { orderId: loser.id } })).toBe(0);
    },
  );

  it(
    'five simultaneous refunds of one order: one Refund row, one wallet credit',
    { timeout: 180_000 },
    async () => {
      const f = await makeFixture({
        quantity: 1,
        stock: 0,
        availableCodes: 0,
        wallet: 0,
        status: 'completed',
      });

      // A delivered code exists to be voided.
      const plain = `FIN-${RUN}-REFUND`.toUpperCase();
      const enc = encryptCode(plain);
      const code = await prisma.giftCode.create({
        data: {
          variantId: f.variantId,
          codeEncrypted: enc.ciphertext,
          codeHash: hashCode(plain),
          nonce: enc.nonce,
          keyVersion: enc.keyVersion,
          status: 'delivered',
          orderId: f.orderId,
          deliveredAt: new Date(),
        },
        select: { id: true },
      });

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          call(
            `/api/v1/admin/orders/${f.orderId}/refund`,
            {
              refundAmountThb: f.totalThb,
              gatewayRefundReference: 'wallet-credit',
              refundToCredit: true,
              reasonCategory: 'other',
              reasonDetail: 'synthetic concurrency probe',
              voidCodes: true,
            },
            token,
          ),
        ),
      );
      expect(
        results.filter((r) => r.status === 200),
        JSON.stringify(results.map((r) => [r.status, r.body])),
      ).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);

      const refunds = await prisma.refund.findMany({
        where: { orderId: f.orderId },
        select: { amountThb: true },
      });
      expect(refunds).toHaveLength(1);
      expect(Number(refunds[0]?.amountThb)).toBe(f.totalThb);

      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(f.totalThb);

      const creditRows = await prisma.topUpLog.findMany({
        where: { customerId: f.customerId, method: 'refund_credit' },
        select: { amountThb: true },
      });
      expect(creditRows).toHaveLength(1);
      expect(Number(creditRows[0]?.amountThb)).toBe(f.totalThb);

      const after = await prisma.giftCode.findUniqueOrThrow({
        where: { id: code.id },
        select: { status: true },
      });
      expect(after.status).toBe('voided');
      expect(
        await prisma.auditLog.count({
          where: { action: 'refund_issued', recordId: { not: '' }, createdAt: { gte: TEST_START } },
        }),
      ).toBeGreaterThanOrEqual(1);
    },
  );

  it(
    'six simultaneous identical credit submissions with one key apply exactly once',
    { timeout: 180_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const idempotencyKey = creditKey('identical');
      const body = {
        action: 'credit',
        amountThb: 100,
        note: 'synthetic identical submission',
        idempotencyKey,
      };

      const results = await Promise.all(
        Array.from({ length: 6 }, () => credit(f.customerId, body, token)),
      );
      expect(
        results.filter((r) => r.status !== 200),
        JSON.stringify(results.map((r) => [r.status, r.body])),
      ).toHaveLength(0);
      expect(
        results.filter((r) => r.body['replayed'] !== true),
        `exactly one applied, the rest replayed: ${JSON.stringify(results.map((r) => r.body))}`,
      ).toHaveLength(1);

      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(100);

      const ledger = await prisma.topUpLog.findMany({
        where: { idempotencyKey },
        select: { amountThb: true, customerId: true, idempotencyFingerprint: true },
      });
      expect(ledger).toHaveLength(1);
      expect(Number(ledger[0]?.amountThb)).toBe(100);
      expect(ledger[0]?.customerId).toBe(f.customerId);
      expect(ledger[0]?.idempotencyFingerprint).toMatch(/^[a-f0-9]{64}$/);

      const audit = await creditAuditPairs(f.customerId);
      expect(audit).toEqual([{ before: 0, after: 100 }]);
    },
  );

  it(
    'retrying a committed credit with the same key adds no credit after a lost response',
    { timeout: 120_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const idempotencyKey = creditKey('retry');
      const body = {
        action: 'credit',
        amountThb: 75.5,
        note: 'synthetic retry after lost response',
        idempotencyKey,
      };

      const first = await credit(f.customerId, body, token);
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      expect(first.body['replayed']).toBe(false);

      // The client never saw the first response; it retries the same submission.
      const retry = await credit(f.customerId, body, token);
      expect(retry.status, JSON.stringify(retry.body)).toBe(200);
      expect(retry.body['replayed']).toBe(true);
      expect(Number(retry.body['balanceThb'])).toBe(75.5);

      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(75.5);
      expect(await prisma.topUpLog.count({ where: { idempotencyKey } })).toBe(1);
      expect(await creditAuditPairs(f.customerId)).toEqual([{ before: 0, after: 75.5 }]);
    },
  );

  it(
    'distinct intentional submissions apply with distinct keys and reconcile',
    { timeout: 180_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const amounts = [10, 11, 12, 13, 14];

      const results = await Promise.all(
        amounts.map((amountThb, i) =>
          credit(
            f.customerId,
            {
              action: 'credit',
              amountThb,
              note: `distinct-${i}`,
              idempotencyKey: creditKey(`distinct-${i}`),
            },
            token,
          ),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
      expect(results.filter((r) => r.body['replayed'] === true)).toHaveLength(0);

      const expected = amounts.reduce((sum, n) => sum + n, 0);
      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(expected);

      const ledger = await prisma.topUpLog.findMany({
        where: { customerId: f.customerId, method: 'admin_credit' },
        select: { amountThb: true },
      });
      expect(ledger).toHaveLength(5);
      expect(ledger.reduce((sum, row) => sum + Number(row.amountThb), 0)).toBe(expected);

      // The audit is one serialized history: each after is the next before,
      // the chain starts at 0, ends at the balance, and the ledger agrees.
      const pairs = await creditAuditPairs(f.customerId);
      expect(pairs).toHaveLength(5);
      expect(pairs[0]?.before).toBe(0);
      for (let i = 0; i < pairs.length - 1; i++) {
        expect(pairs[i]?.after, `pair ${i} → ${i + 1}`).toBe(pairs[i + 1]?.before);
      }
      expect(pairs[pairs.length - 1]?.after).toBe(expected);
    },
  );

  it(
    'reusing one key with different details is rejected with 409 and moves nothing',
    { timeout: 120_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const idempotencyKey = creditKey('mismatch');

      const first = await credit(
        f.customerId,
        { action: 'credit', amountThb: 100, note: 'original', idempotencyKey },
        token,
      );
      expect(first.status, JSON.stringify(first.body)).toBe(200);

      const differentAmount = await credit(
        f.customerId,
        { action: 'credit', amountThb: 50, note: 'original', idempotencyKey },
        token,
      );
      expect(differentAmount.status).toBe(409);
      expect(differentAmount.body['error']).toBe('IDEMPOTENCY_KEY_REUSED');

      const differentNote = await credit(
        f.customerId,
        { action: 'credit', amountThb: 100, note: 'edited reason', idempotencyKey },
        token,
      );
      expect(differentNote.status).toBe(409);
      expect(differentNote.body['error']).toBe('IDEMPOTENCY_KEY_REUSED');

      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(100);
      expect(await prisma.topUpLog.count({ where: { idempotencyKey } })).toBe(1);
      expect(await creditAuditPairs(f.customerId)).toEqual([{ before: 0, after: 100 }]);
    },
  );

  it(
    'cross-customer and cross-administrator key misuse is rejected',
    { timeout: 180_000 },
    async () => {
      const a = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const b = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const idempotencyKey = creditKey('cross-scope');
      const body = { action: 'credit', amountThb: 100, note: 'cross scope', idempotencyKey };

      const first = await credit(a.customerId, body, token);
      expect(first.status, JSON.stringify(first.body)).toBe(200);

      // Same key, different customer.
      const otherCustomer = await credit(b.customerId, body, token);
      expect(otherCustomer.status).toBe(409);
      expect(otherCustomer.body['error']).toBe('IDEMPOTENCY_KEY_REUSED');
      expect(
        Number(
          (
            await prisma.customer.findUniqueOrThrow({
              where: { id: b.customerId },
              select: { walletBalanceThb: true },
            })
          ).walletBalanceThb,
        ),
      ).toBe(0);
      expect(
        await prisma.topUpLog.count({ where: { customerId: b.customerId, method: 'admin_credit' } }),
      ).toBe(0);

      // Same key, same details, different authorized administrator.
      const owner = await prisma.adminUser.findUniqueOrThrow({
        where: { email: SUPER.email },
        select: { passwordHash: true, totpSecret: true },
      });
      const clone = await prisma.adminUser.create({
        data: {
          email: `fin-admin-${RUN}@example.test`,
          fullName: 'Financial Concurrency Admin',
          role: 'super_admin',
          status: 'active',
          passwordHash: owner.passwordHash,
          totpSecret: owner.totpSecret,
          totpConfirmed: true,
        },
        select: { id: true, email: true },
      });
      adminIds.push(clone.id);
      const cloneToken = await signIn({
        email: clone.email,
        password: SUPER.password,
        secret: SUPER.secret,
      });

      const otherAdmin = await credit(a.customerId, body, cloneToken);
      expect(otherAdmin.status).toBe(409);
      expect(otherAdmin.body['error']).toBe('IDEMPOTENCY_KEY_REUSED');

      const aAfter = await prisma.customer.findUniqueOrThrow({
        where: { id: a.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(aAfter.walletBalanceThb)).toBe(100);
      expect(await prisma.topUpLog.count({ where: { idempotencyKey } })).toBe(1);
    },
  );

  it(
    'failed submissions leave no partially committed balance, ledger or audit row',
    { timeout: 180_000 },
    async () => {
      // 1. A debit larger than the balance is refused before any write.
      const empty = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const overdraft = await credit(
        empty.customerId,
        { action: 'credit', amountThb: -10, note: 'overdraft', idempotencyKey: creditKey('overdraft') },
        token,
      );
      expect(overdraft.status).toBe(400);
      expect(overdraft.body['error']).toBe('INSUFFICIENT_BALANCE');
      expect(
        Number(
          (
            await prisma.customer.findUniqueOrThrow({
              where: { id: empty.customerId },
              select: { walletBalanceThb: true },
            })
          ).walletBalanceThb,
        ),
      ).toBe(0);
      expect(
        await prisma.topUpLog.count({ where: { customerId: empty.customerId } }),
      ).toBe(0);
      expect(await creditAuditPairs(empty.customerId)).toHaveLength(0);

      // 2. One key on two customers: the unique index picks one winner; the
      // loser's balance update, ledger row and audit row roll back together.
      const left = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const right = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
      const idempotencyKey = creditKey('unique-loser');
      const results = await Promise.all([
        credit(
          left.customerId,
          { action: 'credit', amountThb: 100, note: 'left', idempotencyKey },
          token,
        ),
        credit(
          right.customerId,
          { action: 'credit', amountThb: 250, note: 'right', idempotencyKey },
          token,
        ),
      ]);
      const winners = results.filter((r) => r.status === 200);
      expect(winners, JSON.stringify(results.map((r) => [r.status, r.body]))).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(1);

      expect(await prisma.topUpLog.count({ where: { idempotencyKey } })).toBe(1);
      const balances = await prisma.customer.findMany({
        where: { id: { in: [left.customerId, right.customerId] } },
        select: { id: true, walletBalanceThb: true },
      });
      const total = balances.reduce((sum, row) => sum + Number(row.walletBalanceThb), 0);
      expect([100, 250]).toContain(total);
      for (const row of balances) {
        const balance = Number(row.walletBalanceThb);
        if (balance === 0) {
          expect(await creditAuditPairs(row.id)).toHaveLength(0);
          expect(
            await prisma.topUpLog.count({ where: { customerId: row.id, method: 'admin_credit' } }),
          ).toBe(0);
        }
      }
    },
  );

  it('unauthorized credit requests remain rejected', { timeout: 120_000 }, async () => {
    const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });
    const body = {
      action: 'credit',
      amountThb: 100,
      note: 'unauthorized probe',
      idempotencyKey: creditKey('unauthorized'),
    };

    const anonymous = await call(
      `/api/v1/admin/customers/${f.customerId}`,
      body,
      undefined,
      'PATCH',
    );
    expect(anonymous.status).toBe(401);

    const viewerToken = await signIn(VIEWER);
    const viewer = await credit(f.customerId, body, viewerToken);
    expect(viewer.status).toBe(403);

    expect(
      Number(
        (
          await prisma.customer.findUniqueOrThrow({
            where: { id: f.customerId },
            select: { walletBalanceThb: true },
          })
        ).walletBalanceThb,
      ),
    ).toBe(0);
    expect(await prisma.topUpLog.count({ where: { customerId: f.customerId } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { recordId: f.customerId } })).toBe(0);
  });
});
