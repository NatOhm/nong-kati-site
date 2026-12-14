/**
 * Operation-specific authorization for internal maintenance (NK05-01).
 *
 * The handlers used to accept ANY valid admin JWT. These tests pin the new
 * contract without a database or a running server:
 *
 *   M1  no NK_CRON_SECRET          → 503 fail-closed (unchanged)
 *   M2  correct cron secret        → scheduled service allowed
 *   M3  wrong token, no JWT        → 401
 *   M4  admin JWT WITH capability  → allowed as an administrator
 *   M5  admin JWT WITHOUT it       → 403 (restricted staff)
 *   M6  forced password change     → 403 PASSWORD_CHANGE_REQUIRED
 *   M7  operation mapping          → each sweep names its own capability
 */
import { describe, expect, it, vi } from 'vitest';

import {
  evaluateMaintenanceAccess,
  MAINTENANCE_CAPABILITIES,
  type MaintenanceAccessInput,
} from '@/lib/internalMaintenance';
import type { Permission } from '@/types/auth';

const SECRET = 'cron-secret-for-tests-0123456789abcdef';

function run(overrides: Partial<MaintenanceAccessInput> = {}) {
  return evaluateMaintenanceAccess({
    secret: SECRET,
    headerToken: '',
    bearerToken: '',
    capability: 'orders:write',
    checkAdmin: async () => ({ allowed: false, error: 'INSUFFICIENT_PERMISSIONS' }),
    ...overrides,
  });
}

describe('maintenance authorization', () => {
  it('M1 fails closed when the scheduler secret is not configured', async () => {
    const result = await run({ secret: undefined });
    expect(result).toEqual({ ok: false, status: 503, error: 'SWEEP_DISABLED' });
  });

  it('M2 lets the scheduled service in with the shared secret', async () => {
    const checkAdmin = vi.fn();
    const result = await run({ headerToken: SECRET, checkAdmin });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.actor.kind).toBe('scheduled');
    // The machine identity never needs an administrator account.
    expect(checkAdmin).not.toHaveBeenCalled();
  });

  it('M2b accepts the secret in the Bearer position too', async () => {
    const result = await run({ bearerToken: SECRET });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.actor.kind).toBe('scheduled');
  });

  it('M3 rejects a wrong token with no admin JWT', async () => {
    const result = await run({ headerToken: 'not-the-secret' });
    expect(result).toEqual({ ok: false, status: 401, error: 'UNAUTHENTICATED' });
  });

  it('M4 allows an administrator that holds the operation capability', async () => {
    const checkAdmin = vi.fn(
      async (
        _token: string,
        capability: Permission,
      ): Promise<{ allowed: true; payload: never } | { allowed: false; error: string }> =>
        capability === 'orders:write'
          ? { allowed: true, payload: { sub: 'adm-1', email: 'ops@test.local' } as never }
          : { allowed: false, error: 'INSUFFICIENT_PERMISSIONS' },
    );
    const result = await run({ bearerToken: 'jwt', checkAdmin });
    expect(result.ok).toBe(true);
    if (result.ok && result.actor.kind === 'admin') {
      expect(result.actor.payload.sub).toBe('adm-1');
    }
    expect(checkAdmin).toHaveBeenCalledWith('jwt', 'orders:write');
  });

  it('M5 rejects a valid but restricted staff identity', async () => {
    const checkAdmin = vi.fn(async () => ({
      allowed: false as const,
      error: 'INSUFFICIENT_PERMISSIONS',
    }));
    const result = await run({ bearerToken: 'jwt', checkAdmin });
    expect(result).toEqual({
      ok: false,
      status: 403,
      error: 'INSUFFICIENT_PERMISSIONS',
    });
  });

  it('M6 names the mandatory password change instead of hiding it', async () => {
    const result = await run({
      bearerToken: 'jwt',
      checkAdmin: async () => ({ allowed: false, error: 'PASSWORD_CHANGE_REQUIRED' }),
    });
    expect(result).toEqual({
      ok: false,
      status: 403,
      error: 'PASSWORD_CHANGE_REQUIRED',
    });
  });

  it('M7 requires a distinct capability per operation', () => {
    expect(MAINTENANCE_CAPABILITIES['orders/expire']).toBe('orders:write');
    expect(MAINTENANCE_CAPABILITIES['orders/slip-recheck']).toBe('orders:write');
    expect(MAINTENANCE_CAPABILITIES['email-outbox/drain']).toBe('orders:write');
    expect(MAINTENANCE_CAPABILITIES['promotions/expire']).toBe('promotions:write');
  });
});
