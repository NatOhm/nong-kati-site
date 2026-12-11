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
 *  - Recognised sales and money actually received are DIFFERENT numbers. An
 *    order can reach a revenue status by an administrator marking it paid by
 *    hand, or by legacy data that carries no payment attempt at all; neither
 *    proves a customer paid. A manually typed bank reference is an operator
 *    assertion, NOT independent evidence, so it never becomes "received".
 *    Only a succeeded PROVIDER attempt counts as external money.
 *  - A wallet-funded purchase creates no new incoming cash: the money arrived
 *    when the wallet was topped up. Deposits are therefore reported separately
 *    from product sales and from each other, so one top-up followed by a wallet
 *    purchase can never be counted twice (2026-12-07 client feedback).
 *  - Complimentary / zero-charge deliveries are counted but never create
 *    sales revenue. Legacy rows without provenance are "unclassified".
 *    Unproven rows stay visible — never silently dropped and never rewritten
 *    (FIN-01).
 */
import { prisma } from '@/lib/db';
import { createdAtFilter, type ResolvedRange } from '@/lib/reports/dateRange';

export const REVENUE_STATUSES = ['payment_confirmed', 'code_delivered', 'completed'] as const;

export interface FinancialSummary {
  ordersCount: number;
  units: number;
  /** Recognised sales value (VAT-inclusive) — accounting revenue, not cash. */
  grossRevenueThb: number;
  /** External money proven by a succeeded PROVIDER attempt (not manual). */
  externalReceivedThb: number;
  externalOrders: number;
  /** Wallet-funded purchases. A debit: no new incoming cash at this moment. */
  walletFundedSalesThb: number;
  walletOrders: number;
  /** Manual settlements (bank reference typed by staff) — claim, not proof. */
  manualClaimThb: number;
  manualClaimOrders: number;
  /** Revenue-status rows with no payment attempt at all (legacy). */
  unclassifiedRevenueThb: number;
  unclassifiedOrders: number;
  /** Zero-charge deliveries (admin-granted / complimentary). Never revenue. */
  complimentaryOrders: number;
  /** Completed customer top-ups in the range — external money into wallets. */
  walletDepositsThb: number;
  walletDepositsCount: number;
  /** Deposits credited without a trustworthy provider reference (historical). */
  walletDepositsUnverifiedThb: number;
  walletDepositsUnverifiedCount: number;
  /** Credit granted by staff (admin_credit) — not customer money. */
  adminGrantedCreditThb: number;
  /** Refunds returned as wallet credit — money going back, not coming in. */
  refundCreditThb: number;
  /** External payments received for orders in this range (no deposits). */
  cashReceivedThb: number;
  /** True money in from customers = external payments + wallet deposits. */
  totalIncomingCashThb: number;
  /** Everything with no independent proof = manual claims + unclassified. */
  unverifiedRevenueThb: number;
  unverifiedOrders: number;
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
  /** Recorded product cost of the units sold (snapshot × quantity). */
  recordedCostThb: number;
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

/**
 * How one revenue-status order's money arrived. ONE owner, used by the summary
 * above and by the finance ledger drill-down, so a row and a total can never
 * be classified by two different rules.
 */
export type OrderPaymentClass =
  | 'external'
  | 'wallet'
  | 'manual_claim'
  | 'unclassified'
  | 'complimentary';

export interface OrderPaymentSource {
  totalAmountThb: unknown;
  paymentMethod: string | null;
  paymentAttempts: { gatewayName: string | null }[];
}

export function classifyOrderPayment(order: OrderPaymentSource): OrderPaymentClass {
  if (Number(order.totalAmountThb) <= 0) return 'complimentary';
  if (order.paymentMethod === 'wallet') return 'wallet';
  // Only a provider-authorised attempt proves external money arrived.
  if (order.paymentAttempts.some((a) => a.gatewayName !== 'manual')) return 'external';
  if (order.paymentAttempts.some((a) => a.gatewayName === 'manual')) return 'manual_claim';
  return 'unclassified';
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

  const topupDateFilter = dateFilter.gte || dateFilter.lt ? { createdAt: dateFilter } : {};
  const depositMethods = ['bank_transfer', 'promptpay', 'credit_card', 'manual', 'slip'];

  const [orderAgg, items, refundAgg, orders, topupGroups, unverifiedTopupAgg] = await Promise.all([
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
    // Payment provenance per revenue order. Kept to the three fields the
    // classification needs so an all-time range stays one cheap query.
    prisma.order.findMany({
      where,
      select: {
        totalAmountThb: true,
        paymentMethod: true,
        paymentAttempts: {
          where: { status: 'succeeded' },
          select: { gatewayName: true, slipVerifiedRef: true },
        },
      },
    }),
    // Wallet deposits are money IN, but at top-up time — never at purchase.
    prisma.topUpLog.groupBy({
      by: ['method'],
      where: { status: 'completed', amountThb: { gt: 0 }, ...topupDateFilter },
      _sum: { amountThb: true },
      _count: { _all: true },
    }),
    // Historical tops-ups completed by staff carry no provider reference; the
    // credited balance is real, the provenance is not. Reported separately.
    prisma.topUpLog.aggregate({
      where: {
        status: 'completed',
        amountThb: { gt: 0 },
        slipVerifiedRef: null,
        method: { in: ['bank_transfer', 'manual', 'slip'] },
        ...topupDateFilter,
      },
      _sum: { amountThb: true },
      _count: { _all: true },
    }),
  ]);

  let externalReceivedThb = 0;
  let externalOrders = 0;
  let walletFundedSalesThb = 0;
  let walletOrders = 0;
  let manualClaimThb = 0;
  let manualClaimOrders = 0;
  let unclassifiedRevenueThb = 0;
  let unclassifiedOrders = 0;
  let complimentaryOrders = 0;
  for (const order of orders) {
    const amount = Number(order.totalAmountThb);
    // One classifier for summary and drill-down. A manual settlement is an
    // operator's typed reference — a claim, never independent proof.
    switch (classifyOrderPayment(order)) {
      case 'complimentary':
        complimentaryOrders += 1;
        break;
      case 'wallet':
        walletOrders += 1;
        walletFundedSalesThb += amount;
        break;
      case 'external':
        externalOrders += 1;
        externalReceivedThb += amount;
        break;
      case 'manual_claim':
        manualClaimOrders += 1;
        manualClaimThb += amount;
        break;
      case 'unclassified':
        unclassifiedOrders += 1;
        unclassifiedRevenueThb += amount;
        break;
    }
  }

  let walletDepositsThb = 0;
  let walletDepositsCount = 0;
  let adminGrantedCreditThb = 0;
  let refundCreditThb = 0;
  for (const group of topupGroups) {
    const sum = Number(group._sum.amountThb ?? 0);
    if (depositMethods.includes(group.method)) {
      walletDepositsThb += sum;
      walletDepositsCount += group._count._all;
    } else if (group.method === 'admin_credit') {
      adminGrantedCreditThb += sum;
    } else if (group.method === 'refund_credit') {
      refundCreditThb += sum;
    }
  }
  const walletDepositsUnverifiedThb = Number(unverifiedTopupAgg._sum.amountThb ?? 0);
  const walletDepositsUnverifiedCount = unverifiedTopupAgg._count._all;
  const unverifiedRevenueThb = manualClaimThb + unclassifiedRevenueThb;
  const unverifiedOrders = manualClaimOrders + unclassifiedOrders;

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
    // A wallet debit is not incoming cash; deposits are money that arrived
    // earlier. Keeping them apart is what makes a top-up + spend pair count
    // exactly once.
    cashReceivedThb: round2(externalReceivedThb),
    totalIncomingCashThb: round2(externalReceivedThb + walletDepositsThb),
    externalReceivedThb: round2(externalReceivedThb),
    externalOrders,
    walletFundedSalesThb: round2(walletFundedSalesThb),
    walletOrders,
    manualClaimThb: round2(manualClaimThb),
    manualClaimOrders,
    unclassifiedRevenueThb: round2(unclassifiedRevenueThb),
    unclassifiedOrders,
    complimentaryOrders,
    walletDepositsThb: round2(walletDepositsThb),
    walletDepositsCount,
    walletDepositsUnverifiedThb: round2(walletDepositsUnverifiedThb),
    walletDepositsUnverifiedCount,
    adminGrantedCreditThb: round2(adminGrantedCreditThb),
    refundCreditThb: round2(refundCreditThb),
    unverifiedRevenueThb: round2(unverifiedRevenueThb),
    unverifiedOrders,
    netRevenueExVatThb: round2(netRevenueExVatThb),
    vatThb: round2(Number(orderAgg._sum.vatAmountThb ?? 0)),
    discountThb: round2(Number(orderAgg._sum.discountThb ?? 0)),
    promotionDiscountThb: round2(Number(orderAgg._sum.promotionDiscountThb ?? 0)),
    refundedThb: round2(Number(refundAgg._sum.amountThb ?? 0)),
    knownCostRevenueThb: round2(knownCostRevenueThb),
    unknownCostRevenueThb: round2(unknownCostRevenueThb),
    recordedCostThb: round2(recordedCostThb),
    grossProfitThb,
    profitCoveragePct:
      netRevenueExVatThb > 0 ? Math.round((knownCostRevenueThb / netRevenueExVatThb) * 100) : 0,
    refundCostRecovery: 'unknown',
    paymentFees: 'unavailable',
    averageOrderValueThb: ordersCount > 0 ? round2(grossRevenueThb / ordersCount) : 0,
  };
}
