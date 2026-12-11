import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { createdAtFilter, resolveRange } from '@/lib/reports/dateRange';
import {
  classifyOrderPayment,
  REVENUE_STATUSES,
  summarizeRange,
  type OrderPaymentClass,
} from '@/lib/reports/financials';
import { WALLET_METHOD_LABEL } from '@/lib/walletCredit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/finance/ledger — transaction-level evidence behind the
 * finance workspace (reports:read, read-only).
 *
 * It reads only. Every row states its own payment class, so an unverified
 * order can never be read as money received:
 *
 *   external        a provider-settled order payment (proof)
 *   wallet          a wallet purchase (a debit — NOT new external money)
 *   manual_claim    staff typed a bank reference (a claim, not proof)
 *   unclassified    revenue-status row with no payment attempt (legacy)
 *   complimentary   zero-charge delivery (never sales revenue)
 *   deposit         completed customer top-up with provider evidence
 *   deposit_unverified  completed top-up with no provider reference
 *   deposit_pending     a top-up still awaiting review (never counted)
 *   admin_credit    credit granted by staff (no customer money)
 *   refund_credit   refund returned as wallet credit
 *   refund_record   the Refund row that documents a return of money
 *   slip_pending    an order waiting for slip review (never revenue)
 *
 * Totals are computed from the same `classifyOrderPayment` the summary uses,
 * and the response also carries `summarizeRange` so the page can compare.
 *
 * Query: ?range=today|7d|30d|90d|month|prev_month|year|all|custom&from=&to=
 */
const DEPOSIT_METHODS = ['bank_transfer', 'promptpay', 'credit_card', 'manual', 'slip'];
const ROW_LIMIT = 200;

export type LedgerKind =
  | 'external'
  | 'wallet'
  | 'manual_claim'
  | 'unclassified'
  | 'complimentary'
  | 'deposit'
  | 'deposit_unverified'
  | 'deposit_pending'
  | 'admin_credit'
  | 'refund_credit'
  | 'refund_record'
  | 'slip_pending';

export interface LedgerRow {
  id: string;
  kind: LedgerKind;
  at: string;
  reference: string;
  orderId: string | null;
  amountThb: number;
  method: string | null;
  methodLabel: string | null;
  verification: 'provider' | 'wallet' | 'manual' | 'none' | 'pending' | 'credit';
  verificationLabel: string;
  evidence: string;
  source: string;
}

const ORDER_KIND: Record<Exclude<OrderPaymentClass, 'complimentary'>, LedgerKind> = {
  external: 'external',
  wallet: 'wallet',
  manual_claim: 'manual_claim',
  unclassified: 'unclassified',
};

const VERIFICATION_OF: Record<OrderPaymentClass, LedgerRow['verification']> = {
  external: 'provider',
  wallet: 'wallet',
  manual_claim: 'manual',
  unclassified: 'none',
  complimentary: 'none',
};

