import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { createdAtFilter, resolveRange } from '@/lib/reports/dateRange';
import { REVENUE_STATUSES, summarizeRange } from '@/lib/reports/financials';
import {
  classifyOrderPayment,
  classifyTopUpPayment,
  isAdminConfirmationMarker,
  verificationOf,
  type PaymentEvidence,
} from '@/lib/payment/evidence';
import { WALLET_METHOD_LABEL } from '@/lib/walletCredit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/admin/finance/ledger — transaction-level evidence behind the
 * finance workspace (reports:read, read-only).
 *
 * It reads only. Every row states its own payment class, so an unverified
 * order can never be read as money received:
 *
 *   external            a provider-settled order payment (proof)
 *   wallet              a wallet purchase (a debit — NOT new external money)
 *   manual_claim        staff confirmed the payment (a claim, not proof)
 *   unclassified        no readable provenance (legacy / no attempt)
 *   complimentary       zero-charge delivery (never sales revenue)
 *   verification_pending a recognised order whose attempt has not settled
 *   failed_payment      only failed provider attempts — never money received
 *   deposit             completed top-up the provider settled (proof)
 *   deposit_manual      completed top-up staff approved by hand
 *   deposit_unverified  completed top-up with no readable provenance
 *   deposit_pending     a top-up still awaiting review (never counted)
 *   deposit_failed      a failed top-up attempt (never counted)
 *   admin_credit        credit granted by staff (no customer money)
 *   refund_credit       refund returned as wallet credit
 *   refund_record       the Refund row that documents a return of money
 *   slip_pending        an order waiting for slip review (never revenue)
 *
 * Totals are computed from the same shared classifier the summary uses, and
 * the response also carries `summarizeRange` so the page can compare.
 *
 * Query: ?range=today|7d|30d|90d|month|prev_month|year|all|custom&from=&to=
 */
const ROW_LIMIT = 200;

export type LedgerKind =
  | 'external'
  | 'wallet'
  | 'manual_claim'
  | 'unclassified'
  | 'complimentary'
  | 'verification_pending'
  | 'failed_payment'
  | 'deposit'
  | 'deposit_manual'
  | 'deposit_unverified'
  | 'deposit_pending'
  | 'deposit_failed'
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
  verification: 'provider' | 'wallet' | 'manual' | 'none' | 'pending' | 'credit' | 'failed';
  verificationLabel: string;
  evidence: string;
  source: string;
}

/** Order evidence → the drill-down class that names it. */
const ORDER_KIND: Record<PaymentEvidence, LedgerKind> = {
  provider_verified: 'external',
  internal_wallet: 'wallet',
  manual_confirmed: 'manual_claim',
  unverified_historical: 'unclassified',
  complimentary: 'complimentary',
  pending_verification: 'verification_pending',
  failed_attempt: 'failed_payment',
  admin_credit: 'unclassified',
  refund_credit: 'unclassified',
};

