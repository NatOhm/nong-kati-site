/**
 * Top-up Discord notification gate (client ask 2026-10-27).
 *
 * Three notifications were requested for the ops channel; two already existed
 * (new order = พบการซื้อสินค้า, out of stock = สินค้าหมดแล้ว). The third —
 * พบการเติมเงินเข้าระบบ — had NO notifier at all: admin wallet credits landed
 * with only an audit row, so money arriving was silent unless someone opened
 * the customers list.
 *
 * This file drives the REAL PATCH /api/v1/admin/customers/[id] credit branch
 * in-process (real signed JWT, production route code, prisma mocked) and pins:
 *  - a positive credit fires notifyTopUp exactly once, with the committed
 *    email / amount / resulting balance (fired after the transaction, not in it)
 *  - a debit adjustment shares the same branch and must stay silent
 *  - a refused credit must stay silent
 *  - a replay of a committed submission must stay silent (it is not new money)
 *
 * notify.ts is mocked, so this asserts the WIRING; the embed payload itself is
 * a thin wrapper over sendDiscordEmbed shared by every other notification.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'topup-notify-test-secret-0123456789abcdef0123456789abcdef';

const { prismaMock, notifyMock } = vi.hoisted(() => {
  const prismaMock = {
    adminUser: { findUnique: vi.fn() },
    customer: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    topUpLog: { create: vi.fn(), findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  const notifyMock = { notifyTopUp: vi.fn() };
  return { prismaMock, notifyMock };
});

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/auditLog', () => ({ writeAuditLog: vi.fn() }));
vi.mock('@/lib/notify', () => notifyMock);

import { issueAdminJwt } from '@/lib/jwt';
import { ROLE_PERMISSIONS } from '@/types/auth';
import { creditAdjustmentFingerprint } from '@/api/adminCustomers';

const CUSTOMER = {
  id: 'cust-1',
  email: 'somchai.prasert@gmail.com',
  walletBalanceThb: '620.50',
};

const token = (): Promise<string> =>
  issueAdminJwt(
    'admin-super_admin',
    'super_admin@test.local',
    'super_admin',
    [...ROLE_PERMISSIONS['super_admin']],
  );

let keySeed = 0;
const newKey = (): string => `topup-notify-${++keySeed}-${Date.now()}`;

async function patchCredit(
  mod: Record<string, unknown>,
  bearer: string,
  amountThb: number,
  idempotencyKey: string = newKey(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  const req = new NextRequest('http://localhost/api/v1/admin/customers/cust-1', {
    method: 'PATCH',
    headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'credit', amountThb, note: 'ทดสอบแจ้งเตือน', idempotencyKey }),
  });
  const handler = mod['PATCH'] as (
    r: NextRequest,
    c: { params: Promise<{ id: string }> },
  ) => Promise<Response>;
  const res = (await handler(req, { params: Promise.resolve({ id: 'cust-1' }) })) as Response & {
    json: () => Promise<unknown>;
  };
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

beforeEach(() => {
  notifyMock.notifyTopUp.mockReset();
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
  // No committed submission under the key yet.
  prismaMock.topUpLog.findUnique.mockResolvedValue(null);
  prismaMock.topUpLog.create.mockResolvedValue({ id: 'topup-1' });
  // The route's transaction runs against the same mock surface (tx === prisma).
  prismaMock.$transaction.mockImplementation(async (cb: (tx: typeof prismaMock) => unknown) =>
    cb(prismaMock),
  );
});

describe('top-up notification (พบการเติมเงินเข้าระบบ)', () => {
  it('a positive credit pings notifyTopUp once with the committed values', async () => {
    const mod = (await import('../src/app/api/v1/admin/customers/[id]/route')) as Record<
      string,
      unknown
    >;

    const { status, body } = await patchCredit(mod, await token(), 500);

    expect(status).toBe(200);
    expect(body['success']).toBe(true);
    expect(notifyMock.notifyTopUp).toHaveBeenCalledTimes(1);
    expect(notifyMock.notifyTopUp).toHaveBeenCalledWith({
      customerEmail: CUSTOMER.email,
      amountThb: 500,
      balanceAfterThb: 1120.5,
    });
  });

  it('a debit adjustment (negative amount) does not ping', async () => {
    const mod = (await import('../src/app/api/v1/admin/customers/[id]/route')) as Record<
      string,
      unknown
    >;

    const { status } = await patchCredit(mod, await token(), -50);

    expect(status).toBe(200);
    expect(notifyMock.notifyTopUp).not.toHaveBeenCalled();
  });

  it('a refused credit does not ping', async () => {
    const mod = (await import('../src/app/api/v1/admin/customers/[id]/route')) as Record<
      string,
      unknown
    >;

    // 620.50 − 700 is refused under the lock, before any write.
    const { status, body } = await patchCredit(mod, await token(), -700);

    expect(status).toBe(400);
    expect(body['error']).toBe('INSUFFICIENT_BALANCE');
    expect(notifyMock.notifyTopUp).not.toHaveBeenCalled();
  });

  it('a replay of a committed submission does not ping again', async () => {
    const mod = (await import('../src/app/api/v1/admin/customers/[id]/route')) as Record<
      string,
      unknown
    >;
    prismaMock.topUpLog.findUnique.mockResolvedValue({
      amountThb: '500.00',
      idempotencyFingerprint: creditAdjustmentFingerprint({
        customerId: CUSTOMER.id,
        amount2: 500,
        note: 'ทดสอบแจ้งเตือน',
        adminId: 'admin-super_admin',
      }),
      customer: { email: CUSTOMER.email, walletBalanceThb: '1120.50' },
    });

    const { status, body } = await patchCredit(mod, await token(), 500, 'topup-notify-replay');

    expect(status).toBe(200);
    expect(body['replayed']).toBe(true);
    expect(notifyMock.notifyTopUp).not.toHaveBeenCalled();
  });
});
