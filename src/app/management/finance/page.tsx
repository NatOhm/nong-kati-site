'use client';

/**
 * Admin 3.0 — การเงิน (Phase 05).
 *
 * Three principal sections, in the approved V2 order:
 *   1. ยอดขายสินค้า           — confirmed sales and what is NOT confirmed
 *   2. เงินเข้าที่ตรวจสอบได้   — external money, wallet deposits, credits
 *   3. กำไรขั้นต้น            — known-cost profit and how much cost is missing
 *
 * Every figure comes from the existing Build 749 services
 * (`summarizeRange` through `/api/v1/admin/dashboard` and the read-only
 * `/api/v1/admin/finance/ledger`). This page formats; it never recalculates a
 * financial total and never moves money.
 *
 * Honesty rules carried from the V2 corrections:
 *  - slip-pending order value is shown beside confirmed sales, never inside it;
 *  - wallet spending is a debit, not new external money;
 *  - gross profit is labelled calculable-only, never net profit;
 *  - a drill-down row says how its value was verified.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  RefreshCw,
  Scale,
  ShieldCheck,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  Admin3Button,
  Admin3EmptyState,
  Admin3ErrorState,
  Admin3LoadingState,
  Admin3Metric,
  Admin3PageHeader,
  Admin3PermissionNote,
  rolesForPermission,
} from '@/components/admin3/shared';
import { adminJson } from '@/lib/adminSession';
import { createLatestRequestGuard } from '@/lib/latestRequest';
import { formatThb } from '@/lib/pricing';
import { paymentMethodLabel } from '@/lib/paymentMethods';
import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';

type LedgerKind =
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

interface LedgerRow {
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

interface LedgerSummary {
  grossRevenue: number;
  externalReceived: number;
  walletFundedSales: number;
  manualClaim: number;
  unclassifiedRevenue: number;
  walletDeposits: number;
  walletDepositsVerified: number;
  walletDepositsVerifiedCount: number;
  walletDepositsManual: number;
  walletDepositsManualCount: number;
  walletDepositsUnverified: number;
  pendingTopUp: number;
  failedTopUp: number;
  verifiedIncomingCash: number;
  adminGrantedCredit: number;
  refundCredit: number;
  totalIncomingCash: number;
  unverifiedRevenue: number;
  grossProfit: number;
  knownCostRevenue: number;
  unknownCostRevenue: number;
  recordedCost: number;
  profitCoveragePct: number;
  ordersCount: number;
  walletDepositsCount: number;
  walletDepositsUnverifiedCount: number;
}

interface LedgerResponse {
  period: { preset: string; labelTh: string; fromDay: string | null; toDay: string | null };
  rows: LedgerRow[];
  truncated: boolean;
  totals: Partial<Record<LedgerKind, number>>;
  pendingSlip: { count: number; valueThb: number };
  summary: LedgerSummary;
}

interface QueueView {
  id: string;
  label: string;
  count: number;
  href: string;
}

/** Each class in plain words. The drill-down uses the same labels. */
const KIND_LABEL: Record<LedgerKind, string> = {
  external: 'ยอดขายที่ผู้ให้บริการยืนยัน',
  wallet: 'ซื้อด้วยเครดิตกระเป๋า',
  manual_claim: 'ยอดที่แอดมินบันทึกรับเงินเอง',
  unclassified: 'ยอดเก่าที่ไม่มีหลักฐานการชำระ',
  complimentary: 'ยอดแจกฟรี / ไม่คิดเงิน',
  verification_pending: 'รอผู้ให้บริการยืนยันการชำระ',
  failed_payment: 'รายการชำระที่ล้มเหลว',
  deposit: 'เงินเติมเครดิตที่ผู้ให้บริการยืนยัน',
  deposit_manual: 'เงินเติมเครดิตที่แอดมินยืนยันเอง',
  deposit_unverified: 'เงินเติมเครดิตที่ไม่มีหลักฐาน',
  deposit_pending: 'เงินเติมเครดิตที่ยังรอตรวจ',
  deposit_failed: 'เงินเติมเครดิตที่ล้มเหลว',
  admin_credit: 'เครดิตที่ร้านมอบให้',
  refund_credit: 'คืนเงินเป็นเครดิต',
  refund_record: 'รายการคืนเงิน',
  slip_pending: 'คำสั่งซื้อที่รอตรวจสลิป',
};

