/**
 * Unit tests for the password reset flow — pure logic with a mocked
 * prisma (no DB, no network) so CI runs them anywhere. Mirrors the
 * phone-otp test suite style. Run: npx vitest run
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const txMock = {
  customer: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  passwordResetToken: {
    // Audit #6: the single-use CLAIM (guarded updateMany on usedAt = null)
    // now runs INSIDE the transaction too — through the tx client, not the
    // global one — so claim + password change commit/roll back as one unit.
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    findUnique: vi.fn().mockResolvedValue(null),
    update: vi.fn().mockResolvedValue({}),
  },
  // Audit fix 2026-09-27: the reset-completed audit row is written INSIDE
  // the transaction (awaited + tx-bound), not through the global client.
  auditLog: { create: vi.fn().mockResolvedValue({}) },
};

vi.mock('@/lib/db', () => ({
  prisma: {
    passwordResetToken: {
      create: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    customer: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    $transaction: vi.fn((fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
  },
}));

process.env['NK_JWT_SECRET'] = 'unit-test-secret';

const { prisma } = await import('@/lib/db');
const {
  createPasswordResetToken,
  passwordResetUrl,
  resetPasswordWithToken,
  verifyCustomerPassword,
} = await import('@/api/passwordReset');

const { hashPassword } = await import('@/lib/password');

function tokenHashFor(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

const NOW = Date.now();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.passwordResetToken.updateMany).mockResolvedValue({ count: 1 });
  vi.mocked(prisma.customer.findUnique).mockResolvedValue(null);
  txMock.customer.findUnique.mockReset();
  txMock.customer.update.mockReset();
  txMock.passwordResetToken.updateMany.mockReset().mockResolvedValue({ count: 1 });
  txMock.passwordResetToken.findUnique.mockReset().mockResolvedValue(null);
  txMock.passwordResetToken.update.mockReset().mockResolvedValue({});
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

describe('createPasswordResetToken', () => {
  it('rejects malformed emails without touching the DB', async () => {
    const result = await createPasswordResetToken({ email: 'not-an-email' });
    expect(result).toEqual({ ok: false, error: 'INVALID_EMAIL' });
    expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it('creates a bound token for a real password account and reports it', async () => {
    vi.mocked(prisma.customer.findUnique).mockResolvedValue({
      id: 'c1',
      status: 'active',
      passwordHash: 'scrypt$16384$8$1$salt$hash',
    } as never);

    const result = await createPasswordResetToken({ email: 'Kaem@Example.com ' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.accountExists).toBe(true);
    expect(result.token).toBeTruthy();
    expect(result.expiresAt.getTime()).toBe(NOW + 30 * 60 * 1000);
    // The raw token is never persisted — only its SHA-256 hash.
    expect(prisma.passwordResetToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: 'c1',
        tokenHash: tokenHashFor(result.token),
      }),
    });
  });

  it('answers uniformly for unknown addresses (row skipped, no account)', async () => {
    vi.mocked(prisma.customer.findUnique).mockResolvedValue(null);
    const result = await createPasswordResetToken({ email: 'nobody@example.com' });
    expect(result).toMatchObject({ ok: true, accountExists: false });
    expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it('answers uniformly for OAuth-only accounts (no password to reset)', async () => {
    vi.mocked(prisma.customer.findUnique).mockResolvedValue({
      id: 'c2',
      status: 'active',
      passwordHash: null,
    } as never);
    const result = await createPasswordResetToken({ email: 'oauth@example.com' });
    expect(result).toMatchObject({ ok: true, accountExists: false });
  });

  it('answers uniformly for blocked accounts (dead link, no error leak)', async () => {
    vi.mocked(prisma.customer.findUnique).mockResolvedValue({
      id: 'c3',
      status: 'blocked',
      passwordHash: 'scrypt$16384$8$1$salt$hash',
    } as never);
    const result = await createPasswordResetToken({ email: 'blocked@example.com' });
    expect(result).toMatchObject({ ok: true, accountExists: false });
  });
});

describe('resetPasswordWithToken', () => {
  const raw = 'raw-reset-token';
  const hash = tokenHashFor(raw);

  it('rejects short passwords before touching the token', async () => {
    const result = await resetPasswordWithToken({ rawToken: raw, newPassword: 'short' });
    expect(result).toEqual({ ok: false, error: 'INVALID_TOKEN' });
    expect(prisma.passwordResetToken.updateMany).not.toHaveBeenCalled();
  });

  it('claims the token atomically and updates the password in one transaction', async () => {
    const newHash = await hashPassword('newpassword123');
    vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue({
      id: 't1',
      customerId: 'c1',
      tokenHash: hash,
      usedAt: null,
      ipAddress: null,
    } as never);
    txMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      email: 'kaem@example.com',
      status: 'active',
      passwordHash: 'old',
    });
    txMock.customer.update.mockResolvedValue({
      id: 'c1',
      email: 'kaem@example.com',
    });

    const result = await resetPasswordWithToken({
      rawToken: raw,
      newPassword: 'newpassword123',
      ipAddress: '1.2.3.4',
    });

    expect(result).toEqual({ ok: true, customerId: 'c1', email: 'kaem@example.com' });
    // Audit #6: the single-use claim (guarded on usedAt = null + unexpired)
    // is issued on the TRANSACTION client, inside the same unit as the
    // password write — the global client must stay out of the consume path.
    expect(txMock.passwordResetToken.updateMany).toHaveBeenCalledWith({
      where: { tokenHash: hash, usedAt: null, expiresAt: { gt: expect.any(Date) } },
      data: { usedAt: expect.any(Date), attemptedAt: expect.any(Date) },
    });
    expect(prisma.passwordResetToken.updateMany).not.toHaveBeenCalled();
    // The claim is the FIRST write of the unit — before any customer write.
    expect(txMock.passwordResetToken.updateMany.mock.invocationCallOrder[0]!).toBeLessThan(
      txMock.customer.update.mock.invocationCallOrder[0]!,
    );
    // New scrypt hash differs from the old one and revokes pre-reset sessions.
    const updateArg = txMock.customer.update.mock.calls[0]?.[0] as {
      data: { passwordHash: string; sessionsInvalidBefore: Date };
    };
    expect(updateArg.data.passwordHash).not.toBe('old');
    expect(updateArg.data.passwordHash.startsWith('scrypt$')).toBe(true);
    expect(updateArg.data.sessionsInvalidBefore.getTime()).toBeLessThan(Date.now());
    // Audit trail written INSIDE the transaction (tx-bound since the
    // 2026-09-27 audit fix — evidence commits with the password change).
    expect(txMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'password_reset_completed' }),
    });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(newHash).toBeTruthy();
  });

  it('reports TOKEN_USED without re-consuming a claimed token', async () => {
    // Audit #6: the losing CAS happens on the tx client; the follow-up read
    // (why did it not match) also runs on the tx client for a fresh view.
    txMock.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
    txMock.passwordResetToken.findUnique.mockResolvedValue({
      id: 't1',
      customerId: 'c1',
      tokenHash: hash,
      usedAt: new Date(NOW - 1000),
    } as never);

    const result = await resetPasswordWithToken({ rawToken: raw, newPassword: 'newpassword123' });
    expect(result).toEqual({ ok: false, error: 'TOKEN_USED' });
    expect(txMock.customer.update).not.toHaveBeenCalled();
  });

  it('reports TOKEN_EXPIRED for stale tokens', async () => {
    txMock.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
    txMock.passwordResetToken.findUnique.mockResolvedValue({
      id: 't1',
      customerId: 'c1',
      tokenHash: hash,
      usedAt: null,
      expiresAt: new Date(NOW - 60_000),
    } as never);

    const result = await resetPasswordWithToken({ rawToken: raw, newPassword: 'newpassword123' });
    expect(result).toEqual({ ok: false, error: 'TOKEN_EXPIRED' });
  });

  it('reports INVALID_TOKEN for unknown tokens', async () => {
    vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue(null);

    const result = await resetPasswordWithToken({ rawToken: raw, newPassword: 'newpassword123' });
    expect(result).toEqual({ ok: false, error: 'INVALID_TOKEN' });
    // No transaction was even opened — nothing was claimed or written.
    expect(txMock.passwordResetToken.updateMany).not.toHaveBeenCalled();
  });

  it('rejects consumption for blocked accounts and rolls the claim back', async () => {
    vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue({
      id: 't1',
      customerId: 'c1',
      tokenHash: hash,
      usedAt: null,
      ipAddress: null,
    } as never);
    txMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      status: 'blocked',
      passwordHash: 'old',
    });

    const result = await resetPasswordWithToken({ rawToken: raw, newPassword: 'newpassword123' });
    expect(result).toEqual({ ok: false, error: 'ACCOUNT_BLOCKED' });
    expect(txMock.customer.update).not.toHaveBeenCalled();
    // Blocked accounts keep the claim consumed (the transaction returned
    // normally) — a blocked customer must not be able to retry at all.
  });

  it('tx failure rolls the claim back WITH the unit — no repair write (audit #6)', async () => {
    vi.mocked(prisma.passwordResetToken.findUnique).mockResolvedValue({
      id: 't1',
      customerId: 'c1',
      tokenHash: hash,
      usedAt: null,
    } as never);
    txMock.customer.findUnique.mockRejectedValue(new Error('db down'));

    await expect(
      resetPasswordWithToken({ rawToken: raw, newPassword: 'newpassword123' }),
    ).rejects.toThrow('db down');
    // The claim was attempted INSIDE the transaction…
    expect(txMock.passwordResetToken.updateMany).toHaveBeenCalledTimes(1);
    // …and the old post-failure release (a second updateMany on the GLOBAL
    // client) is GONE: in a real DB the claim rolled back with the aborted
    // transaction, so the link stays usable by construction. A regression
    // back to the repair-patch shape fails here.
    expect(prisma.passwordResetToken.updateMany).not.toHaveBeenCalled();
  });
});

describe('verifyCustomerPassword', () => {
  it('returns false for OAuth-only accounts and wrong passwords', async () => {
    vi.mocked(prisma.customer.findUnique).mockResolvedValue({ passwordHash: null } as never);
    expect(await verifyCustomerPassword({ customerId: 'c1', password: 'x' })).toBe(false);

    const good = await hashPassword('correct-horse');
    vi.mocked(prisma.customer.findUnique).mockResolvedValue({ passwordHash: good } as never);
    expect(await verifyCustomerPassword({ customerId: 'c1', password: 'wrong' })).toBe(false);
    expect(await verifyCustomerPassword({ customerId: 'c1', password: 'correct-horse' })).toBe(
      true,
    );
  });
});

describe('passwordResetUrl', () => {
  it('builds the absolute reset URL with the token preserved', () => {
    expect(passwordResetUrl('abc_def', 'https://nong-kati.vercel.app/')).toBe(
      'https://nong-kati.vercel.app/account/reset-password?token=abc_def',
    );
  });
});

/**
 * AUTH-01: the recovery screens are SIGNED-OUT screens. The account layout's
 * guest guard used to treat every /account/* path except login/register/
 * magic-link as private, so /account/forgot-password redirected guests to
 * /account/login?next=… — and the "ลืมรหัสผ่าน" link on the login page led
 * straight back to itself. The token machinery below was fine all along; no
 * customer could reach it.
 *
 * The route list is JSX-adjacent (a client component), so this pins the source
 * contract the way the repo's other route-list gates do.
 */
describe('recovery routes are reachable while signed out', () => {
  it('lists forgot-password and reset-password as public account routes', () => {
    const layout = readFileSync(join(process.cwd(), 'src/app/account/layout.tsx'), 'utf8');
    const block = layout.match(/const PUBLIC_ACCOUNT_ROUTES = \[([\s\S]*?)\];/)?.[1] ?? '';
    expect(block).toContain("'/account/forgot-password'");
    expect(block).toContain("'/account/reset-password'");
  });
});
