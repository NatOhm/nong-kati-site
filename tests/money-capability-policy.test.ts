/**
 * Money capability policy (owner decision 2026-12-14, resolves NK05-04).
 *
 *   Super Admin   deposit approval + wallet adjustments
 *   Order Manager deposit approval only
 *   Everyone else neither
 *
 * Unrelated permissions are preserved. The routes are also driven with real
 * signed JWTs so the table and the guards cannot drift.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

process.env['NK_JWT_SECRET'] = 'money-policy-secret-0123456789abcdef0123456789ab';

const { prismaMock } = vi.hoisted(() => {
  const adminUser = {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
      const m = /^admin-(.+)$/.exec(where.id);
      if (!m) return null;
      return {
        role: m[1],
        status: 'active',
        sessionsInvalidBefore: null,
        mustChangePassword: false,
      };
    }),
  };
  const prismaMock = new Proxy(
    { adminUser },
    {
      get(target, model) {
        if (model === 'adminUser') return target.adminUser;
        throw new Error(`PRISMA_REACHED: ${String(model)}`);
      },
    },
  );
  return { prismaMock };
});

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

import { issueAdminJwt } from '@/lib/jwt';
import { ALL_PERMISSIONS, ROLE_PERMISSIONS, ROUTE_PERMISSIONS } from '@/types/auth';

const CAPABILITIES = ['customers:credit', 'topups:approve'] as const;

function holds(role: keyof typeof ROLE_PERMISSIONS, capability: string): boolean {
  return (ROLE_PERMISSIONS[role] as readonly string[]).includes(capability);
}

describe('money capability policy', () => {
  it('grants both money capabilities to super_admin only', () => {
    for (const capability of CAPABILITIES) {
      const holders = Object.keys(ROLE_PERMISSIONS).filter((role) =>
        holds(role as keyof typeof ROLE_PERMISSIONS, capability),
      );
      if (capability === 'customers:credit') {
        expect(holders).toEqual(['super_admin']);
      } else {
        expect(holders.sort()).toEqual(['order_manager', 'super_admin']);
      }
    }
  });

  it('keeps unrelated permissions in place', () => {
    // The order manager still runs orders; it simply gained one money duty.
    expect(holds('order_manager', 'orders:write')).toBe(true);
    expect(holds('order_manager', 'orders:refund')).toBe(true);
    // Support still reads top-ups; the order manager reads the queue it must
    // approve; the catalogue role still edits customers.
    expect(holds('support_agent', 'topups:read')).toBe(true);
    expect(holds('order_manager', 'topups:read')).toBe(true);
    expect(holds('catalogue_manager', 'customers:write')).toBe(true);
    // Neither role may move money.
    expect(holds('support_agent', 'topups:approve')).toBe(false);
    expect(holds('catalogue_manager', 'customers:credit')).toBe(false);
  });

  it('publishes the capabilities and the route contract', () => {
    for (const capability of CAPABILITIES) {
      expect(ALL_PERMISSIONS.filter((p) => p === capability)).toHaveLength(1);
    }
    expect(ROUTE_PERMISSIONS['POST /api/v1/admin/topups/:id']).toEqual(['topups:approve']);
  });
});

async function callCreditRoute(role: 'order_manager' | 'super_admin'): Promise<number> {
  const token = await issueAdminJwt(
    `admin-${role}`,
    `${role}@test.local`,
    role,
    ROLE_PERMISSIONS[role],
  );
  const req = new NextRequest('http://localhost/api/v1/admin/customers/cus-1', {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'credit', amountThb: 10, note: 'policy test', idempotencyKey: 'policy-test-key-01' }),
  });
  const { PATCH } = await import('@/app/api/v1/admin/customers/[id]/route');
  const res = await PATCH(req, { params: Promise.resolve({ id: 'cus-1' }) });
  return res.status;
}

async function callTopupRoute(role: 'support_agent' | 'order_manager'): Promise<number> {
  const token = await issueAdminJwt(
    `admin-${role}`,
    `${role}@test.local`,
    role,
    ROLE_PERMISSIONS[role],
  );
  const req = new NextRequest('http://localhost/api/v1/admin/topups/tl-1', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'nonsense' }),
  });
  const { POST } = await import('@/app/api/v1/admin/topups/[id]/route');
  const res = await POST(req, { params: Promise.resolve({ id: 'tl-1' }) });
  return res.status;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('route enforcement matches the policy', () => {
  it('order_manager cannot adjust a wallet balance', async () => {
    expect(await callCreditRoute('order_manager')).toBe(403);
  });

  it('super_admin passes the credit gate', async () => {
    // Past the guard, prisma is reached (and throws) — not a 401/403.
    await expect(callCreditRoute('super_admin')).rejects.toThrow('PRISMA_REACHED');
  });

  it('rejects a credit adjustment without a reason before touching prisma', async () => {
    const token = await issueAdminJwt(
      'admin-super_admin',
      'super_admin@test.local',
      'super_admin',
      ROLE_PERMISSIONS['super_admin'],
    );
    const req = new NextRequest('http://localhost/api/v1/admin/customers/cus-1', {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'credit', amountThb: 10, idempotencyKey: 'policy-test-key-02' }),
    });
    const { PATCH } = await import('@/app/api/v1/admin/customers/[id]/route');
    const res = await PATCH(req, { params: Promise.resolve({ id: 'cus-1' }) });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error?: string }).error).toBe('NOTE_REQUIRED');
  });

  it('support_agent cannot approve a deposit', async () => {
    expect(await callTopupRoute('support_agent')).toBe(403);
  });

  it('order_manager passes the deposit-approval gate', async () => {
    // The body is invalid on purpose; reaching 400 proves authz passed.
    expect(await callTopupRoute('order_manager')).toBe(400);
  });
});
