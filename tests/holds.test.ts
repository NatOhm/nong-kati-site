/**
 * PIX-I01 — the pending unpaid-demand projection (2026-11-29).
 *
 * The checkout source is the authority here, and it disagrees with the first
 * draft of the readiness review: `createOrderInner` DOES subtract the unpaid
 * orders' quantity — inside its Serializable transaction, with a strict
 * `createdAt > cutoff` filter — but it writes no reservation. The cart preview
 * and the catalogue stay gross. So the admin projection must reproduce exactly
 * that filter or the screen and submit will disagree about which orders count.
 *
 * This suite pins:
 *   H1  the cutoff is `now − timeout` from the shared payment-window setting.
 *   H2  the query is one `groupBy`, filtered to `pending_payment` and
 *       `createdAt > cutoff` (strict, like checkout), for the requested ids.
 *   H3  results are summed per variant; detached (null) lines and zero sums
 *       are ignored.
 *   H4  an empty id list costs no query.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    orderItem: { groupBy: vi.fn() },
    siteSetting: { findUnique: vi.fn() },
  },
}));

vi.mock('@/lib/db', () => ({ prisma: prismaMock }));

// vi.mock is hoisted above this import, so the module under test receives the
// mocked client.
import { readPendingUnpaidDemand, resolveHoldWindow } from '@/lib/holds';

const NOW = new Date('2026-11-29T12:00:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.orderItem.groupBy.mockResolvedValue([]);
  prismaMock.siteSetting.findUnique.mockResolvedValue(null);
});

describe('H1 — the window is the shared payment timeout', () => {
  it('derives the cutoff as now minus the resolved timeout', async () => {
    const window = await resolveHoldWindow({ now: NOW, timeoutMinutes: 30 });
    expect(window.timeoutMinutes).toBe(30);
    expect(window.cutoff.toISOString()).toBe('2026-11-29T11:30:00.000Z');
  });

  it('reads order_payment_timeout_minutes when no override is given', async () => {
    prismaMock.siteSetting.findUnique.mockResolvedValue({ value: '45' });
    const window = await resolveHoldWindow({ now: NOW });
    expect(window.timeoutMinutes).toBe(45);
    expect(window.cutoff.toISOString()).toBe('2026-11-29T11:15:00.000Z');
    expect(prismaMock.siteSetting.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: 'order_payment_timeout_minutes' } }),
    );
  });

  it('falls back to the documented default for junk settings', async () => {
    prismaMock.siteSetting.findUnique.mockResolvedValue({ value: 'not-a-number' });
    expect((await resolveHoldWindow({ now: NOW })).timeoutMinutes).toBe(30);
  });
});

describe('H2 — one grouped query with the checkout filter', () => {
  it('asks for pending_payment orders strictly inside the window', async () => {
    await readPendingUnpaidDemand(['v1', 'v2'], { now: NOW, timeoutMinutes: 30 });

    expect(prismaMock.orderItem.groupBy).toHaveBeenCalledTimes(1);
    const args = prismaMock.orderItem.groupBy.mock.calls[0]![0] as {
      by: string[];
      where: {
        variantId: { in: string[] };
        order: { status: string; createdAt: { gt: Date } };
      };
      _sum: { quantity: boolean };
    };
    expect(args.by).toEqual(['variantId']);
    expect(args.where.variantId).toEqual({ in: ['v1', 'v2'] });
    expect(args.where.order.status).toBe('pending_payment');
    // STRICT gt: `gte` would disagree with createOrderInner for one instant.
    expect(args.where.order.createdAt.gt.toISOString()).toBe('2026-11-29T11:30:00.000Z');
    expect(args._sum).toEqual({ quantity: true });
  });

  it('deduplicates ids so a shared package is counted once', async () => {
    await readPendingUnpaidDemand(['v1', 'v2', 'v1'], { now: NOW, timeoutMinutes: 30 });
    const args = prismaMock.orderItem.groupBy.mock.calls[0]![0] as {
      where: { variantId: { in: string[] } };
    };
    expect(args.where.variantId.in).toEqual(['v1', 'v2']);
  });

  it('returns the window alongside the projection for the UI explanation', async () => {
    const result = await readPendingUnpaidDemand(['v1'], { now: NOW, timeoutMinutes: 30 });
    expect(result.window.timeoutMinutes).toBe(30);
    expect(result.window.cutoff.toISOString()).toBe('2026-11-29T11:30:00.000Z');
  });
});

describe('H3 — sums per variant, ignores detached and empty groups', () => {
  it('maps summed quantities by variant id', async () => {
    prismaMock.orderItem.groupBy.mockResolvedValue([
      { variantId: 'v1', _sum: { quantity: 2 } },
      { variantId: 'v2', _sum: { quantity: 5 } },
    ]);

    const { byVariant } = await readPendingUnpaidDemand(['v1', 'v2'], {
      now: NOW,
      timeoutMinutes: 30,
    });
    expect(byVariant.get('v1')).toBe(2);
    expect(byVariant.get('v2')).toBe(5);
    expect(byVariant.size).toBe(2);
  });

  it('drops detached order lines (variantId null) and zero sums', async () => {
    prismaMock.orderItem.groupBy.mockResolvedValue([
      { variantId: null, _sum: { quantity: 9 } },
      { variantId: 'v1', _sum: { quantity: null } },
      { variantId: 'v2', _sum: { quantity: 0 } },
      { variantId: 'v3', _sum: { quantity: 1 } },
    ]);

    const { byVariant } = await readPendingUnpaidDemand(['v1', 'v2', 'v3'], {
      now: NOW,
      timeoutMinutes: 30,
    });
    expect([...byVariant.entries()]).toEqual([['v3', 1]]);
  });
});

describe('H4 — no variants costs no query', () => {
  it('returns an empty map without touching the database', async () => {
    const result = await readPendingUnpaidDemand([], { now: NOW, timeoutMinutes: 30 });
    expect(result.byVariant.size).toBe(0);
    expect(result.window.timeoutMinutes).toBe(30);
    expect(prismaMock.orderItem.groupBy).not.toHaveBeenCalled();
  });
});