/** Wallet-credit evidence → the drill-down class that names it. */
const TOPUP_KIND: Record<PaymentEvidence, LedgerKind> = {
  provider_verified: 'deposit',
  manual_confirmed: 'deposit_manual',
  unverified_historical: 'deposit_unverified',
  pending_verification: 'deposit_pending',
  failed_attempt: 'deposit_failed',
  admin_credit: 'admin_credit',
  refund_credit: 'refund_credit',
  internal_wallet: 'deposit_unverified',
  complimentary: 'deposit_unverified',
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
        // Status + settlement marker travel with the gateway: a pending or
        // failed attempt is not settled money, and an administrative marker
        // is not provider provenance (NK03-01 / NK04-01).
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
        slipVerifiedBy: true,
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
    const evidence = classifyOrderPayment(order);
    const kind = ORDER_KIND[evidence];
    // The gateway is only named when a provider actually settled the attempt.
    const gateway =
      order.paymentAttempts.find(
        (a) =>
          a.status === 'succeeded' &&
          a.gatewayName !== null &&
          a.gatewayName !== 'manual' &&
          !isAdminConfirmationMarker(a.slipVerifiedBy),
      )?.gatewayName ?? null;
    rows.push({
      id: `order:${order.id}`,
      kind,
      at: order.createdAt.toISOString(),
      reference: order.orderNumber,
      orderId: order.id,
      amountThb: Number(order.totalAmountThb),
      method: order.paymentMethod,
      methodLabel: order.paymentMethod,
      verification: verificationOf(evidence),
      verificationLabel:
        evidence === 'provider_verified'
          ? gateway
            ? `ยืนยันโดยผู้ให้บริการ (${gateway})`
            : 'ยืนยันโดยผู้ให้บริการ'
          : evidence === 'internal_wallet'
            ? 'จ่ายด้วยเครดิตกระเป๋า'
            : evidence === 'manual_confirmed'
              ? 'แอดมินยืนยันเอง — ไม่ใช่หลักฐานจากผู้ให้บริการ'
              : evidence === 'complimentary'
                ? 'ไม่มียอดชำระ'
                : evidence === 'pending_verification'
                  ? 'รอผลการชำระจากผู้ให้บริการ'
                  : evidence === 'failed_attempt'
                    ? 'ผู้ให้บริการปฏิเสธ/ล้มเหลว — ไม่ใชเงินที่ได้รับ'
                    : 'ไม่มีหลักฐานการชำระ',
      evidence:
        evidence === 'provider_verified'
          ? 'PaymentAttempt ที่สำเร็จจากผู้ให้บริการ'
          : evidence === 'internal_wallet'
            ? 'รายการหักเครดิตของลูกค้า'
            : evidence === 'manual_confirmed'
              ? 'แอดมินยืนยันด้วยสลิป/ยอดเงินเอง'
              : evidence === 'complimentary'
                ? 'ยอดรวมเป็นศูนย์'
                : evidence === 'pending_verification'
                  ? 'PaymentAttempt สถานะ pending'
                  : evidence === 'failed_attempt'
                    ? 'PaymentAttempt ที่ล้มเหลวเท่านั้น'
                    : 'ไม่มี PaymentAttempt ที่ยืนยันได้',
      source: 'Order + PaymentAttempt',
    });
  }

  for (const t of topups) {
    const method = t.method;
    const evidence = classifyTopUpPayment(t);
    const kind = TOPUP_KIND[evidence];
    // `slipVerifiedRef` is a duplicate-prevention claim, NOT proof: manual
    // approval writes the same column, so only the verifier marker names a
    // provider (NK04-03 / NK05-03).
    const providerRef =
      evidence === 'provider_verified' && t.slipVerifiedRef ? t.slipVerifiedRef : null;
    rows.push({
      id: `topup:${t.id}`,
      kind,
      at: t.createdAt.toISOString(),
      reference: t.reference ?? t.id.slice(0, 12),
      orderId: null,
      amountThb: Number(t.amountThb),
      method,
      methodLabel: WALLET_METHOD_LABEL[method] ?? method,
      verification: verificationOf(evidence),
      verificationLabel:
        evidence === 'provider_verified'
          ? 'ผู้ให้บริการยืนยันการชำระ'
          : evidence === 'manual_confirmed'
            ? 'แอดมินยืนยันเอง — ไม่ใช่หลักฐานจากผู้ให้บริการ'
            : evidence === 'pending_verification'
              ? 'ยังรอตรวจสอบ'
              : evidence === 'failed_attempt'
                ? 'รายการล้มเหลว — ไม่ใชเงินที่ได้รับ'
                : evidence === 'admin_credit'
                  ? 'เครดิตที่ร้านมอบให้'
                  : evidence === 'refund_credit'
                    ? 'คืนเป็นเครดิต'
                    : 'ไม่มีหลักฐานการโอน',
      evidence: providerRef
        ? `ยืนยันโดยผู้ให้บริการ · ${providerRef}`
        : t.slipVerifiedRef
          ? 'มีเลขอ้างอิงแต่ไม่มีหลักฐานจากผู้ให้บริการ'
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
      walletDepositsVerified: summary.walletDepositsVerifiedThb,
      walletDepositsVerifiedCount: summary.walletDepositsVerifiedCount,
      walletDepositsManual: summary.walletDepositsManualThb,
      walletDepositsManualCount: summary.walletDepositsManualCount,
      walletDepositsUnverified: summary.walletDepositsUnverifiedThb,
      pendingTopUp: summary.pendingTopUpThb,
      pendingTopUpCount: summary.pendingTopUpCount,
      failedTopUp: summary.failedTopUpThb,
      failedTopUpCount: summary.failedTopUpCount,
      verifiedIncomingCash: summary.verifiedIncomingCashThb,
      pendingVerificationRevenue: summary.pendingVerificationRevenueThb,
      pendingVerificationOrders: summary.pendingVerificationOrders,
      failedAttemptRevenue: summary.failedAttemptRevenueThb,
      failedAttemptOrders: summary.failedAttemptOrders,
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
