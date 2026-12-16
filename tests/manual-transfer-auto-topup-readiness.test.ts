/**
 * Automatic top-up cannot be enabled until the slip verifier and a provable
 * receiving account are configured. Saving settings must refuse the switch,
 * not store a promise every slip would fail into manual review.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'autotopup-readiness-secret-0123456789abcdef0123456789';

const { prismaMock } = vi.hoisted(() => {
  const prismaMock = {
    adminUser: { findUnique: vi.fn() },
    siteSetting: { findUnique: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prismaMock)),
    auditLog: { create: vi.fn(async () => ({ id: 'audit_1' })) },
  };
  return { prismaMock };
});
vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

import { issueAdminJwt } from '@/lib/jwt';
import { ROLE_PERMISSIONS } from '@/types/auth';

async function put(body: unknown): Promise<Response> {
  const token = await issueAdminJwt('admin-super_admin', 'super_admin@test.local', 'super_admin', [
    ...ROLE_PERMISSIONS['super_admin'],
  ]);
  const mod = (await import('../src/app/api/v1/admin/settings/[key]/route')) as Record<
    string,
    unknown
  >;
  const req = new NextRequest('http://localhost/api/v1/admin/settings/manual-transfer', {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await (
    mod['PUT'] as (r: NextRequest, c: { params: Promise<{ key: string }> }) => Promise<Response>
  )(req, { params: Promise.resolve({ key: 'manual-transfer' }) })) as Response;
}

const READY = {
  enabled: true,
  autoTopupEnabled: true,
  accountType: 'bank',
  accountName: 'กนกนาถ โรจนวุฒิ',
  accountNumber: '199-1-73578-6',
  bankName: 'กสิกรไทย',
};

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env['NK_SLIP2GO_SECRET'];
  delete process.env['NK_SLIP_OK_KEY'];
  prismaMock.adminUser.findUnique.mockResolvedValue({
    role: 'super_admin',
    status: 'active',
    sessionsInvalidBefore: null,
    mustChangePassword: false,
  });
  prismaMock.siteSetting.findUnique.mockResolvedValue(null);
  prismaMock.siteSetting.upsert.mockResolvedValue({});
});

afterEach(() => {
  delete process.env['NK_SLIP2GO_SECRET'];
  delete process.env['NK_SLIP_OK_KEY'];
});

describe('manual-transfer auto top-up readiness guard', () => {
  it('refuses to enable automatic credit while no verifier is configured', async () => {
    const res = await put(READY);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('SLIP_VERIFIER_NOT_READY');
    expect(prismaMock.siteSetting.upsert).not.toHaveBeenCalled();
  });

  it('refuses to enable automatic credit without a provable receiving account', async () => {
    process.env['NK_SLIP2GO_SECRET'] = 'local-test-secret';
    for (const bad of [{ accountNumber: '' }, { accountName: '' }]) {
      const res = await put({ ...READY, ...bad });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe(
        'AUTO_TOPUP_READINESS_REQUIRED',
      );
    }
    expect(prismaMock.siteSetting.upsert).not.toHaveBeenCalled();
  });

  it('allows enabling automatic credit when provider and account are ready', async () => {
    process.env['NK_SLIP2GO_SECRET'] = 'local-test-secret';
    const res = await put(READY);
    expect(res.status).toBe(200);
    expect(prismaMock.siteSetting.upsert).toHaveBeenCalledTimes(1);
  });

  it('still allows disabling automatic credit without provider configuration', async () => {
    prismaMock.siteSetting.findUnique.mockResolvedValue({
      value: JSON.stringify({ ...READY, autoTopupEnabled: true }),
    });
    const res = await put({ autoTopupEnabled: false });
    expect(res.status).toBe(200);
  });
});