const KIND_TONE: Record<LedgerKind, string> = {
  external: 'bg-[#e5efe8] text-[#265845]',
  wallet: 'bg-[#e9edf5] text-[#3d5379]',
  manual_claim: 'bg-[#f7e7cb] text-[#784411]',
  unclassified: 'bg-[#f7e2db] text-[#892f22]',
  complimentary: 'bg-surface-sunken text-fg-muted',
  verification_pending: 'bg-[#f7e7cb] text-[#784411]',
  failed_payment: 'bg-[#f7e2db] text-[#892f22]',
  deposit: 'bg-[#e5efe8] text-[#265845]',
  deposit_manual: 'bg-[#f7e7cb] text-[#784411]',
  deposit_unverified: 'bg-[#f7e7cb] text-[#784411]',
  deposit_pending: 'bg-[#f7e7cb] text-[#784411]',
  deposit_failed: 'bg-[#f7e2db] text-[#892f22]',
  admin_credit: 'bg-[#e9edf5] text-[#3d5379]',
  refund_credit: 'bg-[#e9edf5] text-[#3d5379]',
  refund_record: 'bg-[#f7e2db] text-[#892f22]',
  slip_pending: 'bg-[#f7e7cb] text-[#784411]',
};

const REVENUE_KINDS: LedgerKind[] = ['external', 'wallet', 'manual_claim', 'unclassified'];
const INCOME_KINDS: LedgerKind[] = [
  'deposit',
  'deposit_manual',
  'deposit_unverified',
  'deposit_failed',
  'admin_credit',
  'refund_credit',
];
const PENDING_KINDS: LedgerKind[] = [
  'slip_pending',
  'verification_pending',
  'deposit_pending',
  'failed_payment',
  'refund_record',
];

const RANGE_OPTIONS = [
  ['today', 'วันนี้'],
  ['7d', '7 วันล่าสุด'],
  ['30d', '30 วันล่าสุด'],
  ['90d', '90 วันล่าสุด'],
  ['month', 'เดือนนี้'],
  ['prev_month', 'เดือนก่อน'],
  ['year', 'ปีนี้'],
  ['all', 'ทั้งหมด'],
  ['custom', 'กำหนดเอง'],
] as const;

const ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  catalogue_manager: 'ผู้จัดการสินค้า',
  order_manager: 'ผู้จัดการคำสั่งซื้อ',
  finance_viewer: 'ผู้ดูการเงิน',
  support_agent: 'ฝ่ายสนับสนุน',
  marketing_manager: 'ผู้จัดการการตลาด',
};

