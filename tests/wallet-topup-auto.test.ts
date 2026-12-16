/**
 * Mandatory-slip bank-transfer top-up + automatic slip verification.
 *
 * The client requires a mandatory slip, automatic provider verification and
 * automatic wallet credit without routine admin approval. These tests drive
 * the real route with the real receiver/timestamp policy and pin:
 *  - missing / invalid / oversized slips are rejected before any row or credit;
 *  - a verified eligible slip credits the wallet exactly once (claim + status
 *    CAS + balance increment in one transaction) and notifies the customer;
 *  - every uncertain or failed verification parks the row for manual review
 *    and never moves money;
 *  - duplicate references, provider timeout, wallet write failure and email
 *    delivery failure cannot cause a double credit or undo a committed credit.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => {
  const prisma = {
    topUpLog: {
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    customer: { update: vi.fn() },
    verifiedSlipClaim: { findUnique: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  };
  const auth = { getCustomerFromToken: vi.fn() };
  const data = { getManualTransferInfo: vi.fn() };
  const slip2go = { isSlip2GoEnabled: vi.fn(), verifySlip2Go: vi.fn() };
  const slipok = { isSlipVerificationEnabled: vi.fn(), verifySlip: vi.fn() };
  const slipStore = { writeSlip: vi.fn(), sniffSlipMime: vi.fn(() => 'image/png') };
  const slipSecurity = {
    mintSlipStorageKey: vi.fn(() => 'slip:key123'),
    slipImageRoute: vi.fn(() => '/api/v1/payments/slip-download/key123'),
  };
  const notify = { notifyTopUp: vi.fn(async () => undefined) };
  const email = { sendEmail: vi.fn() };
  const audit = { writeAuditLog: vi.fn(async () => undefined) };
  return { prisma, auth, data, slip2go, slipok, slipStore, slipSecurity, notify, email, audit };
});

vi.mock('@/lib/db', () => ({ prisma: h.prisma }));
vi.mock('@/api/customerAuth', () => h.auth);
vi.mock('@/lib/data', () => h.data);
vi.mock('@/lib/payment/slip2go', () => h.slip2go);
vi.mock('@/lib/payment/slipok', () => h.slipok);
vi.mock('@/lib/slipStore', () => h.slipStore);
vi.mock('@/lib/slipSecurity', () => h.slipSecurity);
vi.mock('@/lib/imageStore', () => ({
  decodeDataUrl: (url: string) => ({ bytes: Buffer.from(url.split(',')[1] ?? '', 'base64') }),
}));
vi.mock('@/lib/notify', () => h.notify);
vi.mock('@/lib/email/resend', () => h.email);
vi.mock('@/lib/auditLog', () => h.audit);

import { POST } from '@/app/api/v1/wallet/topups/route';

const MANUAL_READY = {
  enabled: true,
  autoTopupEnabled: true,
  accountName: 'กนกนาถ โรจนวุฒิ',
  accountNumber: '199-1-73578-6',
  accountType: 'bank' as const,
  bankName: 'กสิกรไทย',
  qrImageUrl: null,
};

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function slipFile(type = 'image/png'): File {
  return new File([PNG], 'slip.png', { type });
}

function request(opts: { amount?: string; slip?: File | null; note?: string }): NextRequest {
  const form = new FormData();
  form.set('amountThb', opts.amount ?? '100');
  if (opts.note) form.set('note', opts.note);
  if (opts.slip !== null) form.set('slip', opts.slip ?? slipFile());
  return new NextRequest('http://localhost/api/v1/wallet/topups', {
    method: 'POST',
    body: form,
    headers: { cookie: 'nk_session=token' },
  });
}

async function post(opts: Parameters<typeof request>[0] = {}): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const res = await POST(request(opts));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

function verified(ref = 'REF-123', over: Record<string, unknown> = {}) {
  return {
    ok: true as const,
    ref,
    amountThb: 100,
    receiverAccount: '199-1-xxx786',
    receiverName: 'กนกนาถ โรจนวุฒิ',
    transferAt: null,
    raw: {},
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.getCustomerFromToken.mockResolvedValue({
    id: 'cust-1',
    email: 'customer@example.test',
  });
  h.data.getManualTransferInfo.mockResolvedValue(MANUAL_READY);
  h.slip2go.isSlip2GoEnabled.mockReturnValue(true);
  h.slipok.isSlipVerificationEnabled.mockReturnValue(false);
  h.slip2go.verifySlip2Go.mockResolvedValue(verified());
  h.prisma.topUpLog.count.mockResolvedValue(0);
  h.prisma.topUpLog.create.mockResolvedValue({
    id: 'tl-1',
    amountThb: 100,
    status: 'pending',
    createdAt: new Date('2026-12-16T03:00:00.000Z'),
  });
  h.prisma.topUpLog.update.mockResolvedValue({});
  h.prisma.topUpLog.updateMany.mockResolvedValue({ count: 1 });
  h.prisma.customer.update.mockResolvedValue({ walletBalanceThb: '200.00' });
  h.prisma.verifiedSlipClaim.findUnique.mockResolvedValue(null);
  h.prisma.verifiedSlipClaim.create.mockResolvedValue({});
  h.prisma.$transaction.mockImplementation(async (fn: (tx: typeof h.prisma) => unknown) =>
    fn(h.prisma),
  );
  h.email.sendEmail.mockResolvedValue({ success: true, messageId: 'mail-1' });
});

describe('mandatory slip validation', () => {
  it('rejects a missing slip with SLIP_REQUIRED before any row or provider call', async () => {
    const { status, body } = await post({ slip: null });
    expect(status).toBe(400);
    expect(body['error']).toBe('SLIP_REQUIRED');
    expect(h.prisma.topUpLog.create).not.toHaveBeenCalled();
    expect(h.slip2go.verifySlip2Go).not.toHaveBeenCalled();
  });

  it('rejects an unsupported file type', async () => {
    const { status, body } = await post({ slip: slipFile('application/pdf') });
    expect(status).toBe(415);
    expect(body['error']).toBe('UNSUPPORTED_TYPE');
    expect(h.prisma.topUpLog.create).not.toHaveBeenCalled();
  });

  it('rejects content that does not match the declared image type', async () => {
    const bad = new File(['not a png'], 'slip.png', { type: 'image/png' });
    const { status, body } = await post({ slip: bad });
    expect(status).toBe(400);
    expect(body['error']).toBe('CONTENT_MISMATCH');
    expect(h.prisma.topUpLog.create).not.toHaveBeenCalled();
  });

  it('rejects a file larger than 5 MB', async () => {
    const big = new File([Buffer.alloc(5 * 1024 * 1024 + 1)], 'slip.png', { type: 'image/png' });
    const { status, body } = await post({ slip: big });
    expect(status).toBe(413);
    expect(body['error']).toBe('FILE_TOO_LARGE');
    expect(h.prisma.topUpLog.create).not.toHaveBeenCalled();
  });
});

describe('automatic verification and credit', () => {
  it('credits the wallet once for a genuine eligible transfer and notifies the customer', async () => {
    const { status, body } = await post({ slip: slipFile(), amount: '100' });

    expect(status).toBe(201);
    expect(body['credited']).toBe(true);
    expect(body['state']).toBe('credited');
    expect(body['emailed']).toBe(true);
    expect(body['balanceThb']).toBe(200);
    expect(h.slip2go.verifySlip2Go).toHaveBeenCalledWith(
      expect.objectContaining({ expectedAmountThb: 100, expectedReceiverDigits: '1991735786' }),
    );
    // Evidence recorded before the money transaction.
    expect(h.prisma.topUpLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slipVerifiedRef: 'REF-123' }),
      }),
    );
    // Atomic credit: status CAS + balance increment + audit in one tx.
    expect(h.prisma.topUpLog.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'tl-1', status: 'pending' } }),
    );
    expect(h.prisma.customer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cust-1' },
        data: { walletBalanceThb: { increment: 100 } },
      }),
    );
    expect(h.audit.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'customer_topup_auto_approved' }),
    );
    expect(h.notify.notifyTopUp).toHaveBeenCalledTimes(1);
    expect(h.email.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'customer@example.test' }),
    );
  });

  it('parks the slip for manual review when automatic credit is disabled', async () => {
    h.data.getManualTransferInfo.mockResolvedValue({ ...MANUAL_READY, autoTopupEnabled: false });
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(false);
    expect(body['state']).toBe('manual_review');
    expect(h.slip2go.verifySlip2Go).not.toHaveBeenCalled();
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
  });

  it('does not credit when the provider reports an amount mismatch', async () => {
    h.slip2go.verifySlip2Go.mockResolvedValue({ ok: false, code: 'AMOUNT_MISMATCH' });
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(false);
    expect(body['message']).toContain('ยอดโอนในสลิปไม่ตรง');
    expect(h.prisma.topUpLog.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ failureReason: 'AMOUNT_MISMATCH' }) }),
    );
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
    expect(h.email.sendEmail).not.toHaveBeenCalled();
  });

  it('does not credit a slip paid to a different recipient', async () => {
    h.slip2go.verifySlip2Go.mockResolvedValue(
      verified('REF-WRONG', { receiverAccount: '999-x-x0001-x', receiverName: 'คนอื่น' }),
    );
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(false);
    expect(body['message']).toContain('บัญชีผู้รับในสลิปไม่ตรง');
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
  });

  it('parks a stale or future-dated slip', async () => {
    h.slip2go.verifySlip2Go.mockResolvedValue(
      verified('REF-OLD', { raw: { dateTime: '01/01/2020 10:00' } }),
    );
    const stale = await post();
    expect(stale.body['credited']).toBe(false);
    expect(stale.body['message']).toContain('เวลาบนสลิปเก่าเกินช่วง');
    expect(h.prisma.customer.update).not.toHaveBeenCalled();

    h.slip2go.verifySlip2Go.mockResolvedValue(
      verified('REF-FUTURE', { raw: { dateTime: '01/01/2099 10:00' } }),
    );
    const future = await post();
    expect(future.body['credited']).toBe(false);
    expect(future.body['message']).toContain('เวลาบนสลิปผิดปกติ');
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
  });

  it('does not credit when the provider times out or rejects the slip', async () => {
    h.slip2go.verifySlip2Go.mockResolvedValue({
      ok: false,
      code: 'UPSTREAM_ERROR',
      detail: 'network',
    });
    const timeout = await post();
    expect(timeout.body['credited']).toBe(false);
    expect(h.prisma.customer.update).not.toHaveBeenCalled();

    h.slip2go.verifySlip2Go.mockResolvedValue({ ok: false, code: 'INVALID_SLIP' });
    const rejected = await post();
    expect(rejected.body['credited']).toBe(false);
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
  });

  it('refuses a duplicate transaction reference without crediting', async () => {
    h.prisma.verifiedSlipClaim.findUnique.mockResolvedValue({
      workflow: 'order',
      refId: 'ord-other',
    });
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(false);
    expect(body['state']).toBe('duplicate');
    expect(h.prisma.topUpLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failureReason: 'DUPLICATE_REF:REF-123' }),
      }),
    );
    expect(h.prisma.topUpLog.updateMany).not.toHaveBeenCalled();
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
  });

  it('refuses a provider-unique duplicate reference without crediting', async () => {
    h.prisma.topUpLog.update.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }));
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(false);
    expect(body['state']).toBe('duplicate');
    expect(h.prisma.customer.update).not.toHaveBeenCalled();
  });

  it('rolls back and parks the slip when the wallet update fails', async () => {
    h.prisma.customer.update.mockRejectedValueOnce(new Error('db down'));
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(false);
    expect(body['message']).toContain('บันทึกเครดิตไม่สำเร็จ');
    expect(h.prisma.customer.update).toHaveBeenCalledTimes(1);
    expect(h.email.sendEmail).not.toHaveBeenCalled();
  });

  it('keeps a committed credit when customer email delivery fails', async () => {
    h.email.sendEmail.mockResolvedValue({ success: false, error: 'provider down' });
    const { status, body } = await post();
    expect(status).toBe(201);
    expect(body['credited']).toBe(true);
    expect(body['emailed']).toBe(false);
    expect(h.prisma.customer.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'cust-1' } }),
    );
  });

  it('credits only once when the same bank reference is submitted twice', async () => {
    const first = await post();
    expect(first.body['credited']).toBe(true);
    // The second submission is refused by the global claim.
    h.prisma.verifiedSlipClaim.findUnique.mockResolvedValue({
      workflow: 'topup',
      refId: 'tl-1',
    });
    // Model a new row id for the second attempt.
    h.prisma.topUpLog.create.mockResolvedValueOnce({
      id: 'tl-2',
      amountThb: 100,
      status: 'pending',
      createdAt: new Date(),
    });
    // Idempotent re-claim with the same workflow+refId only applies to tl-1;
    // a different row id is a conflict:
    h.prisma.verifiedSlipClaim.findUnique.mockResolvedValue({
      workflow: 'topup',
      refId: 'tl-1',
    });
    const second = await post();
    expect(second.body['credited']).toBe(false);
    expect(second.body['state']).toBe('duplicate');
    expect(h.prisma.customer.update).toHaveBeenCalledTimes(1);
  });
});
