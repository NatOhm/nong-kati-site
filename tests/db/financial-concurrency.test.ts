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

async function signIn(): Promise<string> {
  const login = await call('/api/v1/auth/admin/login', {
    email: SUPER.email,
    password: SUPER.password,
  });
  if (login.status !== 200) {
    throw new Error(`login failed ${login.status}: ${JSON.stringify(login.body)}`);
  }
  const challengeToken = String(login.body['challengeToken'] ?? '');
  if (!challengeToken) throw new Error('login returned no challengeToken');
  const twofa = await call('/api/v1/auth/admin/2fa', {
    challengeToken,
    code: totp(SUPER.secret),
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
    'MEASUREMENT: two identical concurrent credit adjustments both commit (no idempotency key)',
    { timeout: 120_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });

      const body = {
        action: 'credit',
        amountThb: 100,
        note: 'synthetic double-submit probe',
      };
      const results = await Promise.all([
        call(`/api/v1/admin/customers/${f.customerId}`, body, token, 'PATCH'),
        call(`/api/v1/admin/customers/${f.customerId}`, body, token, 'PATCH'),
      ]);

      // Observed today: both succeed. This assertion PINS the current risk so a
      // later change to an idempotent contract makes this test fail and forces
      // the documentation to move with it.
      expect(results.map((r) => r.status)).toEqual([200, 200]);

      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(200);

      const ledger = await prisma.topUpLog.findMany({
        where: { customerId: f.customerId, method: 'admin_credit' },
        select: { amountThb: true },
      });
      expect(ledger).toHaveLength(2);

      // Atomicity still holds: two rows of 100 equal a balance of 200 (no lost
      // update), and the audit trail names each adjustment.
      const audit = await prisma.auditLog.findMany({
        where: { action: 'customer_wallet_adjusted', recordId: f.customerId },
        select: { diffBefore: true, diffAfter: true },
      });
      expect(audit).toHaveLength(2);
      // OBSERVED RISK: each transaction records its OWN increment, so both
      // rows can read a starting balance of 0 (each says 0 → 100) while the
      // customer ends at 200. The balance is atomic (no lost update), but the
      // audit diffs are not a serialized history of the wallet. Interleaving
      // decides whether the second row sees 0 or 100, so only the row-level
      // arithmetic is stable — pin that, and the duplicate itself above.
      const pairs = audit
        .map((a) => ({
          before: Number(
            (a.diffBefore as { walletBalanceThb?: number } | null)?.walletBalanceThb,
          ),
          after: Number((a.diffAfter as { walletBalanceThb?: number } | null)?.walletBalanceThb),
        }))
        .sort((x, y) => x.before - y.before);
      expect(pairs).toHaveLength(2);
      expect(pairs[0]?.before).toBe(0);
      // Only structure is stable here: both rows carry a numeric pair, but
      // their deltas can be 100 or 200 depending on what each transaction saw.
      // That is exactly why the audit diff is not evidence of a single
      // serialized adjustment under concurrency.
      for (const row of pairs) {
        expect(Number.isFinite(row.before)).toBe(true);
        expect(Number.isFinite(row.after)).toBe(true);
      }
      // The ledger is complete even when the audit narrative is not.
      expect(
        [
          ...ledger.map((l) => Number(l.amountThb)),
        ].reduce((sum, n) => sum + n, 0),
      ).toBe(200);
    },
  );

  it(
    'concurrent distinct credit adjustments are not lost: five increments land exactly',
    { timeout: 120_000 },
    async () => {
      const f = await makeFixture({ quantity: 1, stock: 0, availableCodes: 0, wallet: 0 });

      const results = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          call(
            `/api/v1/admin/customers/${f.customerId}`,
            { action: 'credit', amountThb: 10 + i, note: `distinct-${i}` },
            token,
            'PATCH',
          ),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);

      const customer = await prisma.customer.findUniqueOrThrow({
        where: { id: f.customerId },
        select: { walletBalanceThb: true },
      });
      expect(Number(customer.walletBalanceThb)).toBe(10 + 11 + 12 + 13 + 14);
      expect(
        await prisma.topUpLog.count({
          where: { customerId: f.customerId, method: 'admin_credit' },
        }),
      ).toBe(5);
    },
  );
});
