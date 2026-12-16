/**
 * Monetary precision for wallet adjustments (NK04-08).
 *
 * The ledger column is Decimal(10,2). Before this fix, `0.001` was rounded to
 * `0` and committed as a zero-value transaction while the caller received a
 * success — money-shaped work that moved nothing. Unsupported precision is now
 * refused BEFORE prisma is touched, so no partial write can exist.
 *
 * The prisma mock throws on any model access: reaching it proves the guard
 * failed to stop the request.
 */
import { describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => {
  const prismaMock = new Proxy(
    {},
    {
      get(_target, model) {
        throw new Error(`PRISMA_REACHED: ${String(model)}`);
      },
    },
  );
  return { prismaMock };
});

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

import { adminAdjustCustomerCredit } from '@/api/adminCustomers';

const KEY = 'precision-test-key-0001';

function adjust(amount: unknown) {
  return adminAdjustCustomerCredit('cus-1', amount, 'precision test', 'adm-1', 'adm@test.local', KEY);
}

describe('wallet adjustment precision', () => {
  it('rejects 0.001 instead of committing a zero-value transaction', async () => {
    await expect(adjust(0.001)).resolves.toEqual({
      success: false,
      error: 'INVALID_PRECISION',
    });
  });

  it('rejects any third decimal, in both directions', async () => {
    await expect(adjust(12.345)).resolves.toEqual({
      success: false,
      error: 'INVALID_PRECISION',
    });
    await expect(adjust(-0.009)).resolves.toEqual({
      success: false,
      error: 'INVALID_PRECISION',
    });
  });

  it('still rejects a literal zero amount', async () => {
    await expect(adjust(0)).resolves.toEqual({ success: false, error: 'INVALID_AMOUNT' });
  });

  it('accepts two decimals and reaches the money path', async () => {
    // Reaching prisma proves the amount passed validation; the proxy throws.
    await expect(adjust(10.5)).rejects.toThrow('PRISMA_REACHED');
    await expect(adjust(0.01)).rejects.toThrow('PRISMA_REACHED');
  });
});
