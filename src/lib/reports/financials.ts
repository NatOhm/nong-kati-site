/**
 * Shared financial aggregation for a Bangkok-time range.
 *
 * ONE owner for the numbers the dashboard, analytics and reports all show, so
 * "gross profit" cannot mean three different things. Rules:
 *
 *  - Revenue comes from revenue-recognized orders only. Cancelled, expired and
 *    refunded orders never create fictional revenue.
 *  - Gross profit uses the IMMUTABLE OrderItem.unitCostThb snapshot and ex-VAT
 *    net revenue (finalLineExVat). Pre-release rows have no snapshot and stay
 *    UNKNOWN — never zero. Their revenue is published separately so the reader
 *    can see exactly how much of the period is uncosted.
 *  - Payment-gateway fees are unavailable (no field stores them) and are never
 *    fabricated.
 *  - Refunds are reported as money actually returned. Procurement-cost recovery
 *    cannot be inferred from codesVoidedCount, so it stays UNKNOWN.
 */
import { prisma } from '@/lib/db';
import { createdAtFilter, type ResolvedRange } from '@/lib/reports/dateRange';

export const REVENUE_STATUSES = ['payment_confirmed', 'code_delivered', 'completed'] as const;

export interface FinancialSummary {
  ordersCount: number;
  units: number;
  /** Customer-paid total (VAT-inclusive). */
  grossRevenueThb: number;
  /** Recorded ex-VAT net revenue (sum of finalLineExVat). */
  netRevenueExVatThb: number;
  vatThb: number;
  discountThb: number;
  promotionDiscountThb: number;
  /** Refunds recorded in the period — money actually returned. */
  refundedThb: number;
  /** Ex-VAT revenue on lines that HAVE a cost snapshot. */
  knownCostRevenueThb: number;
  /** Ex-VAT revenue on lines whose cost is unknown. */
  unknownCostRevenueThb: number;
  /** knownCostRevenue − recorded cost of those units. */
  grossProfitThb: number;
  /** known / total ex-VAT revenue, rounded to whole percent. */
  profitCoveragePct: number;
  /** Procurement-cost recovery from refunds is not derivable from our data. */
  refundCostRecovery: 'unknown';
  /** Gateway fees are genuinely unavailable in this schema. */
  paymentFees: 'unavailable';
  averageOrderValueThb: number;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Financial summary for one resolved range. `range` may be all-time (no
 * bounds). Uses two bounded queries + one refund aggregate, independent of
 * how many days the range spans.
 */
export async function summarizeRange(range: ResolvedRange): Promise<FinancialSummary> {
  const dateFilter = createdAtFilter(range);
  const where = { status: { in: [...REVENUE_STATUSES] }, ...(dateFilter.gte ? { createdAt: dateFilter } : {}) };

  const [orderAgg, items, refundAgg] = await Promise.all([
    prisma.order.aggregate({
      where,
      _count: { _all: true },
      _sum: { totalAmountThb: true, vatAmountThb: true, discountThb: true, promotionDiscountThb: true },
    }),
    prisma.orderItem.findMany({
      where: { order: where },
      select: { quantity: true, finalLineExVat: true, lineTotalThb: true, unitCostThb: true },
    }),
    prisma.refund.aggregate({
      where: dateFilter.gte || dateFilter.lt ? { createdAt: dateFilter } : {},
      _sum: { amountThb: true },
    }),
  ]);

  let units = 0;
  let netRevenueExVatThb = 0;
  let knownCostRevenueThb = 0;
  let unknownCostRevenueThb = 0;
  let recordedCostThb = 0;

  for (const item of items) {
    const qty = item.quantity;
    const exVat = Number(item.finalLineExVat ?? item.lineTotalThb);
    units += qty;
    netRevenueExVatThb += exVat;
    if (item.unitCostThb != null) {
      knownCostRevenueThb += exVat;
      recordedCostThb += Number(item.unitCostThb) * qty;
    } else {
      unknownCostRevenueThb += exVat;
    }
  }

  const ordersCount = orderAgg._count._all;
  const grossRevenueThb = Number(orderAgg._sum.totalAmountThb ?? 0);
  const grossProfitThb = round2(knownCostRevenueThb - recordedCostThb);

  return {
    ordersCount,
    units,
    grossRevenueThb: round2(grossRevenueThb),
    netRevenueExVatThb: round2(netRevenueExVatThb),
    vatThb: round2(Number(orderAgg._sum.vatAmountThb ?? 0)),
    discountThb: round2(Number(orderAgg._sum.discountThb ?? 0)),
    promotionDiscountThb: round2(Number(orderAgg._sum.promotionDiscountThb ?? 0)),
    refundedThb: round2(Number(refundAgg._sum.amountThb ?? 0)),
    knownCostRevenueThb: round2(knownCostRevenueThb),
    unknownCostRevenueThb: round2(unknownCostRevenueThb),
    grossProfitThb,
    profitCoveragePct:
      netRevenueExVatThb > 0 ? Math.round((knownCostRevenueThb / netRevenueExVatThb) * 100) : 0,
    refundCostRecovery: 'unknown',
    paymentFees: 'unavailable',
    averageOrderValueThb: ordersCount > 0 ? round2(grossRevenueThb / ordersCount) : 0,
  };
}
