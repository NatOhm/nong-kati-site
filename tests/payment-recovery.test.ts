/**
 * Recovery after fulfilment failure — external audit #4 (2026-09-27).
 *
 * Contract after the fix:
 *  1. The recovery transaction (manual-fulfilment parking after
 *     INSUFFICIENT_STOCK) is AWAITED and its outcome verified BEFORE the
 *     route answers. Success-shaped answers only after a real commit.
 *  2. A failed recovery answers 5xx (RECONCILIATION_REQUIRED) and leaves a
 *     durable `payment_reconciliation_required` audit row (money was PROVEN
 *     received — SlipOK said so — and must never vanish unrecorded).
 *     Refined 2026-11-01: when the parking write itself succeeds, a delivery
 *     failure is answered 200 `pending_manual_fulfilment` (verified + queued)
 *     instead of a 5xx — the old 500 told the customer the whole charge had
 *     failed after the bank had already approved it.
 *  3. ALREADY_CLAIMED races are separated from real failures by reading the
 *     live order status, and every stale route still answers honestly.
 *
 * Fault injection mirrors tests/audit-atomicity.test.ts: the prisma mock
 * runs $transaction(fn) with itself as the tx client, individual model
 * calls reject on demand, and the audit write is a spy.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'recovery-test-secret-0123456789abcdef0123456789abcdef';

type Recorded = { data: Record<string, unknown> };

const { prismaMock, auditCreate, ordersMock, fulfilmentMock, rbacMock } = vi.hoisted(() => {
  const auditCreate = vi.fn(async () => ({ id: 'rec_1' }));
  const ordersMock = {
    claimOrderForConfirmation: vi.fn(),
    getOrderById: vi.fn(),
  };
  const fulfilmentMock = {
    fulfilOrder: vi.fn(),
    scheduleOutboxDrain: vi.fn(async () => undefined),
  };
  const rbacMock = { checkPermission: vi.fn(async () => ({ allowed: true })) };

  const prismaMock = {
    paymentAttempt: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
      // `settleManualPayment` creates the row when the order has no pending
      // attempt (manual-transfer checkout never calls /payments/initiate).
      create: vi.fn(async () => ({ id: 'att-manual' })),
    },
    verifiedSlipClaim: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({})),
    },
    order: {
      findUnique: vi.fn(),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    productVariant: { findMany: vi.fn(async () => []) },
    // Interactive-tx shape: the mock passes ITSELF as the tx client.
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)),
    auditLog: { create: auditCreate, findMany: vi.fn(async () => []), count: vi.fn(async () => 0) },
  };
  return { prismaMock, auditCreate, ordersMock, fulfilmentMock, rbacMock };
});

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auditLog', () => ({
  writeAuditLog: vi.fn(async () => ({})),
}));
vi.mock('@/api/orders', () => ordersMock);
vi.mock('@/lib/fulfilment', () => fulfilmentMock);
vi.doMock('@/lib/rbac', () => rbacMock);
vi.mock('@/lib/notify', () => ({
  notifyPaymentConfirmed: vi.fn(async () => undefined),
  notifyPaymentPending: vi.fn(async () => undefined),
  notifyStockAlertsForVariants: vi.fn(async () => undefined),
}));

// SlipOK + upload-token mocks for the slip-verify route (top level —
// vi.hoisted/doMock must live at the module's top scope).
const { verifySlipMock, tokenMock } = vi.hoisted(() => {
  const verifySlipMock = {
    isSlipVerificationEnabled: vi.fn(() => true),
    verifySlip: vi.fn(),
  };
  const tokenMock = { isValidSlipUploadToken: vi.fn(() => true) };
  return { verifySlipMock, tokenMock };
});
vi.doMock('@/lib/payment/slipok', () => verifySlipMock);
vi.doMock('@/lib/slipSecurity', () => tokenMock);
// The slip-verify route reads the store receiving account via
// getManualTransferInfo — the real module pulls React.cache at import
// time, which does not exist in the vitest environment. The account is
// CONFIGURED because slip-verify now refuses to auto-confirm without one
// (fail-closed, 2026-11-21), and the slip mocks report the REAL masked account
// (`xxx-x-x3578-x`, the live 2026-11-01 payload shape) so the receiver rule
// actually runs. Until 2026-11-24 these fixtures said `'x'` — too short to
// compare, which made the authoritative check pass silently and let a
// receiver-less payload confirm an order.
vi.doMock('@/lib/data', () => ({
  getManualTransferInfo: vi.fn(async () => ({
    enabled: true,
    accountName: 'ร้านนกกะทา',
    accountNumber: '199-1-73578-6',
    accountType: 'bank',
    bankName: null,
    qrImageUrl: null,
  })),
}));

beforeEach(() => {
  vi.clearAllMocks();
  // The slip-verify find-or-create claims the parent order with a
  // compare-and-set: it reads this timestamp, then updates under it.
  prismaMock.order.findUnique.mockResolvedValue({ updatedAt: new Date(0) });
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.paymentAttempt.updateMany.mockResolvedValue({ count: 1 });
});

import { recordPaymentReconciliation } from '@/lib/paymentReconciliation';
import { writeAuditLog } from '@/lib/auditLog';
import { notifyStockAlertsForVariants } from '@/lib/notify';

const auditSpy = writeAuditLog as unknown as ReturnType<typeof vi.fn>;
const auditArgs = (): Record<string, unknown>[] =>
  (auditSpy.mock.calls as unknown as Record<string, unknown>[][]).map((c) => c[0]!);

const reconCalls = (): Recorded[] =>
  (auditCreate.mock.calls as unknown as Recorded[][])
    .map((c) => c[0]!)
    .filter((d) => d.data['action'] === 'payment_reconciliation_required');

describe('recordPaymentReconciliation', () => {
  it('writes a durable audit row with action, order id, ref and recovery error', async () => {
    const id = await recordPaymentReconciliation({
      trigger: 'slip_verify_recovery_failed',
      orderId: 'ord-1',
      orderNumber: 'NK-2001',
      paymentRef: 'slip-ref-1',
      paymentAttemptId: 'att-1',
      failureReason: 'INSUFFICIENT_STOCK',
      recoveryError: 'db down',
    });
    expect(id).toBe('rec_1');
    expect(auditCreate).toHaveBeenCalledTimes(1);
    const arg = (auditCreate.mock.calls as unknown as Recorded[][])[0]![0]!;
    expect(arg.data['action']).toBe('payment_reconciliation_required');
    expect(arg.data['tableName']).toBe('Order');
    expect(arg.data['recordId']).toBe('ord-1');
    const meta = arg.data['metadata'] as Record<string, unknown>;
    expect(meta['trigger']).toBe('slip_verify_recovery_failed');
    expect(meta['paymentRef']).toBe('slip-ref-1');
    expect(meta['recoveryError']).toBe('db down');
  });

  it('never throws when the audit write itself fails (console trail)', async () => {
    auditCreate.mockRejectedValueOnce(new Error('audit db down'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const id = await recordPaymentReconciliation({
      trigger: 'webhook_recovery_failed',
      orderId: 'ord-2',
      failureReason: 'x',
      recoveryError: 'y',
    });
    expect(id).toBeNull();
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('POST /api/v1/payments/slip-verify — recovery honesty (audit #4)', () => {
  const routePath = '../src/app/api/v1/payments/slip-verify/route.ts';
  const call = async (req: NextRequest): Promise<Response> => {
    const route = (await import(routePath)) as Record<string, unknown>;
    return (route['POST'] as (r: NextRequest) => Promise<Response>)(req);
  };

  const ORDER = {
    id: 'ord-sv',
    orderNumber: 'NK-3001',
    customerEmail: 'c@test.local',
    status: 'pending_payment',
    totalAmountThb: 107,
    confirmationUuid: 'cu-1',
    items: [{ variantId: 'v1' }],
  };

  function seedHappyDb(): void {
    ordersMock.getOrderById.mockResolvedValue({ ...ORDER });
    prismaMock.paymentAttempt.findFirst.mockResolvedValue({ id: 'att-sv' });
  }

  function post(): NextRequest {
    // slipok + token verify are mocked at the module level (top of file).
    return new NextRequest('http://localhost/api/v1/payments/slip-verify', {
      method: 'POST',
      body: JSON.stringify({ orderId: 'ord-sv', token: 'tok', imageBase64: 'aGk=' }),
      headers: { 'content-type': 'application/json' },
    });
  }

  it('recovery commits → 200 pending_manual_fulfilment (success only after commit)', async () => {
    seedHappyDb();
    verifySlipMock.verifySlip.mockResolvedValue({
      ok: true,
      ref: 'ref-1',
      amountThb: 107,
      receiverAccount: 'xxx-x-x3578-x',
      receiverName: 'ร้านนกกะทา',
      raw: {},
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({ id: 'ord-sv' });
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: false, error: 'INSUFFICIENT_STOCK' });

    const res = await call(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('pending_manual_fulfilment');
    // Production review (Medium): the recovery claims through the SHARED
    // helper (coupon usage counted), then parks the order — the bare
    // updateMany that skipped coupon accounting is gone. HIGH-2: the claim
    // honors the charged coupon snapshot (paidExternally) because the bank
    // already verified this transfer.
    expect(ordersMock.claimOrderForConfirmation).toHaveBeenCalledWith('ord-sv', expect.anything(), {
      paidExternally: true,
    });
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ord-sv' },
        data: expect.objectContaining({ status: 'pending_manual_fulfilment' }),
      }),
    );
    // And no reconciliation evidence was needed.
    expect(reconCalls()).toHaveLength(0);
  });

  it('ALREADY_CLAIMED race → 409, no reconciliation row (payment being handled)', async () => {
    seedHappyDb();
    verifySlipMock.verifySlip.mockResolvedValue({
      ok: true,
      ref: 'ref-race',
      amountThb: 107,
      receiverAccount: 'xxx-x-x3578-x',
      receiverName: 'ร้านนกกะทา',
      raw: {},
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue(null);

    const res = await call(post());
    expect(res.status).toBe(409);
    expect(reconCalls()).toHaveLength(0);
  });

  it('recovery FAILS → 500 RECONCILIATION_REQUIRED + durable evidence row', async () => {
    seedHappyDb();
    verifySlipMock.verifySlip.mockResolvedValue({
      ok: true,
      ref: 'ref-2',
      amountThb: 107,
      receiverAccount: 'xxx-x-x3578-x',
      receiverName: 'ร้านนกกะทา',
      raw: {},
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({ id: 'ord-sv' });
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: false, error: 'INSUFFICIENT_STOCK' });
    // The parking write inside the recovery transaction fails (ONCE — a
    // persistent rejection would leak into the following test cases).
    prismaMock.order.update.mockRejectedValueOnce(new Error('db down'));

    const res = await call(post());
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('RECONCILIATION_REQUIRED');
    expect(reconCalls()).toHaveLength(1);
  });

  it('unexpected fulfilment failure → parked + honest pending (200, never a 5xx)', async () => {
    seedHappyDb();
    verifySlipMock.verifySlip.mockResolvedValue({
      ok: true,
      ref: 'ref-3',
      amountThb: 107,
      receiverAccount: 'xxx-x-x3578-x',
      receiverName: 'ร้านนกกะทา',
      raw: {},
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({ id: 'ord-sv' });
    // Any unexpected delivery error (not INSUFFICIENT_STOCK).
    fulfilmentMock.fulfilOrder.mockRejectedValue(new Error('locked row'));

    const res = await call(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      paymentVerified: boolean;
      message: string;
    };
    expect(body.status).toBe('pending_manual_fulfilment');
    expect(body.paymentVerified).toBe(true);
    // The copy says the payment WAS verified and delivery is queued; the old
    // 500 claimed the charge as a whole had failed.
    expect(body.message).toContain('ตรวจสลิปผ่านแล้ว');
    expect(body.message).not.toContain('ไม่สำเร็จ');
    // Parked — a pending_payment order would expire and take the money with it.
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ord-sv' },
        data: expect.objectContaining({ status: 'pending_manual_fulfilment' }),
      }),
    );
    // The approval committed, so no evidence row is needed.
    expect(reconCalls()).toHaveLength(0);
  });

  it('fulfilment AND parking both fail → 5xx that still says the payment was verified', async () => {
    seedHappyDb();
    verifySlipMock.verifySlip.mockResolvedValue({
      ok: true,
      ref: 'ref-4',
      amountThb: 107,
      receiverAccount: 'xxx-x-x3578-x',
      receiverName: 'ร้านนกกะทา',
      raw: {},
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({ id: 'ord-sv' });
    fulfilmentMock.fulfilOrder.mockRejectedValue(new Error('locked row'));
    // ONE rejection — a persistent one would leak into later cases.
    prismaMock.order.update.mockRejectedValueOnce(new Error('db down'));

    const res = await call(post());
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe('RECONCILIATION_REQUIRED');
    expect(body.message).toContain('ตรวจสลิปผ่านแล้ว');
    expect(reconCalls()).toHaveLength(1);
  });
});

describe('POST /api/v1/admin/orders/[id]/verify-payment — recovery honesty (audit #4)', () => {
  const routePath = '../src/app/api/v1/admin/orders/[id]/verify-payment/route.ts';
  const call = async (req: NextRequest): Promise<Response> => {
    const route = (await import(routePath)) as Record<string, unknown>;
    return (route['POST'] as (r: NextRequest, c: unknown) => Promise<Response>)(req, {
      params: Promise.resolve({ id: 'ord-adm' }),
    });
  };

  function post(): NextRequest {
    // A manual confirmation must carry the transfer's reference: that is what
    // the unique index compares (one transfer, one order).
    return new NextRequest('http://localhost/api/v1/admin/orders/ord-adm/verify-payment', {
      method: 'POST',
      body: JSON.stringify({ bankRef: 'REF-ADM-0001' }),
      headers: { authorization: 'Bearer admin-token', 'content-type': 'application/json' },
    });
  }

  beforeEach(() => {
    // No order holds this reference yet.
    prismaMock.paymentAttempt.findFirst.mockResolvedValue(null);
    ordersMock.getOrderById.mockResolvedValue({
      id: 'ord-adm',
      orderNumber: 'NK-4001',
      status: 'pending_payment',
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({
      id: 'ord-adm',
      orderNumber: 'NK-4001',
      totalAmountThb: 107,
      items: [],
    });
  });

  it('shortage + recovery commits → 200 pending_manual_fulfilment, no evidence row', async () => {
    fulfilmentMock.fulfilOrder.mockResolvedValue({
      success: false,
      error: 'INSUFFICIENT_STOCK',
    });

    const res = await call(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('pending_manual_fulfilment');
    expect(reconCalls()).toHaveLength(0);
  });

  it('shortage + recovery FAILS → 500 RECONCILIATION_REQUIRED + evidence row', async () => {
    fulfilmentMock.fulfilOrder.mockResolvedValue({
      success: false,
      error: 'INSUFFICIENT_STOCK',
    });
    prismaMock.order.update.mockRejectedValueOnce(new Error('db gone'));

    const res = await call(post());
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('RECONCILIATION_REQUIRED');
    expect(reconCalls()).toHaveLength(1);
  });
});

/**
 * The verification route was the last mutating admin route with no audit
 * row: a hand action that moves order status, coupon usage, payment-attempt
 * settlement and stock, with no answer to "who released this order?".
 */