function baht(v: number): string {
  return `฿${v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatAt(iso: string): string {
  return new Date(iso).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminFinancePage(): React.JSX.Element {
  const [preset, setPreset] = useState('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<LedgerResponse | null>(null);
  const [queues, setQueues] = useState<QueueView[]>([]);
  const [queuesError, setQueuesError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<'all' | LedgerKind>('all');

  /**
   * Newest request wins (NK02-01 / NK03-02). Rapid period changes can finish
   * out of order; the older answer — or its error — must not overwrite the
   * newer label. Same guard the inventory page uses.
   */
  const ledgerGuard = useRef(createLatestRequestGuard());

  const load = useCallback(async (): Promise<void> => {
    const request = ledgerGuard.current.begin();
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ range: preset });
      if (preset === 'custom') {
        if (from) params.set('from', from);
        if (to) params.set('to', to);
      }
      const result = await adminJson<LedgerResponse>(
        `/api/v1/admin/finance/ledger?${params.toString()}`,
        { signal: request.signal },
      );
      if (!request.isCurrent()) return;
      setData(result);
    } catch (e) {
      if (!request.isCurrent()) return;
      setError(
        e instanceof Error && (e.message === 'FORBIDDEN' || e.message === 'INSUFFICIENT_PERMISSIONS')
          ? 'บทบาทนี้ไม่มีสิทธิ์ดูข้อมูลการเงิน'
          : 'โหลดข้อมูลการเงินไม่สำเร็จ',
      );
    } finally {
      if (request.isCurrent()) setLoading(false);
    }
  }, [preset, from, to]);

  useEffect(() => {
    void load();
    const guard = ledgerGuard.current;
    return () => guard.cancel();
  }, [load]);

  // Operational counts are separate from the money window: the queues never
  // follow the date range (dashboard rule).
  useEffect(() => {
    adminJson<{ queues: QueueView[] }>('/api/v1/admin/ops/queues')
      .then((d) => setQueues(d.queues))
      .catch(() => setQueuesError(true));
  }, []);

  const summary = data?.summary;
  const label = data?.period.labelTh ?? '30 วันล่าสุด';
  const rows = useMemo(
    () => (data?.rows ?? []).filter((row) => kind === 'all' || row.kind === kind),
    [data, kind],
  );

  const kindTotals = useMemo(() => {
    const totals: Partial<Record<LedgerKind, number>> = {};
    for (const row of data?.rows ?? []) {
      totals[row.kind] = (totals[row.kind] ?? 0) + row.amountThb;
    }
    return totals;
  }, [data]);

  /** Compare the drill-down with the summary, per class. Honest, not adjusted. */
  const comparisons: { key: LedgerKind; summaryValue: number; rowsValue: number }[] = summary
    ? [
        { key: 'external', summaryValue: summary.externalReceived, rowsValue: kindTotals.external ?? 0 },
        { key: 'wallet', summaryValue: summary.walletFundedSales, rowsValue: kindTotals.wallet ?? 0 },
        { key: 'manual_claim', summaryValue: summary.manualClaim, rowsValue: kindTotals.manual_claim ?? 0 },
        {
          key: 'unclassified',
          summaryValue: summary.unclassifiedRevenue,
          rowsValue: kindTotals.unclassified ?? 0,
        },
        {
          key: 'deposit',
          summaryValue: summary.walletDepositsVerified,
          rowsValue: kindTotals.deposit ?? 0,
        },
        {
          key: 'deposit_manual',
          summaryValue: summary.walletDepositsManual,
          rowsValue: kindTotals.deposit_manual ?? 0,
        },
        {
          key: 'deposit_unverified',
          summaryValue: summary.walletDepositsUnverified,
          rowsValue: kindTotals.deposit_unverified ?? 0,
        },
        { key: 'admin_credit', summaryValue: summary.adminGrantedCredit, rowsValue: kindTotals.admin_credit ?? 0 },
        { key: 'refund_credit', summaryValue: summary.refundCredit, rowsValue: kindTotals.refund_credit ?? 0 },
      ]
    : [];
  const mismatched = comparisons.filter((c) => Math.abs(c.summaryValue - c.rowsValue) > 0.01);

  const queue = (id: string): QueueView | undefined => queues.find((q) => q.id === id);

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'การเงิน' }]}>
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="การเงิน"
          title="การเงิน"
          description="ยอดขายตามคำสั่งซื้อ เงินเข้าที่ตรวจสอบได้ และต้นทุน — ทุกตัวเลขบอกที่มาและสิ่งที่ยังไม่ยืนยัน"
          actions={
            <>
              <Link
                href="/management/reports"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-line-subtle bg-surface px-3 text-sm font-semibold text-fg-secondary transition-colors hover:text-fg-brand"
              >
                รายงาน <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <Admin3Button size="sm" onClick={() => void load()} loading={loading}>
                <RefreshCw size={14} aria-hidden="true" /> รีเฟรช
              </Admin3Button>
            </>
          }
        />

        <div className="flex flex-wrap items-end gap-3 rounded-[12px] border border-line-subtle bg-surface p-3">
          <div>
            <label htmlFor="finance-range" className="mb-1 block text-xs font-medium text-fg-muted">
              ช่วงวันที่
            </label>
            <select
              id="finance-range"
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
              className="h-9 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
            >
              {RANGE_OPTIONS.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
          {preset === 'custom' && (
            <div>
              <span className="mb-1 block text-xs font-medium text-fg-muted">กำหนดเอง</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="ตั้งแต่วันที่"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  className="h-9 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
                />
                <span className="text-fg-placeholder">–</span>
                <input
                  type="date"
                  aria-label="ถึงวันที่"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  className="h-9 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
                />
              </div>
            </div>
          )}
          <p className="ml-auto text-xs text-fg-muted">{label} · เวลาไทย (Asia/Bangkok)</p>
        </div>

        {error && <Admin3ErrorState title="โหลดข้อมูลการเงินไม่สำเร็จ" message={error} onRetry={() => void load()} />}

        {!error && loading && !data && <Admin3LoadingState label="กำลังโหลดข้อมูลการเงิน" rows={5} />}

        {data && summary && (
          <>
            {/* Pending slip value is never added to any total. */}
            <div className="flex flex-col gap-2 rounded-[12px] border border-line bg-surface-sunken px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-fg-secondary">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-fg-warning" aria-hidden="true" />
                <span>
                  มูลค่าที่รอตรวจสลิป{' '}
                  <strong className="tabular-nums text-fg">{baht(data.pendingSlip.valueThb)}</strong>{' '}
                  ({data.pendingSlip.count} รายการ) —{' '}
                  <strong className="font-semibold text-fg">ยังไม่นับเป็นรายได้</strong> เพราะคำสั่งซื้อ
                  ยังไม่ผ่านการยืนยันและยังไม่อยู่ในสถานะรับรู้รายได้
                </span>
              </p>
              <Link
                href="/management/orders?queue=slip"
                className="shrink-0 text-sm font-semibold text-fg-brand hover:underline"
              >
                ไปตรวจสลิป →
              </Link>
            </div>

            {/* 1. ยอดขายสินค้า */}
            <section aria-labelledby="finance-sales" className="space-y-3">
              <SectionTitle id="finance-sales" title="ยอดขายสินค้า" hint="ยอดตามคำสั่งซื้อ ไม่ใช่เงินที่ได้รับ" />
              <div className="grid gap-3 md:grid-cols-3">
                <Admin3Metric
                  label={`ยอดขายที่ยืนยันแล้ว · ${label}`}
                  value={formatThb(summary.grossRevenue)}
                  provenance="confirmed"
                  explanation={`ผลรวมคำสั่งซื้อในสถานะรับรู้รายได้ (${summary.ordersCount} รายการ) ตามบริการการเงินเดิม ภายในช่วงวันที่นี้ ไม่ได้คำนวณใหม่ในหน้านี้`}
                />
                <Admin3Metric
                  label="ยอดที่ยังไม่มีหลักฐานการรับเงิน"
                  value={formatThb(summary.unverifiedRevenue)}
                  provenance="pending"
                  caveat="แยกจากยอดขายที่ยืนยันแล้ว และไม่นับเป็นเงินที่ได้รับ"
                  explanation="คำสั่งซื้อที่แอดมินบันทึกอ้างอิงเอง หรือรายการเก่าที่ไม่มี PaymentAttempt เลย — เป็นยอดบนกระดาษจนกว่าจะมีหลักฐานอิสระ"
                />
                <Admin3Metric
                  label="มูลค่ารอตรวจสลิป"
                  value={baht(data.pendingSlip.valueThb)}
                  provenance="pending"
                  caveat={`${data.pendingSlip.count} รายการ · ไม่รวมในยอดขายใด ๆ`}
                  explanation="คำสั่งซื้อที่ลูกค้าอัปโหลดสลิปแล้วแต่ยังไม่มีผลยืนยัน ระบบไม่รู้ว่าเงินเข้าจริงหรือไม่ จึงไม่นำมาบวกกับรายได้"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <SmallFigure
                  label="ผู้ให้บริการยืนยัน"
                  value={summary.externalReceived}
                  note="มี PaymentAttempt ที่สำเร็จ"
                />
                <SmallFigure label="จ่ายด้วยเครดิตกระเป๋า" value={summary.walletFundedSales} note="ไม่ใช่เงินเข้าใหม่" />
                <SmallFigure label="แอดมินบันทึกรับเงินเอง" value={summary.manualClaim} note="เป็นคำกล่าวอ้าง ไม่ใช่หลักฐาน" />
                <SmallFigure
                  label="รายการเก่าไม่มีหลักฐาน"
                  value={summary.unclassifiedRevenue}
                  note="attempt ล้มเหลว/รอผล หรือไม่มี PaymentAttempt"
                />
              </div>
            </section>

            {/* 2. เงินเข้าที่ตรวจสอบได้ */}
            <section aria-labelledby="finance-incoming" className="space-y-3">
              <SectionTitle
                id="finance-incoming"
                title="เงินเข้าที่ตรวจสอบได้"
                hint="นับเฉพาะเงินที่เข้ามาจริง — เครดิตกระเป๋าที่ถูกใช้ไม่ใช่เงินเข้าใหม่"
              />
              <div className="grid gap-3 md:grid-cols-3">
                <Admin3Metric
                  label="เงินเข้าที่มีหลักฐาน"
                  value={formatThb(
                    summary.verifiedIncomingCash,
                  )}
                  provenance="confirmed"
                  caveat={`ระบบนับเงินเข้ารวม ${baht(summary.totalIncomingCash)} ซึ่งรวมรายการที่แอดมินยืนยันเอง ${baht(summary.walletDepositsManual)} และรายการที่ยังไม่มีหลักฐาน ${baht(summary.walletDepositsUnverified)}`}
                  explanation="เงินรับจากผู้ให้บริการ + เงินเติมกระเป๋าที่ผู้ให้บริการยืนยันเท่านั้น ไม่นับการจ่ายด้วยเครดิตกระเป๋า (เงินนั้นถูกนับตอนเติม) และไม่นับการยืนยันโดยแอดมินซึ่งเป็นคำกล่าวอ้างของร้าน"
                />
                <Admin3Metric
                  label="รับชำระจากผู้ให้บริการ"
                  value={formatThb(summary.externalReceived)}
                  provenance="confirmed"
                  explanation="เฉพาะคำสั่งซื้อที่มี PaymentAttempt ที่สำเร็จจากผู้ให้บริการ ไม่รวมเลขอ้างอิงที่พนักงานพิมพ์เอง"
                />
                <Admin3Metric
                  label="เงินเติมกระเป๋าที่ตรวจสอบได้"
                  value={formatThb(summary.walletDepositsVerified)}
                  provenance="confirmed"
                  caveat={`${summary.walletDepositsVerifiedCount} รายการ · แอดมินยืนยันเองอีก ${baht(summary.walletDepositsManual)}`}
                  explanation="ยอดเติมเครดิตที่สำเร็จซึ่งผู้ให้บริการยืนยันเท่านั้น นับเป็นเงินเข้าตอนเติม ไม่ใช่ตอนซื้อ · การอนุมัติโดยแอดมินแสดงแยก ไม่นับรวมตรงนี้"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <SmallFigure
                  label="เติมเครดิตยังไม่มีหลักฐาน"
                  value={summary.walletDepositsUnverified}
                  note={`${summary.walletDepositsUnverifiedCount} รายการ · ไม่นับรวม`}
                />
                <SmallFigure label="เครดิตที่ร้านมอบให้" value={summary.adminGrantedCredit} note="ไม่มีเงินจากลูกค้า" />
                <SmallFigure label="คืนเงินเป็นเครดิต" value={summary.refundCredit} note="เงินไหลกลับ ไม่ใช่เงินเข้า" />
                <SmallFigure
                  label="ใช้เครดิตซื้อสินค้า"
                  value={summary.walletFundedSales}
                  note="หักจากยอดที่เติมไว้แล้ว"
                />
                <SmallFigure
                  label="ยอดเงินเข้าที่ระบบนับรวม"
                  value={summary.totalIncomingCash}
                  note="รวมรายการที่ยังไม่มีหลักฐาน"
                />
              </div>
              <p className="rounded-[8px] border border-line bg-surface px-3 py-2 text-xs leading-relaxed text-fg-muted">
                <Info size={12} className="mr-1 inline" aria-hidden="true" />
                กฎการนับ: เงินเติมหนึ่งครั้ง + การใช้เครดิตหนึ่งครั้ง ถูกนับเป็นเงินเข้าหนึ่งครั้งเท่านั้น — ระบบจึงไม่นำยอดใช้เครดิตไปบวกกับเงินเข้า
                และไม่นับเครดิตที่ร้านมอบให้หรือเงินคืนเป็นเครดิตเป็นเงินจากลูกค้า
              </p>
            </section>

            {/* 3. กำไรขั้นต้น */}
            <section aria-labelledby="finance-profit" className="space-y-3">
              <SectionTitle
                id="finance-profit"
                title="กำไรขั้นต้นและความครอบคลุมข้อมูลต้นทุน"
                hint="คำนวณได้เท่าที่มีต้นทุนบันทึกไว้ — ไม่ใช่กำไรสุทธิ"
              />
              <div className="grid gap-3 md:grid-cols-3">
                <Admin3Metric
                  label="กำไรขั้นต้นที่คำนวณได้"
                  value={formatThb(summary.grossProfit)}
                  provenance="estimated"
                  caveat={`ครอบคลุมต้นทุน ${summary.profitCoveragePct}% ของรายได้ก่อน VAT`}
                  explanation="รายได้ก่อน VAT ของรายการที่มีต้นทุนบันทึกไว้ ลบต้นทุนสินค้าตาม snapshot ของออเดอร์ ไม่ใช่กำไรสุทธิ และไม่รวมค่าธรรมเนียมผู้ให้บริการ (ระบบไม่มีข้อมูลนี้)"
                />
                <Admin3Metric
                  label="รายได้ที่ทราบต้นทุน"
                  value={formatThb(summary.knownCostRevenue)}
                  provenance="confirmed"
                  explanation="ผลรวม finalLineExVat ของรายการที่ OrderItem.unitCostThb มีค่า — ต้นทุนถูกตรึงไว้ตอนขาย จึงย้อนหลังไม่เปลี่ยน"
                />
                <Admin3Metric
                  label="รายได้ที่ไม่ทราบต้นทุน"
                  value={formatThb(summary.unknownCostRevenue)}
                  provenance="estimated"
                  caveat="ไม่ถูกนับเป็นต้นทุนศูนย์ และไม่ถูกนำมาคำนวณกำไร"
                  explanation="รายการเก่าหรือรายการที่ยังไม่มี snapshot ต้นทุน ระบบจึงรายงานแยกเป็น 'ไม่ทราบ' ไม่เดาและไม่ใช้ต้นทุนปัจจุบันย้อนหลัง"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <SmallFigure label="ต้นทุนสินค้าที่บันทึกไว้" value={summary.recordedCost} note="snapshot × จำนวน" />
                <SmallFigure label="กำไรที่ยังไม่ครอบคลุม" value={summary.unknownCostRevenue} note="ต้นทุนไม่ทราบ" />
                <SmallFigure label="ค่าธรรมเนียมผู้ให้บริการ" value={null} note="ไม่มีข้อมูลในระบบ" />
              </div>
            </section>

            {/* 4. Drill-down */}
            <section aria-labelledby="finance-ledger" className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <SectionTitle
                  id="finance-ledger"
                  title="รายการธุรกรรม"
                  hint="หลักฐานระดับรายการของตัวเลขด้านบน — อ่านอย่างเดียว"
                />
                <div>
                  <label htmlFor="ledger-kind" className="mb-1 block text-xs font-medium text-fg-muted">
                    ประเภท
                  </label>
                  <select
                    id="ledger-kind"
                    value={kind}
                    onChange={(event) => setKind(event.target.value as 'all' | LedgerKind)}
                    className="h-9 max-w-[16rem] rounded-[6px] border border-line bg-surface px-2 text-sm text-fg"
                  >
                    <option value="all">ทุกประเภท</option>
                    {[...REVENUE_KINDS, ...INCOME_KINDS, ...PENDING_KINDS].map((key) => (
                      <option key={key} value={key}>
                        {KIND_LABEL[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {rows.length === 0 ? (
                <Admin3EmptyState
                  filtered={kind !== 'all'}
                  subject="รายการในช่วงนี้"
                  description={
                    kind !== 'all'
                      ? 'ไม่มีรายการประเภทนี้ในช่วงวันที่เลือก — ตัวเลขสรุปด้านบนยังถูกต้อง'
                      : 'ยังไม่มีรายการที่เข้าเกณฑ์ในช่วงวันที่เลือก'
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-[12px] border border-line-subtle">
                  <table className="w-full min-w-[900px] border-collapse text-sm">
                    <caption className="sr-only">รายการธุรกรรมทางการเงิน</caption>
                    <thead>
                      <tr className="bg-surface-sunken text-left text-xs uppercase tracking-[0.04em] text-fg-muted">
                        <th scope="col" className="px-3 py-2 font-semibold">วันที่ (ไทย)</th>
                        <th scope="col" className="px-3 py-2 font-semibold">ประเภท</th>
                        <th scope="col" className="px-3 py-2 font-semibold">อ้างอิง</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">ยอด</th>
                        <th scope="col" className="px-3 py-2 font-semibold">ช่องทาง</th>
                        <th scope="col" className="px-3 py-2 font-semibold">การยืนยัน</th>
                        <th scope="col" className="px-3 py-2 font-semibold">ที่มาของค่า</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id} className="border-t border-line-subtle align-top">
                          <td className="whitespace-nowrap px-3 py-2 text-xs text-fg-muted">{formatAt(row.at)}</td>
                          <td className="px-3 py-2">
                            <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium', KIND_TONE[row.kind])}>
                              {KIND_LABEL[row.kind]}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {row.orderId ? (
                              <Link
                                href={`/management/orders?order=${encodeURIComponent(row.orderId)}`}
                                className="font-mono text-fg-brand hover:underline"
                              >
                                {row.reference} <ArrowUpRight size={11} className="inline" aria-hidden="true" />
                              </Link>
                            ) : (
                              <span className="break-all font-mono text-fg-secondary">{row.reference}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-fg">
                            {baht(row.amountThb)}
                          </td>
                          <td className="px-3 py-2 text-xs text-fg-secondary">
                            {row.method
                              ? row.method === 'wallet' || row.method === 'gateway'
                                ? (row.methodLabel ?? row.method)
                                : paymentMethodLabel(row.method)
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            <span
                              className={cn(
                                'font-medium',
                                row.verification === 'provider'
                                  ? 'text-fg-success'
                                  : row.verification === 'pending' || row.verification === 'manual'
                                    ? 'text-fg-warning'
                                    : 'text-fg-muted',
                              )}
                            >
                              {row.verificationLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-xs text-fg-muted">
                            <span className="block">{row.evidence}</span>
                            <span className="text-fg-placeholder">{row.source}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="rounded-[8px] border border-line bg-surface px-3 py-2 text-xs text-fg-muted">
                {mismatched.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-fg-secondary">
                    <CheckCircle2 size={12} className="text-fg-success" aria-hidden="true" />
                    ยอดรวมของรายการที่แสดงตรงกับยอดสรุปของช่วงนี้ในทุกประเภท
                  </p>
                ) : (
                  <p>
                    บางประเภทยังไม่ตรงกับยอดสรุป (แสดงไม่ครบหรือมีรายการเกินช่วง):
                    {mismatched.map((m) => ` ${KIND_LABEL[m.key]} ${baht(m.rowsValue)} / ${baht(m.summaryValue)}`).join(' · ')}
                  </p>
                )}
                {data.truncated && <p className="mt-1">แสดงรายการล่าสุดสูงสุด 200 รายการ — ยอดสรุปด้านบนยังเป็นยอดเต็มช่วง</p>}
              </div>
            </section>

            {/* 5. Exceptions */}
            <section aria-labelledby="finance-exceptions" className="space-y-3">
              <SectionTitle
                id="finance-exceptions"
                title="รายการที่ต้องดูแล"
                hint="ความหมายของแต่ละสถานะ และที่ทำงานเดิมของมัน"
              />
              <div className="grid gap-2 md:grid-cols-2">
                <ExceptionRow
                  title="รอตรวจสลิป"
                  count={queue('slip')?.count}
                  body="ลูกค้าอัปโหลดสลิปแล้ว ยังไม่มีผลยืนยัน — เงินยังไม่ถูกนับเป็นรายได้หรือเงินเข้า"
                  href={queue('slip')?.href ?? '/management/orders?queue=slip'}
                  action="ไปตรวจสลิป"
                  tone="warning"
                />
                <ExceptionRow
                  title="เงินเข้าแล้วแต่การส่งมอบไม่สมบูรณ์"
                  count={queue('blocked')?.count}
                  body="ชำระแล้วแต่สต๊อกไม่พอ — เงินเข้าแล้ว งานส่งมอบยังค้าง"
                  href={queue('blocked')?.href ?? '/management/orders?queue=blocked'}
                  action="เปิดคิวที่รอส่ง"
                  tone="danger"
                />
                <ExceptionRow
                  title="พร้อมส่งครั้งแรก"
                  count={queue('ready')?.count}
                  body="ชำระแล้วและของพอ — ยังไม่ได้ส่งโค้ดให้ลูกค้า"
                  href="/management/orders?queue=ready"
                  action="ส่งมอบ"
                  tone="neutral"
                />
                <ExceptionRow
                  title="การชำระเงินที่ต้องกระทบยอด"
                  body="รายการที่ผู้ให้บริการยืนยันแล้วแต่ระบบยืนยันไม่สำเร็จ รวมถึงเว็บฮุกค้างและอีเมลที่ส่งไม่สำเร็จ"
                  href="/management/reconciliation"
                  action="เปิดกระทบยอด"
                  tone="warning"
                />
                <ExceptionRow
                  title="เงินเติมเครดิตที่ยังรอตรวจ"
                  body="คำขอเติมเงินที่ยังไม่อนุมัติ — ยังไม่เป็นเงินเข้าจนกว่าจะอนุมัติ"
                  href="/management/topups?status=pending"
                  action="ตรวจคำขอเติมเงิน"
                  tone="warning"
                />
                <ExceptionRow
                  title="ยอดเก่าที่ไม่มีหลักฐาน"
                  body="รายการรับรู้รายได้ที่ไม่มี PaymentAttempt หรือมีแต่อ้างอิงที่พนักงานพิมพ์ — ต้องตรวจกับหลักฐานภายนอก"
                  href="/management/reports"
                  action="เปิดรายงาน"
                  tone="danger"
                />
              </div>
              {queuesError && <p className="text-xs text-fg-muted">โหลดจำนวนคิวงานไม่ได้ — ลิงก์ด้านบนยังใช้งานได้</p>}
              <p className="text-xs text-fg-muted">
                ระบบนี้ไม่มีการกระทบยอดธนาคารอัตโนมัติและไม่มีการปิดยอดรายวัน เพราะยังไม่มีความสามารถนั้นใน backend —
                ไม่มีปุ่มจำลองบนหน้านี้
              </p>
            </section>

            {/* 6. Permission clarity */}
            <section aria-labelledby="finance-permissions" className="space-y-2 rounded-[12px] border border-line-subtle bg-surface p-4">
              <h2 id="finance-permissions" className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                <ShieldCheck size={16} aria-hidden="true" /> ใครทำอะไรได้
              </h2>
              <p className="text-xs text-fg-muted">
                หน้านี้แสดงข้อมูลเท่านั้น การบันทึกการเงินทุกอย่างยังถูกตรวจสิทธิ์ที่เซิร์ฟเวอร์ ไม่ได้ขึ้นกับเมนู
              </p>
              <div className="grid gap-2 text-xs sm:grid-cols-2">
                <p className="text-fg-secondary">
                  ดูรายงานการเงิน: <strong>{rolesForPermission('reports:read').map((r) => ROLE_LABEL[r]).join(', ')}</strong>
                </p>
                <p className="text-fg-secondary">
                  บันทึกการคืนเงิน: <strong>{rolesForPermission('orders:refund').map((r) => ROLE_LABEL[r]).join(', ')}</strong>
                </p>
                <p className="text-fg-secondary">
                  ปรับเครดิตลูกค้า: <strong>{rolesForPermission('customers:credit').map((r) => ROLE_LABEL[r]).join(', ')}</strong>
                </p>
                <p className="text-fg-secondary">
                  อนุมัติเงินเติม: <strong>{rolesForPermission('topups:approve').map((r) => ROLE_LABEL[r]).join(', ')}</strong>
                </p>
              </div>
              <Admin3PermissionNote permission="orders:refund" action="การคืนเงิน" />
            </section>

            <p className="flex items-start gap-1.5 text-[11px] text-fg-placeholder">
              <Scale size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              ตัวเลขทั้งหมดมาจากบริการการเงินเดิมของร้าน (Build 749) หน้านี้ไม่คำนวณใหม่ ไม่แก้ไขข้อมูล และไม่เรียกผู้ให้บริการชำระเงิน
            </p>
          </>
        )}

        {!data && !loading && !error && (
          <Admin3EmptyState subject="ข้อมูลการเงิน" description="เลือกช่วงวันที่แล้วลองโหลดใหม่" />
        )}
      </div>
    </AdminShell>
  );
}

function SectionTitle({ id, title, hint }: { id: string; title: string; hint: string }): React.JSX.Element {
  return (
    <div>
      <h2 id={id} className="text-[19px] font-semibold text-fg">
        {title}
      </h2>
      <p className="text-xs text-fg-muted">{hint}</p>
    </div>
  );
}

function SmallFigure({ label, value, note }: { label: string; value: number | null; note: string }): React.JSX.Element {
  return (
    <div className="rounded-[8px] border border-line-subtle bg-surface px-3 py-2">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-0.5 text-[15px] font-semibold tabular-nums text-fg">
        {value === null ? 'ไม่มีข้อมูล' : baht(value)}
      </p>
      <p className="text-[11px] text-fg-placeholder">{note}</p>
    </div>
  );
}

function ExceptionRow({
  title,
  body,
  href,
  action,
  count,
  tone,
}: {
  title: string;
  body: string;
  href: string;
  action: string;
  count?: number | undefined;
  tone: 'warning' | 'danger' | 'neutral';
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5 rounded-[8px] border border-line-subtle bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-fg">{title}</p>
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
            tone === 'danger'
              ? 'bg-[#f7e2db] text-[#892f22]'
              : tone === 'warning'
                ? 'bg-[#f7e7cb] text-[#784411]'
                : 'bg-surface-sunken text-fg-muted',
          )}
        >
          {typeof count === 'number' ? count : '—'}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-fg-muted">{body}</p>
      <Link href={href} className="inline-flex items-center gap-1 text-xs font-semibold text-fg-brand hover:underline">
        {action} <ArrowUpRight size={12} aria-hidden="true" />
      </Link>
    </div>
  );
}
