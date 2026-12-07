/**
 * AUTH-05 — the role label and the capability set must describe the same
 * account.
 *
 * The access token carries a `perms` snapshot taken at sign-in. The sidebar is
 * gated on the LIVE role (from /me), so after a release adds a permission to a
 * role map — or an administrator's role map is narrowed — the two disagree
 * until the 15-minute access token expires: a Super Admin sees a new menu item
 * and the API answers INSUFFICIENT_PERMISSIONS for it, or a narrowed role keeps
 * an ability the UI no longer shows.
 *
 * `verifyAdminJwt` already reads the live AdminUser row to reject deactivated,
 * demoted and password-expired sessions. These tests pin the second half: the
 * effective permission set comes from that row's role, so the gate can never
 * grant more (or less) than the role the label names.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

process.env['NK_JWT_SECRET'] = 'live-perms-test-secret-0123456789abcdef0123456789abc';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: { adminUser: { findUnique: vi.fn() } },
}));

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

function adminRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    role: 'support_agent',
    status: 'active',
    sessionsInvalidBefore: null,
    mustChangePassword: false,
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.adminUser.findUnique.mockResolvedValue(adminRow());
});

describe('effective permissions follow the live role', () => {
  it('ignores an empty snapshot on a support account', async () => {
    const { issueAdminJwt, verifyAdminJwt } = await import('@/lib/jwt');
    const { checkPermission } = await import('@/lib/rbac');

    // A token minted before this release's permission list existed.
    const token = await issueAdminJwt('adm-support', 'support@test.local', 'support_agent', []);
    const payload = await verifyAdminJwt(token);

    expect(payload?.role).toBe('support_agent');
    expect(payload?.perms).toContain('tickets:read');
    expect((await checkPermission(token, 'tickets:read')).allowed).toBe(true);
    // It still cannot do what the role never allowed.
    expect((await checkPermission(token, 'settings:write')).allowed).toBe(false);
  });

  it('does not keep a permission the live role has lost', async () => {
    const { issueAdminJwt, verifyAdminJwt } = await import('@/lib/jwt');
    const { checkPermission } = await import('@/lib/rbac');

    // The token was minted while this account was a Super Admin…
    const token = await issueAdminJwt('adm-1', 'finance@test.local', 'super_admin', [
      'settings:write',
      'staff:write',
    ]);
    // …and the row has since been demoted. The role mismatch already kills the
    // token; the point here is that nothing on the old snapshot survives.
    prismaMock.adminUser.findUnique.mockResolvedValue(adminRow({ role: 'finance_viewer' }));
    expect(await verifyAdminJwt(token)).toBeNull();
    expect((await checkPermission(token, 'settings:write')).allowed).toBe(false);
  });

  it('still refuses every permission while a password change is required', async () => {
    prismaMock.adminUser.findUnique.mockResolvedValue(adminRow({ mustChangePassword: true }));
    const { issueAdminJwt, verifyAdminJwt } = await import('@/lib/jwt');

    const token = await issueAdminJwt('adm-support', 'support@test.local', 'support_agent', [
      'tickets:read',
    ]);
    const payload = await verifyAdminJwt(token);
    expect(payload?.perms).toEqual([]);
    expect(payload?.passwordChangeRequired).toBe(true);
  });
});