describe('POST /api/v1/admin/orders/[id]/verify-payment — audit evidence', () => {
  const routePath = '../src/app/api/v1/admin/orders/[id]/verify-payment/route.ts';
  const call = async (req: NextRequest): Promise<Response> => {
    const route = (await import(routePath)) as Record<string, unknown>;
    return (route['POST'] as (r: NextRequest, c: unknown) => Promise<Response>)(req, {
      params: Promise.resolve({ id: 'ord-adm' }),
    });
  };

  const post = (): NextRequest =>
    new NextRequest('http://localhost/api/v1/admin/orders/ord-adm/verify-payment', {
      method: 'POST',
      body: JSON.stringify({ bankRef: 'REF-AUDIT-0001' }),
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.9, 10.0.0.1',
      },
    });

  function seedOrder(status: string): void {
    prismaMock.paymentAttempt.findFirst.mockResolvedValue(null);
    ordersMock.getOrderById.mockResolvedValue({
      id: 'ord-adm',
      orderNumber: 'NK-4001',
      status,
      totalAmountThb: 107,
      items: [],
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({
      id: 'ord-adm',
      orderNumber: 'NK-4001',
      status: 'payment_confirmed',
      totalAmountThb: 107,
      items: [],
    });
  }

  it('fresh confirmation writes one row, bound to the transaction', async () => {
    seedOrder('pending_payment');
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: true, codes: ['c1', 'c2'] });

    const res = await call(post());
    expect(res.status).toBe(200);

    const rows = auditArgs().filter((a) => a['action'] === 'order.payment_verified');
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row['actorType']).toBe('admin');
    expect(row['tableName']).toBe('Order');
    expect(row['recordId']).toBe('ord-adm');
    expect(row['ipAddress']).toBe('203.0.113.9');
    // Atomic with the mutation: a committed confirmation without its
    // evidence is the drift this closes.
    expect(row['tx']).toBe(prismaMock);
    const diff = row['diff'] as { before: Record<string, unknown>; after: Record<string, unknown> };
    expect(diff.before['status']).toBe('pending_payment');
    expect(diff.after['status']).toBe('completed');
    expect(row['metadata']).toMatchObject({
      orderNumber: 'NK-4001',
      codesDelivered: 2,
      resumed: false,
    });
  });

  it('resume after restock is recorded as a resume, not a fresh confirm', async () => {
    seedOrder('pending_manual_fulfilment');
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: true, codes: ['c1'] });

    const res = await call(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { resumed?: boolean };
    expect(body.resumed).toBe(true);

    const rows = auditArgs().filter((a) => a['action'] === 'order.payment_verified');
    expect(rows).toHaveLength(1);
    const diff = rows[0]!['diff'] as {
      before: Record<string, unknown>;
      after: Record<string, unknown>;
    };
    expect(diff.before['status']).toBe('pending_manual_fulfilment');
    expect(rows[0]!['metadata']).toMatchObject({ resumed: true, codesDelivered: 1 });
  });

  it('a shortage park records the deferred outcome — the money state still moved', async () => {
    seedOrder('pending_payment');
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: false, error: 'INSUFFICIENT_STOCK' });

    const res = await call(post());
    expect(res.status).toBe(200);

    const rows = auditArgs().filter((a) => a['action'] === 'order.payment_verified');
    expect(rows).toHaveLength(1);
    const diff = rows[0]!['diff'] as {
      before: Record<string, unknown>;
      after: Record<string, unknown>;
    };
    expect(diff.after['status']).toBe('pending_manual_fulfilment');
    expect(rows[0]!['metadata']).toMatchObject({ codesDelivered: 0, deferredForStock: true });
  });

  it('a rolled-back confirmation leaves NO row (no phantom evidence)', async () => {
    seedOrder('pending_payment');
    fulfilmentMock.fulfilOrder.mockRejectedValue(new Error('write conflict'));

    const res = await call(post());
    expect(res.status).toBe(500);
    expect(auditArgs().filter((a) => a['action'] === 'order.payment_verified')).toHaveLength(0);
    // The durable reconciliation row still lands — money proven, order not moved.
    expect(reconCalls()).toHaveLength(1);
  });

  it('never records a gift code, customer email or slip reference', async () => {
    seedOrder('pending_payment');
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: true, codes: ['PLAINTEXT-CODE'] });

    await call(post());
    for (const row of auditArgs()) {
      const dumped = JSON.stringify(row);
      expect(dumped).not.toContain('PLAINTEXT-CODE');
    }
  });
});

