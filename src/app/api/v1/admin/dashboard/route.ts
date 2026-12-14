import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission, maskEmail } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { LOW_STOCK_THRESHOLD } from '@/lib/lowStock';
import { computeAvailability, sumAvailability } from '@/lib/availability';
import { readPendingUnpaidDemand } from '@/lib/holds';
import { bangkokDayStart, bangkokMonthStart } from '@/lib/bangkokTime';
import { resolveRange } from '@/lib/reports/dateRange';
import { summarizeRange, REVENUE_STATUSES } from '@/lib/reports/financials';
import { revenueSeries } from '@/lib/reports/revenueSeries';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/dashboard — real analytics replacing src/api/analytics.ts
 * mocks (client list: สรุปยอดขาย, รายงานบัญชีและกำไร, รายงานสต๊อก, สถิติลูกค้า).
 * Requires dashboard:read — NOT reports:read. The dashboard is the landing
 * page for every operational role, so gating it behind reports:read meant
 * catalogue/order/support managers were shown no menu entry and then 403'd.
 * Keeping the two permissions separate stops the dashboard from becoming a
 * back door into Analytics & Reports.
 *
 * Query: ?range=today|7d|30d|90d|month|prev_month|year|all|custom&from=&to=
 * All money metrics follow the resolved Bangkok-time window. The fixed
 * "revenueThisMonth" comparison panel intentionally does not.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'dashboard:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const url = new URL(req.url);
  const range = resolveRange(
    url.searchParams.get('range') ?? 'all',
    url.searchParams.get('from'),
    url.searchParams.get('to'),
  );

  const today = bangkokDayStart(0);
  const month = bangkokMonthStart();
  const rangeFilter = range.from || range.to
    ? {
        ...(range.from ? { gte: range.from } : {}),
        ...(range.to ? { lt: range.to } : {}),
      }
    : null;

  // Awaited first: if the summary query fails, the remaining aggregate
  // promises must not be created and left unhandled.
  const summary = await summarizeRange(range);
  // "Today" money answers a different question from the selected range, so it
  // gets its own summary: recognised sales vs money actually received. FIN-01:
  // an order an admin marked paid, or a legacy row with no payment attempt,
  // must not appear as cash received.
  const todaySummary = range.preset === 'today' ? summary : await summarizeRange(resolveRange('today'));

  const [
    todayAgg,
    monthAgg,
    statusCounts,
    monthVatAgg,
    refundsAgg,
    monthRefundsAgg,
    paymentGroups,
    series,
    topItemGroups,
  ] = await Promise.all([
    prisma.order.aggregate({
      where: { createdAt: { gte: today }, status: { in: [...REVENUE_STATUSES] } },
      _count: { _all: true },
      _sum: { totalAmountThb: true },
    }),
    prisma.order.aggregate({
      where: { createdAt: { gte: month }, status: { in: [...REVENUE_STATUSES] } },
      _count: { _all: true },
      _sum: { totalAmountThb: true, discountThb: true },
    }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.aggregate({
      where: { createdAt: { gte: month }, status: 'completed', vatEnabled: true },
      _sum: { vatAmountThb: true },
    }),
    prisma.refund.aggregate({ _sum: { amountThb: true } }),
    prisma.refund.aggregate({
      where: { createdAt: { gte: month } },
      _sum: { amountThb: true },
    }),
    prisma.order.groupBy({
      by: ['paymentMethod'],
      where: { status: { in: [...REVENUE_STATUSES] }, ...(rangeFilter ? { createdAt: rangeFilter } : {}) },
      _count: { _all: true },
      _sum: { totalAmountThb: true },
    }),
    revenueSeries(range),
    prisma.orderItem.groupBy({
      by: ['variantId', 'productNameTh'],
      where: { order: { status: { in: [...REVENUE_STATUSES] }, ...(rangeFilter ? { createdAt: rangeFilter } : {}) } },
      _sum: { quantity: true, lineTotalThb: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 8,
    }),
  ]);

  const statusCount = (s: string) => statusCounts.find((x) => x.status === s)?._count._all ?? 0;

  // Status cards are TIME-SCOPED: today counts re-aggregate within the window.
  const todayStatusGroups = await prisma.order.groupBy({
    by: ['status'],
    where: { createdAt: { gte: today } },
    _count: { _all: true },
  });
  const todayStatusCount = (s: string) =>
    todayStatusGroups.find((x) => x.status === s)?._count._all ?? 0;

  const localDayKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayKey = localDayKey(today);
  const revenueByDay = series.map((b) => ({
    date: b.key,
    revenue: b.revenue,
    isToday: b.key === todayKey,
  }));

  const revenueByPaymentMethod = paymentGroups
    .filter((p) => p.paymentMethod !== null)
    .map((p) => ({
      method: p.paymentMethod as string,
      count: p._count._all,
      total: Number(p._sum.totalAmountThb ?? 0),
    }));

  const [totalCustomers, activeCustomers, newCustomers, newCustomersInRange, repeatBase] =
    await Promise.all([
      prisma.customer.count(),
      prisma.customer.count({ where: { orders: { some: { status: 'completed' } } } }),
      prisma.customer.count({ where: { createdAt: { gte: month } } }),
      prisma.customer.count({
        where: { createdAt: rangeFilter ? rangeFilter : { gte: new Date(0) } },
      }),
      prisma.customer.findMany({
        select: { _count: { select: { orders: { where: { status: 'completed' } } } } },
        orderBy: { createdAt: 'asc' },
        take: 500,
      }),
    ]);

  // Stock — three numbers, not one (PIX-I01). Read-only: writes nothing.
  const stockRows = await prisma.productVariant.findMany({
    select: {
      id: true,
      productId: true,
      label: true,
      stock: true,
      isActive: true,
      product: { select: { name: true, isActive: true } },
      _count: { select: { giftCodes: { where: { status: 'available' } } } },
    },
  });
  const stockDemand = await readPendingUnpaidDemand(stockRows.map((v) => v.id));
  const stockAvailability = stockRows.map((v) => ({
    row: v,
    availability: computeAvailability({
      nominalStock: v.stock,
      readyInventory: v._count.giftCodes,
      pendingUnpaidDemand: stockDemand.byVariant.get(v.id) ?? 0,
    }),
  }));
  const stockTotals = sumAvailability(stockAvailability.map((r) => r.availability));
  const lowStock = stockAvailability
    .filter((r) => r.row.isActive && r.availability.estimatedAvailable <= LOW_STOCK_THRESHOLD)
    .sort((a, b) => a.availability.estimatedAvailable - b.availability.estimatedAvailable)
    .slice(0, 8);
  // The count behind the shortcut must use the SAME unit as /management/
  // inventory, which counts active PRODUCT rows whose summed estimate is low —
  // not variants, and not the display list capped at eight (the old
  // `lowStock.length` printed "8" beside a page that showed 30).
  const lowStockByProduct = new Map<string, number>();
  for (const r of stockAvailability) {
    if (!r.row.product.isActive) continue;
    lowStockByProduct.set(
      r.row.productId,
      (lowStockByProduct.get(r.row.productId) ?? 0) + r.availability.estimatedAvailable,
    );
  }
  const lowStockAlerts = [...lowStockByProduct.values()].filter(
    (available) => available <= LOW_STOCK_THRESHOLD,
  ).length;

  const canSeeFullPii = check.payload?.perms.includes('customers:read:full') ?? false;

  const recentOrders = await prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      orderNumber: true,
      customerEmail: true,
      status: true,
      paymentMethod: true,
      totalAmountThb: true,
      createdAt: true,
      items: { select: { productNameTh: true }, take: 1 },
    },
  });

  const grossRevenue = summary.grossRevenueThb;
  const discounts = summary.discountThb + summary.promotionDiscountThb;
  const refundAmount = summary.refundedThb;
  const completedOrders = summary.ordersCount;
  const averageOrderValue = summary.averageOrderValueThb;

  const promptpayRevenue =
    revenueByPaymentMethod.find((p) => p.method === 'promptpay')?.total ?? 0;
  const promptpaySharePct =
    grossRevenue > 0 ? Math.round((promptpayRevenue / grossRevenue) * 100) : 0;

  const monthGross = Number(monthAgg._sum.totalAmountThb ?? 0);
  const monthDiscount = Number(monthAgg._sum.discountThb ?? 0);
  const monthVat = Math.round(Number(monthVatAgg._sum.vatAmountThb ?? 0) * 100) / 100;
  const monthRefund = Number(monthRefundsAgg._sum.amountThb ?? 0);

  // All-time VAT collected — historical saved amounts, never today's rate.
  const vatGroups = await prisma.order.groupBy({
    by: ['vatEnabled'],
    where: { status: 'completed', vatEnabled: true },
    _sum: { vatAmountThb: true },
  });
  const vatCollected = Math.round(
    vatGroups.reduce((sum, group) => sum + Number(group._sum.vatAmountThb ?? 0), 0) * 100,
  ) / 100;

  const repeatCustomers = repeatBase.filter((c) => (c._count?.orders ?? 0) >= 2).length;
  const activeBase = Math.max(activeCustomers, 1);
  const averageOrdersPerCustomer = Math.round((completedOrders / activeBase) * 10) / 10;
  const averageCustomerLifetimeValue = Math.round((grossRevenue / activeBase) * 100) / 100;
  const returningCustomerRate = Math.round((repeatCustomers / activeBase) * 1000) / 10;

  return NextResponse.json({
    sales: {
      todayOrders: todayAgg._count._all,
      todayRevenue: todaySummary.grossRevenueThb,
      todayCashReceived: todaySummary.cashReceivedThb,
      todayWalletDeposits: todaySummary.walletDepositsThb,
      todayUnverifiedRevenue: todaySummary.unverifiedRevenueThb,
      todayUnverifiedOrders: todaySummary.unverifiedOrders,
      todayCompleted: todayStatusCount('completed'),
      todayFailed: todayStatusCount('expired'),
      pendingManualFulfilment: statusCount('pending_manual_fulfilment'),
      lowStockAlerts,
      weekOrders: summary.ordersCount,
      weekRevenue: summary.grossRevenueThb,
      monthOrders: monthAgg._count._all,
      monthRevenue: monthGross,
      rangeOrders: summary.ordersCount,
      rangeRevenue: summary.grossRevenueThb,
    },
    period: {
      preset: range.preset,
      labelTh: range.labelTh,
      fromDay: range.fromDay,
      toDay: range.toDay,
      bucket: range.bucket,
    },
    revenue: {
      grossRevenue,
      // Legacy field kept for the existing panel: gross minus recorded discounts.
      netRevenue: grossRevenue - discounts,
      // The profit basis: recorded ex-VAT net revenue.
      netRevenueExVat: summary.netRevenueExVatThb,
      vatCollected: summary.vatThb,
      refundAmount,
      // Money actually received in the range (FIN-01, 2026-12-07):
      //  - cashReceived = external payments proven by a provider attempt.
      //  - walletDeposits = completed top-ups (money in at top-up time).
      //  - walletFundedSales = purchases paid from the wallet — a debit, NOT
      //    new cash (the money was counted at deposit).
      //  - manualClaim / unclassified = recognised sales without proof.
      cashReceived: summary.cashReceivedThb,
      verifiedReceived: summary.externalReceivedThb,
      verifiedOrders: summary.externalOrders,
      walletReceived: summary.walletFundedSalesThb,
      walletOrders: summary.walletOrders,
      walletDeposits: summary.walletDepositsThb,
      walletDepositsCount: summary.walletDepositsCount,
      // Provenance split (NK04-02/NK04-03): provider-verified, staff-confirmed
      // and unreadable historical credits are three different claims.
      walletDepositsVerified: summary.walletDepositsVerifiedThb,
      walletDepositsVerifiedCount: summary.walletDepositsVerifiedCount,
      walletDepositsManual: summary.walletDepositsManualThb,
      walletDepositsManualCount: summary.walletDepositsManualCount,
      pendingTopUp: summary.pendingTopUpThb,
      pendingTopUpCount: summary.pendingTopUpCount,
      failedTopUp: summary.failedTopUpThb,
      failedTopUpCount: summary.failedTopUpCount,
      verifiedIncomingCash: summary.verifiedIncomingCashThb,
      pendingVerificationRevenue: summary.pendingVerificationRevenueThb,
      pendingVerificationOrders: summary.pendingVerificationOrders,
      failedAttemptRevenue: summary.failedAttemptRevenueThb,
      failedAttemptOrders: summary.failedAttemptOrders,
      walletDepositsUnverified: summary.walletDepositsUnverifiedThb,
      walletDepositsUnverifiedCount: summary.walletDepositsUnverifiedCount,
      adminGrantedCredit: summary.adminGrantedCreditThb,
      totalIncomingCash: summary.totalIncomingCashThb,
      manualClaim: summary.manualClaimThb,
      manualClaimOrders: summary.manualClaimOrders,
      unclassifiedRevenue: summary.unclassifiedRevenueThb,
      unclassifiedOrders: summary.unclassifiedOrders,
      complimentaryOrders: summary.complimentaryOrders,
      recordedCost: summary.recordedCostThb,
      unverifiedRevenue: summary.unverifiedRevenueThb,
      unverifiedOrders: summary.unverifiedOrders,
      discountAmount: summary.discountThb,
      promotionDiscountAmount: summary.promotionDiscountThb,
      averageOrderValue,
      revenueByDay,
      revenueByPaymentMethod,
      promptpaySharePct,
      // Gross profit (never "net profit"): payment fees are not in this schema.
      grossProfit: summary.grossProfitThb,
      knownCostRevenue: summary.knownCostRevenueThb,
      unknownCostRevenue: summary.unknownCostRevenueThb,
      profitCoveragePct: summary.profitCoveragePct,
      refundCostRecovery: summary.refundCostRecovery,
      paymentFees: summary.paymentFees,
      revenueThisMonth: {
        grossRevenue: monthGross,
        netRevenue: monthGross - monthDiscount,
        vatCollected: monthVat,
        discountAmount: monthDiscount,
        refundAmount: monthRefund,
      },
      allTimeVatCollected: vatCollected,
      allTimeRefundAmount: Number(refundsAgg._sum.amountThb ?? 0),
    },
    products: {
      topProducts: topItemGroups.map((t) => ({
        productId: t.variantId,
        name: t.productNameTh,
        totalSold: t._sum.quantity ?? 0,
        totalRevenue: Number(t._sum.lineTotalThb ?? 0),
      })),
    },
    customers: {
      totalCustomers,
      activeCustomers,
      newCustomersThisMonth: newCustomers,
      newCustomersInRange,
      averageOrdersPerCustomer,
      averageCustomerLifetimeValue,
      returningCustomerRate,
    },
    stock: {
      totalUnits: stockTotals.nominalStock,
      nominalUnits: stockTotals.nominalStock,
      readyUnits: stockTotals.readyInventory,
      baseSellableUnits: stockTotals.baseSellable,
      pendingUnpaidDemandUnits: stockTotals.pendingUnpaidDemand,
      estimatedAvailableUnits: stockTotals.estimatedAvailable,
      variantCount: stockRows.length,
      pendingDemandWindowMinutes: stockDemand.window.timeoutMinutes,
      lowStock: lowStock.map(({ row, availability }) => ({
        id: row.id,
        sku: row.label,
        name: row.product.name,
        stock: row.stock,
        ...availability,
        threshold: LOW_STOCK_THRESHOLD,
      })),
    },
    recentOrders: recentOrders.map((o) => ({
      id: o.orderNumber,
      customer: canSeeFullPii ? o.customerEmail : maskEmail(o.customerEmail),
      product: o.items[0]?.productNameTh ?? '—',
      amount: Number(o.totalAmountThb),
      status: o.status,
      time: o.createdAt.toISOString(),
      payment: o.paymentMethod ?? '',
    })),
  });
}
