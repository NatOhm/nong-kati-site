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
import {
  classifyOrderPayment,
  classifyTopUpPayment,
} from '@/lib/payment/evidence';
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
  /** Recognised revenue whose only provider attempt has not settled yet. */
  pendingVerificationRevenueThb: number;
  pendingVerificationOrders: number;
  /** Recognised revenue with failed provider attempt(s) only. */
  failedAttemptRevenueThb: number;
  failedAttemptOrders: number;
  /** Deposits whose provider affirmatively settled the transfer. */
  walletDepositsVerifiedThb: number;
  walletDepositsVerifiedCount: number;
  /** Deposits a member of staff confirmed by hand — real credit, no provider proof. */
  walletDepositsManualThb: number;
  walletDepositsManualCount: number;
  /** Top-ups still waiting for review (never incoming money). */
  pendingTopUpThb: number;
  pendingTopUpCount: number;
  /** Failed top-up attempts in the range (never incoming money). */
  failedTopUpThb: number;
  failedTopUpCount: number;
  /** External payments + provider-verified deposits only. */
  verifiedIncomingCashThb: number;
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
 * Payment provenance has ONE owner — `src/lib/payment/evidence.ts`.
 *
 * The old local classifier called any non-`manual` attempt "external" without
 * reading its status, so a FAILED provider attempt on a revenue-status order
 * was printed as received money, and an order an administrator settled by hand
 * on a provider attempt inherited provider provenance. Both are fixed in the
 * shared classifier, which the summary, ledger and dashboard all call.
 */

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

  const [orderAgg, items, refundAgg, orders, completedTopUps, pendingTopUps, failedTopUps] =
    await Promise.all([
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
    // Payment provenance per revenue order. Every attempt is read WITH its
    // status: a pending or failed attempt must never be counted as settled
    // money (NK04-01), and a manual settlement marker must be visible so it
    // cannot inherit provider provenance (NK03-01).
    prisma.order.findMany({
      where,
      select: {
        totalAmountThb: true,
        paymentMethod: true,
        paymentAttempts: {
          select: {
            status: true,
            gatewayName: true,
            slipVerifiedRef: true,
            slipVerifiedBy: true,
            webhookSignatureValid: true,
          },
        },
      },
    }),
    // Wallet deposits are money IN, but at top-up time — never at purchase.
    // Rows carry their provenance marker so provider, manual and historical
    // credits are separated instead of sharing one "verified" label.
    prisma.topUpLog.findMany({
      where: { status: 'completed', amountThb: { gt: 0 }, ...topupDateFilter },
      select: {
        amountThb: true,
        method: true,
        status: true,
        slipVerifiedRef: true,
        slipVerifiedBy: true,
      },
    }),
    // Pending and failed top-ups are shown as their own states. Neither is
    // incoming money.
    prisma.topUpLog.aggregate({
      where: { status: 'pending', amountThb: { gt: 0 }, ...topupDateFilter },
      _sum: { amountThb: true },
      _count: { _all: true },
    }),
    prisma.topUpLog.aggregate({
      where: { status: 'failed', amountThb: { gt: 0 }, ...topupDateFilter },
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
  // Recognised revenue whose provider attempt has not settled. It is still a
  // recognised sale, so it stays in `unverifiedRevenueThb` — named separately
  // so a reader can tell "pending" from "nobody knows".
  let pendingVerificationOrders = 0;
  let pendingVerificationRevenueThb = 0;
  let failedAttemptOrders = 0;
  let failedAttemptRevenueThb = 0;

  for (const order of orders) {
    const amount = Number(order.totalAmountThb);
    // ONE classifier for summary, ledger and dashboard. A manual settlement is
    // an operator's confirmation — never independent provider proof.
    switch (classifyOrderPayment(order)) {
      case 'complimentary':
        complimentaryOrders += 1;
        break;
      case 'internal_wallet':
        walletOrders += 1;
        walletFundedSalesThb += amount;
        break;
      case 'provider_verified':
        externalOrders += 1;
        externalReceivedThb += amount;
        break;
      case 'manual_confirmed':
        manualClaimOrders += 1;
        manualClaimThb += amount;
        break;
      case 'pending_verification':
        pendingVerificationOrders += 1;
        pendingVerificationRevenueThb += amount;
        unclassifiedOrders += 1;
        unclassifiedRevenueThb += amount;
        break;
      case 'failed_attempt':
        failedAttemptOrders += 1;
        failedAttemptRevenueThb += amount;
        unclassifiedOrders += 1;
        unclassifiedRevenueThb += amount;
        break;
      case 'unverified_historical':
      default:
        unclassifiedOrders += 1;
        unclassifiedRevenueThb += amount;
        break;
    }
  }

  let walletDepositsThb = 0;
  let walletDepositsCount = 0;
  let walletDepositsVerifiedThb = 0;
  let walletDepositsVerifiedCount = 0;
  let walletDepositsManualThb = 0;
  let walletDepositsManualCount = 0;
  let walletDepositsUnverifiedThb = 0;
  let walletDepositsUnverifiedCount = 0;
  let adminGrantedCreditThb = 0;
  let refundCreditThb = 0;

  for (const row of completedTopUps) {
    const amount = Number(row.amountThb);
    switch (classifyTopUpPayment(row)) {
      case 'admin_credit':
        adminGrantedCreditThb += amount;
        break;
      case 'refund_credit':
        refundCreditThb += amount;
        break;
      case 'provider_verified':
        walletDepositsVerifiedThb += amount;
        walletDepositsVerifiedCount += 1;
        walletDepositsThb += amount;
        walletDepositsCount += 1;
        break;
      case 'manual_confirmed':
        walletDepositsManualThb += amount;
        walletDepositsManualCount += 1;
        walletDepositsThb += amount;
        walletDepositsCount += 1;
        break;
      case 'unverified_historical':
      default:
        walletDepositsUnverifiedThb += amount;
        walletDepositsUnverifiedCount += 1;
        walletDepositsThb += amount;
        walletDepositsCount += 1;
        break;
    }
  }

  const pendingTopUpThb = Number(pendingTopUps._sum.amountThb ?? 0);
  const pendingTopUpCount = pendingTopUps._count._all;
  const failedTopUpThb = Number(failedTopUps._sum.amountThb ?? 0);
  const failedTopUpCount = failedTopUps._count._all;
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
    walletDepositsVerifiedThb: round2(walletDepositsVerifiedThb),
    walletDepositsVerifiedCount,
    walletDepositsManualThb: round2(walletDepositsManualThb),
    walletDepositsManualCount,
    walletDepositsUnverifiedThb: round2(walletDepositsUnverifiedThb),
    walletDepositsUnverifiedCount,
    pendingTopUpThb: round2(pendingTopUpThb),
    pendingTopUpCount,
    failedTopUpThb: round2(failedTopUpThb),
    failedTopUpCount,
    verifiedIncomingCashThb: round2(externalReceivedThb + walletDepositsVerifiedThb),
    pendingVerificationRevenueThb: round2(pendingVerificationRevenueThb),
    pendingVerificationOrders,
    failedAttemptRevenueThb: round2(failedAttemptRevenueThb),
    failedAttemptOrders,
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
