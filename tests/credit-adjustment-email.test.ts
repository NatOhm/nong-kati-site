/**
 * Credit adjustments reach the customer's inbox (client ask 2026-11-05:
 * "มีประวัติไว้ในเมลก็สะดวก").
 *
 * The admin "ปรับเครดิต" action used to change a balance, write the ledger row
 * and ping the ops channel — the customer themselves learned about it only by
 * opening กระเป๋าเงิน. This drives the real PATCH route and pins:
 *   E1  a credit is emailed to the customer, with the signed amount and balance,
 *   E2  a deduction is emailed too (that is the row people dispute later),
 *   E3  a mail outage does not fail or undo the adjustment — the response says
 *       `emailed: false` so the admin UI can stop claiming it was sent,
 *   E4  a rejected adjustment (insufficient balance) sends nothing.
 *   E5  a submission without a key is refused before any money moves,
 *   E6  a replay of a committed submission sends nothing a second time.
 *
 * Since Phase 07-1 the route is also idempotent, so every call carries the key
 * one confirmed submission owns.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'credit-email-test-secret-0123456789abcdef0123456789abc';

const { prismaMock, notifyMock, emailMock } = vi.hoisted(() => ({
  prismaMock: {
    adminUser: { findUnique: vi.fn() },
    customer: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    topUpLog: { create: vi.fn(), findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
  notifyMock: { notifyTopUp: vi.fn() },
  emailMock: { sendEmail: vi.fn() },
}));

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auditLog', () => ({ writeAuditLog: vi.fn() }));
vi.mock('@/lib/notify', () => notifyMock);
vi.mock('@/lib/email/resend', () => emailMock);

import { issueAdminJwt } from '@/lib/jwt';
import { ROLE_PERMISSIONS } from '@/types/auth';
import { creditAdjustmentFingerprint } from '@/api/adminCustomers';

const CUSTOMER = {
  id: 'cust-1',
  email: 'somchai.prasert@gmail.com',
  walletBalanceThb: '620.50',
};

const token = (): Promise<string> =>
  issueAdminJwt('admin-super_admin', 'super_admin@test.local', 'super_admin', [
    ...ROLE_PERMISSIONS['super_admin'],
  ]);

let keySeed = 0;
function newKey(): string {
  keySeed += 1;
  return `credit-email-test-${keySeed}-${Date.now()}`;
}

async function patchCredit(
  amountThb: number,
  note?: string,
  idempotencyKey: string | null = newKey(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  const mod = (await import('../src/app/api/v1/admin/customers/[id]/route')) as Record<
    string,
    unknown
  >;
  const handler = mod['PATCH'] as (
    r: NextRequest,
    c: { params: Promise<{ id: string }> },
  ) => Promise<Response>;
  const req = new NextRequest('http://localhost/api/v1/admin/customers/cust-1', {
    method: 'PATCH',
    headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'credit',
      amountThb,
      ...(note ? { note } : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    }),
  });
  const res = await handler(req, { params: Promise.resolve({ id: 'cust-1' }) });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.adminUser.findUnique.mockResolvedValue({
    role: 'super_admin',
    status: 'active',
    sessionsInvalidBefore: null,
    mustChangePassword: false,
  });
  prismaMock.customer.findUnique.mockResolvedValue(CUSTOMER);
  prismaMock.customer.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.customer.update.mockResolvedValue({});
  // The transaction locks the wallet row and reads it back.
  prismaMock.$queryRaw.mockResolvedValue([
    { id: CUSTOMER.id, email: CUSTOMER.email, walletBalanceThb: CUSTOMER.walletBalanceThb },
  ]);
  // No committed submission under this key yet.
  prismaMock.topUpLog.findUnique.mockResolvedValue(null);
  prismaMock.topUpLog.create.mockResolvedValue({ id: 'topup-1' });
  prismaMock.$transaction.mockImplementation(async (cb: (tx: typeof prismaMock) => unknown) =>
    cb(prismaMock),
  );
  emailMock.sendEmail.mockResolvedValue({ success: true, messageId: 'em_1' });
});

describe('admin credit adjustment → customer email', () => {
  it('E1: a credit emails the customer the signed amount and new balance', async () => {
    const { status, body } = await patchCredit(500, 'โอนผ่านธนาคาร 05/11');

    expect(status).toBe(200);
    expect(body['emailed']).toBe(true);
    expect(emailMock.sendEmail).toHaveBeenCalledTimes(1);

    const sent = emailMock.sendEmail.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(sent.to).toBe(CUSTOMER.email);
    expect(sent.subject).toContain('เพิ่มเครดิต');
    expect(sent.subject).toContain('+฿500.00');
    // 620.50 + 500.00, written as an exact value under the row lock.
    expect(sent.html).toContain('฿1,120.50');
    expect(sent.text).toContain('โอนผ่านธนาคาร 05/11');
  });

  it('E2: a deduction is emailed as a deduction, not as a top-up', async () => {
    await patchCredit(-50, 'หักเครดิตทดสอบ');

    const sent = emailMock.sendEmail.mock.calls[0]?.[0] as { subject: string };
    expect(sent.subject).toContain('หักเครดิต');
    expect(sent.subject).toContain('-฿50.00');
  });

  it('E3: a mail failure keeps the adjustment committed and says emailed:false', async () => {
    emailMock.sendEmail.mockResolvedValue({ success: false, error: 'EMAIL_NOT_CONFIGURED' });

    const { status, body } = await patchCredit(500, 'ทดสอบส่งอีเมลไม่สำเร็จ');

    expect(status).toBe(200);
    expect(body['success']).toBe(true);
    expect(body['emailed']).toBe(false);
    // The money moved — the ledger row is the proof the UI reads back.
    expect(prismaMock.topUpLog.create).toHaveBeenCalledTimes(1);
  });

  it('E3b: a mailer that throws is still not a failed adjustment', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    emailMock.sendEmail.mockRejectedValue(new Error('socket hang up'));

    const { status, body } = await patchCredit(500, 'ทดสอบอีเมลล้มเหลว');

    expect(status).toBe(200);
    expect(body['emailed']).toBe(false);
    expect(errSpy).toHaveBeenCalledWith('[admin-credit] adjustment email threw:', 'socket hang up');
  });

  it('E4: a rejected adjustment sends nothing at all', async () => {
    // 620.50 − 700 = −79.50: refused under the lock, before any write.
    const { status, body } = await patchCredit(-700, 'ทดสอบยอดไม่พอ');

    expect(status).toBe(400);
    expect(body['error']).toBe('INSUFFICIENT_BALANCE');
    expect(prismaMock.topUpLog.create).not.toHaveBeenCalled();
    expect(emailMock.sendEmail).not.toHaveBeenCalled();
  });

  it('E5: a submission without a key is refused and sends nothing', async () => {
    const { status, body } = await patchCredit(500, undefined, null);

    expect(status).toBe(400);
    expect(body['error']).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(emailMock.sendEmail).not.toHaveBeenCalled();
  });

  it('E6: a replay of a committed submission sends nothing a second time', async () => {
    const key = newKey();
    const { creditAdjustmentFingerprint } = await import('../src/api/adminCustomers');
    prismaMock.topUpLog.findUnique.mockResolvedValue({
      amountThb: '500.00',
      idempotencyFingerprint: creditAdjustmentFingerprint({
        customerId: 'cust-1',
        amount2: 500,
        note: 'ทดสอบส่งซ้ำ',
        adminId: 'admin-super_admin',
      }),
      customer: { email: CUSTOMER.email, walletBalanceThb: '1120.50' },
    });

    const { status, body } = await patchCredit(500, 'ทดสอบส่งซ้ำ', key);

    expect(status).toBe(200);
    expect(body['replayed']).toBe(true);
    expect(body['emailed']).toBe(false);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.customer.update).not.toHaveBeenCalled();
    expect(prismaMock.topUpLog.create).not.toHaveBeenCalled();
    expect(emailMock.sendEmail).not.toHaveBeenCalled();
    expect(notifyMock.notifyTopUp).not.toHaveBeenCalled();
  });

  it('E7: a manual adjustment without a non-blank reason is refused before any write', async () => {
    const missing = await patchCredit(500, '   ');

    expect(missing.status).toBe(400);
    expect(missing.body['error']).toBe('NOTE_REQUIRED');
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.topUpLog.create).not.toHaveBeenCalled();
    expect(emailMock.sendEmail).not.toHaveBeenCalled();
  });
});
