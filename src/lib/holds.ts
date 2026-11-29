import { prisma } from '@/lib/db';
import { resolvePaymentTimeoutMinutes } from '@/lib/orderExpiry';

/**
 * Pending unpaid-order demand (PIX-I01).
 *
 * THE FACT THIS MODULE ENCODES — verified against the checkout source, because
 * the readiness review's first description of it was wrong:
 *
 *   · Creating an unpaid order writes **no** stock and **no** GiftCode. There
 *     is no reservation row: `GiftCode.reservedAt` is not written anywhere.
 *   · `createOrderInner` (`src/api/orders.ts`) reads the same derived sum
 *     *inside its Serializable transaction* and refuses the order that would
 *     oversell. So demand is deducted at submit, not stored.
 *   · The cart/order preview (`previewOrder`, `resolveOrderPricing`) is
 *     deliberately optimistic and does **not** subtract it.
 *   · The catalogue (`mapProduct` → `sellableStock`) advertises gross base
 *     sellable, and `/api/v1/internal/sellable-health` is pinned gross too.
 *
 * Therefore this is a projection over `OrderItem`, never a column, and the
 * numbers it feeds are labelled "pending demand" / "estimate". PIX-I01 does not
 * change checkout, expiry, fulfilment or reservation behaviour.
 *
 * WINDOW PARITY: the cutoff comes from the same SiteSetting
 * (`order_payment_timeout_minutes`) and the same strict `gt` comparison the
 * submit check uses. One definition, so the admin screen and the checkout can
 * never disagree about which orders are still holding demand.
 */

export interface HoldWindow {
  /** Resolved payment timeout, clamped by `orderExpiry.ts`. */
  timeoutMinutes: number;
  /** Orders created strictly after this instant still count. */
  cutoff: Date;
}

export interface PendingUnpaidDemand {
  byVariant: Map<string, number>;
  window: HoldWindow;
}

export interface HoldWindowOptions {
  /** Injectable clock for tests. */
  now?: Date;
  /** Skip the SiteSetting read (tests, explicit override). */
  timeoutMinutes?: number;
}

export async function resolveHoldWindow(opts: HoldWindowOptions = {}): Promise<HoldWindow> {
  const timeoutMinutes = opts.timeoutMinutes ?? (await resolvePaymentTimeoutMinutes());
  const now = opts.now ?? new Date();
  return {
    timeoutMinutes,
    cutoff: new Date(now.getTime() - timeoutMinutes * 60 * 1000),
  };
}

/**
 * Σ unpaid-order quantity per variant, bounded by the payment window.
 *
 * One grouped query for every id — never one query per row. Both admin screens
 * list dozens of variants over a remote MySQL, so a per-variant projection
 * would add dozens of round trips to a read-only page.
 *
 * `variantId: { in: ids }` excludes detached (null) order lines, which belong
 * to a purged product and can never be delivered again. Sums outside the ids
 * are ignored defensively as well.
 */
export async function readPendingUnpaidDemand(
  variantIds: string[],
  opts: HoldWindowOptions = {},
): Promise<PendingUnpaidDemand> {
  const window = await resolveHoldWindow(opts);
  const ids = [...new Set(variantIds.filter((id) => id !== ''))];
  if (ids.length === 0) return { byVariant: new Map(), window };

  const rows = await prisma.orderItem.groupBy({
    by: ['variantId'],
    where: {
      variantId: { in: ids },
      order: {
        status: 'pending_payment',
        // STRICT `gt`, matching `createOrderInner`. `gte` would count an order
        // one instant past the window and make the screen disagree with submit.
        createdAt: { gt: window.cutoff },
      },
    },
    _sum: { quantity: true },
  });

  const byVariant = new Map<string, number>();
  for (const row of rows) {
    if (!row.variantId) continue;
    const quantity = row._sum.quantity ?? 0;
    if (quantity > 0) byVariant.set(row.variantId, quantity);
  }
  return { byVariant, window };
}