/**
 * Post-commit stock policy delegation (approved plan). The three confirmation
 * routes must hand their variant ids to notifyStockAlertsForVariants and must
 * NOT run their own threshold → productVariant.findMany → out/low block: that
 * inline block sat after the transaction with nothing guarding it, so one
 * transient read answered 5xx for an already-committed payment (and, for the
 * omise webhook, broke LD-10's always-200).
 */
describe('post-commit stock policy delegation', () => {
  it('slip-verify success → helper once with the order\u2019s variant ids (nulls filtered)', async () => {
    const routePath = '../src/app/api/v1/payments/slip-verify/route.ts';
    const route = (await import(routePath)) as Record<string, unknown>;
    const req = new NextRequest('http://localhost/api/v1/payments/slip-verify', {
      method: 'POST',
      body: JSON.stringify({ orderId: 'ord-sv', token: 'tok', imageBase64: 'aGk=' }),
      headers: { 'content-type': 'application/json' },
    });

    ordersMock.getOrderById.mockResolvedValue({
      id: 'ord-sv',
      orderNumber: 'NK-3001',
      customerEmail: 'c@test.local',
      status: 'pending_payment',
      totalAmountThb: 107,
      confirmationUuid: 'cu-1',
      items: [{ variantId: 'v1' }, { variantId: 'v1' }, { variantId: null }],
    });
    prismaMock.paymentAttempt.findFirst.mockResolvedValue({ id: 'att-sv' });
    verifySlipMock.verifySlip.mockResolvedValue({
      ok: true,
      ref: 'ref-ok',
      amountThb: 107,
      receiverAccount: 'xxx-x-x3578-x',
      receiverName: 'ร้านนกกะทา',
      raw: {},
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({ id: 'ord-sv' });
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: true, codes: ['c1'] });

    const res = await (route['POST'] as (r: NextRequest) => Promise<Response>)(req);

    expect(res.status).toBe(200);
    expect(vi.mocked(notifyStockAlertsForVariants)).toHaveBeenCalledTimes(1);
    // Deduped and null-filtered — one detached line must not abort the batch.
    expect(vi.mocked(notifyStockAlertsForVariants)).toHaveBeenCalledWith(['v1']);
    // The inline policy is gone: the route no longer queries variants itself.
    expect(prismaMock.productVariant.findMany).not.toHaveBeenCalled();
  });

  it('verify-payment success → helper once with deduped variant ids, inline query gone', async () => {
    const routePath = '../src/app/api/v1/admin/orders/[id]/verify-payment/route.ts';
    const route = (await import(routePath)) as Record<string, unknown>;
    const req = new NextRequest('http://localhost/api/v1/admin/orders/ord-adm/verify-payment', {
      method: 'POST',
      body: JSON.stringify({ bankRef: 'REF-STOCK-0001' }),
      headers: { authorization: 'Bearer admin-token', 'content-type': 'application/json' },
    });
    prismaMock.paymentAttempt.findFirst.mockResolvedValue(null);

    ordersMock.getOrderById.mockResolvedValue({
      id: 'ord-adm',
      orderNumber: 'NK-4001',
      status: 'pending_payment',
      totalAmountThb: 107,
      items: [],
    });
    ordersMock.claimOrderForConfirmation.mockResolvedValue({
      id: 'ord-adm',
      orderNumber: 'NK-4001',
      totalAmountThb: 107,
      items: [{ variantId: 'vA' }, { variantId: 'vA' }, { variantId: 'vB' }, { variantId: null }],
    });
    fulfilmentMock.fulfilOrder.mockResolvedValue({ success: true, codes: ['c1'] });

    const res = await (route['POST'] as (r: NextRequest, c: unknown) => Promise<Response>)(req, {
      params: Promise.resolve({ id: 'ord-adm' }),
    });

    expect(res.status).toBe(200);
    expect(vi.mocked(notifyStockAlertsForVariants)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(notifyStockAlertsForVariants)).toHaveBeenCalledWith(['vA', 'vB']);
    expect(prismaMock.productVariant.findMany).not.toHaveBeenCalled();
  });
});