export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'reports:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  const url = new URL(req.url);
  const range = resolveRange(
    url.searchParams.get('range') ?? '30d',
    url.searchParams.get('from'),
    url.searchParams.get('to'),
  );
  const dateFilter = createdAtFilter(range);
  const orderWhere = {
    status: { in: [...REVENUE_STATUSES] },
    ...(dateFilter.gte ? { createdAt: dateFilter } : {}),
  };
  const topupWhere = {
    amountThb: { gt: 0 },
    ...(dateFilter.gte ? { createdAt: dateFilter } : {}),
  };

  // Rows first: the summary is only for comparison, and a failed row read
  // must not leave a second rejected promise unhandled.
  const [orders, topups, refunds, pendingSlips] = await Promise.all([
    prisma.order.findMany({
      where: orderWhere,
      orderBy: { createdAt: 'desc' },
      take: ROW_LIMIT,
      select: {
        id: true,
        orderNumber: true,
        totalAmountThb: true,
        paymentMethod: true,
        status: true,
        createdAt: true,
        paymentAttempts: { select: { gatewayName: true } },
      },
    }),
    prisma.topUpLog.findMany({
      where: topupWhere,
      orderBy: { createdAt: 'desc' },
      take: ROW_LIMIT,
      select: {
        id: true,
        amountThb: true,
        method: true,
        status: true,
        reference: true,
        slipVerifiedRef: true,
        createdAt: true,
        customer: { select: { email: true } },
      },
    }),
    prisma.refund.findMany({
      where: dateFilter.gte ? { createdAt: dateFilter } : {},
      orderBy: { createdAt: 'desc' },
      take: ROW_LIMIT,
      select: {
        id: true,
        amountThb: true,
        gatewayRefundReference: true,
        reasonCategory: true,
        codesVoidedCount: true,
        createdAt: true,
        order: { select: { id: true, orderNumber: true } },
      },
    }),
    prisma.order.findMany({
      where: {
        status: { in: ['pending_payment', 'expired'] },
        slipImageUrl: { not: null },
        ...(dateFilter.gte ? { createdAt: dateFilter } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: ROW_LIMIT,
      select: { id: true, orderNumber: true, totalAmountThb: true, createdAt: true },
    }),
  ]);
  const summary = await summarizeRange(range);

  const rows: LedgerRow[] = [];

  for (const order of orders) {
    const cls = classifyOrderPayment(order);
    const kind: LedgerKind = cls === 'complimentary' ? 'complimentary' : ORDER_KIND[cls];
    const gateway =
      order.paymentAttempts.find((a) => a.gatewayName !== null && a.gatewayName !== 'manual')
        ?.gatewayName ?? null;
    rows.push({
      id: `order:${order.id}`,
      kind,
      at: order.createdAt.toISOString(),
      reference: order.orderNumber,
      orderId: order.id,
      amountThb: Number(order.totalAmountThb),
      method: order.paymentMethod,
      methodLabel: order.paymentMethod,
      verification: VERIFICATION_OF[cls],
      verificationLabel:
        cls === 'external'
          ? gateway
            ? `ยืนยันโดยผู้ให้บริการ (${gateway})`
            : 'ยืนยันโดยผู้ให้บริการ'
          : cls === 'wallet'
            ? 'จ่ายด้วยเครดิตกระเป๋า'
            : cls === 'manual_claim'
              ? 'แอดมินบันทึกอ้างอิงเอง'
              : cls === 'complimentary'
                ? 'ไม่มียอดชำระ'
                : 'ไม่มีหลักฐานการชำระ',
      evidence:
        cls === 'external'
          ? 'PaymentAttempt ที่สำเร็จจากผู้ให้บริการ'
          : cls === 'wallet'
            ? 'รายการหักเครดิตของลูกค้า'
            : cls === 'manual_claim'
              ? 'เลขอ้างอิงที่พนักงานพิมพ์'
              : cls === 'complimentary'
                ? 'ยอดรวมเป็นศูนย์'
                : 'ไม่มี PaymentAttempt',
      source: 'Order + PaymentAttempt',
    });
  }

  for (const t of topups) {
    const method = t.method;
    const isCredit = method === 'admin_credit';
    const isRefund = method === 'refund_credit';
    const isDeposit = DEPOSIT_METHODS.includes(method);
    const verified = Boolean(t.slipVerifiedRef);
    const kind: LedgerKind = isCredit
      ? 'admin_credit'
      : isRefund
        ? 'refund_credit'
        : t.status === 'pending'
          ? 'deposit_pending'
          : isDeposit && !verified && ['bank_transfer', 'manual', 'slip'].includes(method)
            ? 'deposit_unverified'
            : 'deposit';
    rows.push({
      id: `topup:${t.id}`,
      kind,
      at: t.createdAt.toISOString(),
      reference: t.reference ?? t.id.slice(0, 12),
      orderId: null,
      amountThb: Number(t.amountThb),
      method,
      methodLabel: WALLET_METHOD_LABEL[method] ?? method,
      verification:
        kind === 'deposit'
          ? 'provider'
          : kind === 'deposit_pending'
            ? 'pending'
            : kind === 'admin_credit' || kind === 'refund_credit'
              ? 'credit'
              : 'none',
      verificationLabel:
        kind === 'deposit'
          ? verified
            ? 'ตรวจสลิปอัตโนมัติแล้ว'
            : 'ผู้ให้บริการยืนยันการชำระ'
          : kind === 'deposit_pending'
            ? 'ยังรอตรวจสอบ'
            : kind === 'admin_credit'
              ? 'เครดิตที่ร้านมอบให้'
              : kind === 'refund_credit'
                ? 'คืนเป็นเครดิต'
                : 'ไม่มีหลักฐานการโอน',
      evidence: verified
        ? `slipVerifiedRef ${t.slipVerifiedRef}`
        : t.reference
          ? `reference ${t.reference}`
          : 'ไม่มีเลขอ้างอิง',
      source: 'TopUpLog',
    });
  }

  for (const r of refunds) {
    const toCredit = r.gatewayRefundReference === 'wallet-credit';
    rows.push({
      id: `refund:${r.id}`,
      kind: 'refund_record',
      at: r.createdAt.toISOString(),
      reference: r.order.orderNumber,
      orderId: r.order.id,
      amountThb: Number(r.amountThb),
      method: toCredit ? 'wallet' : 'gateway',
      methodLabel: toCredit ? 'คืนเป็นเครดิตกระเป๋า' : 'คืนผ่านช่องทางเดิม',
      verification: 'manual',
      verificationLabel: toCredit ? 'บันทึกโดยแอดมิน' : `อ้างอิง ${r.gatewayRefundReference}`,
      evidence: `void โค้ด ${r.codesVoidedCount} รายการ · เหตุผล ${r.reasonCategory}`,
      source: 'Refund',
    });
  }

  for (const o of pendingSlips) {
    rows.push({
      id: `slip:${o.id}`,
      kind: 'slip_pending',
      at: o.createdAt.toISOString(),
      reference: o.orderNumber,
      orderId: o.id,
      amountThb: Number(o.totalAmountThb),
      method: null,
      methodLabel: null,
      verification: 'pending',
      verificationLabel: 'รอตรวจสลิป',
      evidence: 'อัปโหลดสลิปแล้ว ยังไม่มีผลยืนยัน',
      source: 'Order.slipImageUrl',
    });
  }

  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const totals: Record<string, number> = {};
  for (const row of rows) totals[row.kind] = (totals[row.kind] ?? 0) + row.amountThb;
  for (const key of Object.keys(totals)) totals[key] = Math.round(totals[key]! * 100) / 100;

  return NextResponse.json({
    period: {
      preset: range.preset,
      labelTh: range.labelTh,
      fromDay: range.fromDay,
      toDay: range.toDay,
    },
    rows: rows.slice(0, ROW_LIMIT),
    truncated: rows.length > ROW_LIMIT,
    totals,
    pendingSlip: {
      count: pendingSlips.length,
      valueThb:
        Math.round(pendingSlips.reduce((sum, o) => sum + Number(o.totalAmountThb), 0) * 100) / 100,
    },
    summary: {
      grossRevenue: summary.grossRevenueThb,
      externalReceived: summary.externalReceivedThb,
      walletFundedSales: summary.walletFundedSalesThb,
      manualClaim: summary.manualClaimThb,
      unclassifiedRevenue: summary.unclassifiedRevenueThb,
      walletDeposits: summary.walletDepositsThb,
      walletDepositsUnverified: summary.walletDepositsUnverifiedThb,
      adminGrantedCredit: summary.adminGrantedCreditThb,
      refundCredit: summary.refundCreditThb,
      totalIncomingCash: summary.totalIncomingCashThb,
      unverifiedRevenue: summary.unverifiedRevenueThb,
      grossProfit: summary.grossProfitThb,
      knownCostRevenue: summary.knownCostRevenueThb,
      unknownCostRevenue: summary.unknownCostRevenueThb,
      recordedCost: summary.recordedCostThb,
      profitCoveragePct: summary.profitCoveragePct,
      ordersCount: summary.ordersCount,
      walletDepositsCount: summary.walletDepositsCount,
      walletDepositsUnverifiedCount: summary.walletDepositsUnverifiedCount,
    },
  });
}
