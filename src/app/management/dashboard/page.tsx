'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ShoppingCart,
  DollarSign,
  Package,
  AlertTriangle,
  TrendingUp,
  Users,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  CreditCard,
  QrCode,
  Banknote,
  Wallet,
  BarChart3,
  Zap,
  Eye,
  ChevronRight,
  Activity,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import {
  DIRTY_WARNING_TEXT,
  ReleaseBadge,
  deriveRelease,
  useRelease,
} from '@/components/layout/ReleaseBadge';
import { formatThb } from '@/lib/pricing';
import { paymentMethodLabel } from '@/lib/paymentMethods';
import { adminJson } from '@/lib/adminSession';
import { MetricGrid, MetricTile, MoneyValue } from '@/components/admin/ReportSurface';
import { withStatusColors } from '@/lib/orderStatus';
import { cn } from '@/utils/cn';

// ─── Status Badge ─────────────────────────────────────────
// Labels come from the shared map (src/lib/orderStatus.ts); this page owns
// only the badge color classes. `paid`/`delivering` cover the activity
// feed's legacy status names.
const STATUS_MAP = withStatusColors({
  completed: 'bg-jade-500/15 text-jade-700 border-jade-500/40',
  pending_manual_fulfilment: 'bg-topaz-400/20 text-peach-800 border-topaz-400',
  pending_payment: 'bg-sapphire-400/15 text-sapphire-200 border-sapphire-700/50',
  payment_confirmed: 'bg-jade-500/15 text-jade-700 border-jade-500/40',
  code_delivered: 'bg-jade-500/15 text-jade-700 border-jade-500/40',
  refunded: 'bg-coral-500/15 text-fg-error border-coral-300',
  expired: 'bg-surface text-fg-placeholder border-line-subtle',
  cancelled: 'bg-surface text-clay-400 border-line-subtle',
  payment_failed: 'bg-coral-500/15 text-fg-error border-coral-300',
  paid: 'bg-jade-500/15 text-jade-700 border-jade-500/40',
  delivering: 'bg-topaz-400/20 text-peach-800 border-topaz-400',
});

const PAYMENT_ICONS: Record<string, typeof QrCode> = {
  promptpay: QrCode,
  card: CreditCard,
  credit_card: CreditCard,
  wallet: Wallet,
  manual_transfer: Banknote,
};

/** One local formatter for every relative timestamp on this page (review
 * 2026-10-24: the orders table used to print the raw ISO string beside the
 * feed's nicely formatted copy of the same value). */
function formatOrderTime(iso: string): string {
  return new Date(iso).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ─── Mini Bar Chart (pure CSS) ────────────────────────────
function MiniBarChart({
  data,
  maxHeight = 80,
}: {
  data: { date: string; revenue: number; isToday?: boolean }[];
  maxHeight?: number;
}) {
  const max = Math.max(...data.map((d) => d.revenue));

  return (
    <div className="flex items-end gap-1.5" style={{ height: maxHeight }}>
      {data.map((d, i) => {
        const height = max > 0 ? (d.revenue / max) * 100 : 0;
        // isToday comes from the SERVER (local date keys) — the client clock
        // used to compute a UTC key that never matched in ICT (review 2026-10-24).
        const isToday = d.isToday ?? false;
        return (
          // EMPTY-loading rows share date:'' — fall back to the index so the
          // first paint doesn't log 7 duplicate-key errors.
          <div key={d.date || `day-${i}`} className="group relative flex flex-1 items-end">
            <div
              className={cn(
                'transition-smart w-full rounded-t-sm duration-200 group-hover:opacity-80',
                isToday ? 'bg-peach-500' : 'bg-clay-300 group-hover:bg-clay-400',
              )}
              style={{ height: `${height}%`, minHeight: d.revenue > 0 ? 4 : 0 }}
            />
            {/* Tooltip */}
            <div className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-surface px-2 py-1 text-xs text-fg shadow-clay-sm group-hover:block">
              {formatThb(d.revenue)}
              <div className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-clay-300" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Horizontal Bar ───────────────────────────────────────
function HBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
      <div
        className={cn('transition-smart h-full rounded-full duration-500', color)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────
interface DashboardData {
  sales: {
    todayOrders: number;
    todayRevenue: number;
    todayCompleted: number;
    todayFailed: number;
    pendingManualFulfilment: number;
    lowStockAlerts: number;
    weekOrders: number;
    weekRevenue: number;
    monthOrders: number;
    monthRevenue: number;
    rangeOrders: number;
    rangeRevenue: number;
  };
  period: {
    preset: string;
    labelTh: string;
    fromDay: string | null;
    toDay: string | null;
    bucket: 'day' | 'month';
  };
  revenue: {
    grossRevenue: number;
    cashReceived: number;
    verifiedReceived: number;
    verifiedOrders: number;
    walletReceived: number;
    walletOrders: number;
    walletDeposits: number;
    walletDepositsCount: number;
    walletDepositsUnverified: number;
    walletDepositsUnverifiedCount: number;
    adminGrantedCredit: number;
    totalIncomingCash: number;
    manualClaim: number;
    manualClaimOrders: number;
    unclassifiedRevenue: number;
    unclassifiedOrders: number;
    complimentaryOrders: number;
    recordedCost: number;
    unverifiedRevenue: number;
    unverifiedOrders: number;
    netRevenue: number;
    netRevenueExVat: number;
    vatCollected: number;
    refundAmount: number;
    discountAmount: number;
    promotionDiscountAmount: number;
    grossProfit: number;
    knownCostRevenue: number;
    unknownCostRevenue: number;
    profitCoveragePct: number;
    refundCostRecovery: 'unknown';
    paymentFees: 'unavailable';
    revenueByDay: { date: string; revenue: number; isToday: boolean }[];
    revenueByPaymentMethod: { method: string; count: number; total: number }[];
    promptpaySharePct: number;
    revenueThisMonth: {
      grossRevenue: number;
      netRevenue: number;
      vatCollected: number;
      discountAmount: number;
      refundAmount: number;
    };
  };
  products: {
    topProducts: { productId: string; name: string; totalSold: number; totalRevenue: number }[];
  };
  customers: {
    totalCustomers: number;
    activeCustomers: number;
    newCustomersThisMonth: number;
    newCustomersInRange: number;
    averageOrdersPerCustomer: number;
    averageCustomerLifetimeValue: number;
    returningCustomerRate: number;
  };
  stock: {
    totalUnits: number;
    nominalUnits: number;
    readyUnits: number;
    baseSellableUnits: number;
    pendingUnpaidDemandUnits: number;
    estimatedAvailableUnits: number;
    variantCount: number;
    pendingDemandWindowMinutes: number;
    lowStock: {
      id: string;
      sku: string;
      name: string;
      /** Nominal (typed) stock. */
      stock: number;
      /** Available GiftCode rows. */
      readyInventory: number;
      nominalStock: number;
      baseSellable: number;
      pendingUnpaidDemand: number;
      estimatedAvailable: number;
      threshold: number;
    }[];
  };
  recentOrders: {
    id: string;
    customer: string;
    product: string;
    amount: number;
    status: string;
    time: string;
    payment: string;
  }[];
}

/** Zero-filled shape so the first render never crashes while loading. */
const EMPTY: DashboardData = {
  sales: {
    todayOrders: 0,
    todayRevenue: 0,
    todayCompleted: 0,
    todayFailed: 0,
    pendingManualFulfilment: 0,
    lowStockAlerts: 0,
    weekOrders: 0,
    weekRevenue: 0,
    monthOrders: 0,
    monthRevenue: 0,
    rangeOrders: 0,
    rangeRevenue: 0,
  },
  period: { preset: 'today', labelTh: 'วันนี้', fromDay: null, toDay: null, bucket: 'day' },
  revenue: {
    grossRevenue: 0,
    cashReceived: 0,
    verifiedReceived: 0,
    verifiedOrders: 0,
    walletReceived: 0,
    walletOrders: 0,
    walletDeposits: 0,
    walletDepositsCount: 0,
    walletDepositsUnverified: 0,
    walletDepositsUnverifiedCount: 0,
    adminGrantedCredit: 0,
    totalIncomingCash: 0,
    manualClaim: 0,
    manualClaimOrders: 0,
    unclassifiedRevenue: 0,
    unclassifiedOrders: 0,
    complimentaryOrders: 0,
    recordedCost: 0,
    unverifiedRevenue: 0,
    unverifiedOrders: 0,
    netRevenue: 0,
    netRevenueExVat: 0,
    vatCollected: 0,
    refundAmount: 0,
    discountAmount: 0,
    promotionDiscountAmount: 0,
    grossProfit: 0,
    knownCostRevenue: 0,
    unknownCostRevenue: 0,
    profitCoveragePct: 0,
    refundCostRecovery: 'unknown',
    paymentFees: 'unavailable',
    revenueByDay: Array.from({ length: 7 }, () => ({ date: '', revenue: 0, isToday: false })),
    revenueByPaymentMethod: [],
    promptpaySharePct: 0,
    revenueThisMonth: {
      grossRevenue: 0,
      netRevenue: 0,
      vatCollected: 0,
      discountAmount: 0,
      refundAmount: 0,
    },
  },
  products: { topProducts: [] },
  customers: {
    totalCustomers: 0,
    activeCustomers: 0,
    newCustomersThisMonth: 0,
    newCustomersInRange: 0,
    averageOrdersPerCustomer: 0,
    averageCustomerLifetimeValue: 0,
    returningCustomerRate: 0,
  },
  stock: {
    totalUnits: 0,
    nominalUnits: 0,
    readyUnits: 0,
    baseSellableUnits: 0,
    pendingUnpaidDemandUnits: 0,
    estimatedAvailableUnits: 0,
    variantCount: 0,
    pendingDemandWindowMinutes: 0,
    lowStock: [],
  },
  recentOrders: [],
};

export default function AdminDashboardPage(): React.JSX.Element {
  const [data, setData] = useState<DashboardData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  // One shared Bangkok-time range for every metric on the page.
  const [preset, setPreset] = useState('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ range: preset });
      if (preset === 'custom') {
        if (customFrom) params.set('from', customFrom);
        if (customTo) params.set('to', customTo);
      }
      const d = await adminJson<DashboardData>(`/api/v1/admin/dashboard?${params.toString()}`);
      setData(d);
      setLastUpdated(Date.now());
    } catch {
      // keep zeros on failure — page still renders
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [preset, customFrom, customTo]);

  useEffect(() => {
    void load();
  }, [load]);

  // The numbers used to be fetched once per visit: a dashboard left open on a
  // second monitor kept showing the morning's totals (client feedback
  // 2026-11-13 — "ยังมีข้อมูลเก่า ๆ อยู่ป้ะ"). Poll once a minute while the tab
  // is visible, and refresh immediately when it comes back into view.
  useEffect(() => {
    const tick = (): void => {
      if (document.visibilityState === 'visible') void load();
    };
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load]);

  const refresh = (): void => {
    setRefreshing(true);
    void load();
  };

  const sales = data.sales;
  const revenue = data.revenue;
  const products = data.products;
  const customers = data.customers;

  const recentOrders = data.recentOrders;
  const lowStockItems = data.stock.lowStock;

  const current = {
    orders: sales.rangeOrders,
    revenue: sales.rangeRevenue,
    label: data.period.labelTh,
  };

  const paymentMax = Math.max(...revenue.revenueByPaymentMethod.map((p) => p.count));

  return (
    <AdminShell
      staffRole="super_admin"
      notificationCount={sales.lowStockAlerts + sales.pendingManualFulfilment}
      breadcrumbs={[{ label: 'แดชบอร์ด' }]}
    >
      <div className="space-y-6">
        {/* ── Time Filter Tabs ── */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-fg">แดชบอร์ด</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fg-placeholder">
              <span>ภาพรวมระบบ Nong-Kati</span>
              {lastUpdated !== null && (
                <span>
                  · อัปเดตล่าสุด{' '}
                  {new Date(lastUpdated).toLocaleTimeString('th-TH', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                  น.
                </span>
              )}
              <button
                type="button"
                onClick={refresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1 rounded-full border border-line-subtle px-2.5 py-0.5 text-xs font-medium text-fg-secondary hover:bg-surface-elevated disabled:opacity-60"
              >
                <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} /> รีเฟรช
              </button>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="dashboard-range" className="sr-only">
              ช่วงเวลา
            </label>
            <select
              id="dashboard-range"
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="rounded-lg border border-line-subtle bg-surface px-3 py-1.5 text-xs font-medium text-fg"
            >
              <option value="today">วันนี้</option>
              <option value="7d">7 วันล่าสุด</option>
              <option value="30d">30 วันล่าสุด</option>
              <option value="90d">90 วันล่าสุด</option>
              <option value="month">เดือนนี้</option>
              <option value="prev_month">เดือนก่อน</option>
              <option value="year">ปีนี้</option>
              <option value="all">ทั้งหมด</option>
              <option value="custom">กำหนดเอง</option>
            </select>
            {preset === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="ตั้งแต่วันที่"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-lg border border-line-subtle bg-surface px-2 py-1.5 text-xs text-fg"
                />
                <span className="text-xs text-fg-placeholder">ถึง</span>
                <input
                  type="date"
                  aria-label="ถึงวันที่"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-lg border border-line-subtle bg-surface px-2 py-1.5 text-xs text-fg"
                />
              </div>
            )}
            <span className="rounded-full bg-surface px-2.5 py-1 text-xs text-fg-placeholder">
              {data.period.labelTh}
            </span>
          </div>
        </div>

        {/* ── Primary KPI Cards ── */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <KPICard
            icon={ShoppingCart}
            label="คำสั่งซื้อ"
            value={current.orders.toString()}
            subtitle={`วันนี้: ${sales.todayCompleted} สำเร็จ · ${sales.todayFailed} ล้มเหลว`}
            iconBg="bg-sapphire-400/15 text-sapphire-700"
          />
          <KPICard
            icon={DollarSign}
            label="รายได้รวม (ก่อน VAT)"
            value={formatThb(current.revenue)}
            subtitle={`เฉลี่ย ${formatThb(current.orders > 0 ? current.revenue / current.orders : 0)}/ออเดอร์`}
            iconBg="bg-jade-500/15 text-jade-700"
          />
          <KPICard
            icon={Package}
            label="รอส่งโค้ด"
            value={sales.pendingManualFulfilment.toString()}
            subtitle="ต้องดำเนินการด่วน"
            iconBg="bg-peach-200 text-peach-800"
            alert={sales.pendingManualFulfilment > 0}
            href="/management/orders?status=pending_manual_fulfilment"
          />
          <KPICard
            icon={Users}
            label="ลูกค้าทั้งหมด"
            value={customers.totalCustomers.toLocaleString()}
            subtitle={`+${customers.newCustomersInRange} ในช่วงนี้ · ${customers.returningCustomerRate}% กลับมาซื้อ`}
            iconBg="bg-surface text-fg-muted"
          />
        </div>

        {/* ── Quick Actions — daily work first (client PDF pp. 15–16). They
            used to sit below every chart, so the two things an operator opens
            the dashboard to do were the last items on the page. ── */}
        <div className="rounded-xl border border-line-subtle bg-surface p-5">
          <h2 className="mb-4 text-sm font-semibold text-fg-secondary">ดำเนินการด่วน</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Same filter as the "รอส่งโค้ด" card: a badge says how many
                orders need action, so the destination lists exactly those
                instead of the full order history (U01). */}
            <QuickAction
              href="/management/orders?status=pending_manual_fulfilment"
              icon={ShoppingCart}
              label="จัดการคำสั่งซื้อ"
              {...(sales.pendingManualFulfilment > 0
                ? { badge: sales.pendingManualFulfilment }
                : {})}
            />
            {/* Product rows, the same unit the inventory page counts. */}
            <QuickAction
              href="/management/inventory"
              icon={Package}
              label="จัดการคลังสินค้า"
              {...(sales.lowStockAlerts > 0 ? { badge: sales.lowStockAlerts } : {})}
            />
            <QuickAction href="/management/products" icon={Eye} label="ดูสินค้าทั้งหมด" />
            <QuickAction href="/management/customers" icon={Users} label="จัดการลูกค้า" />
          </div>
        </div>

        {/* Financial definitions — the independent tester could not tell which
            period a number covered, or whether "รายได้" was gross or net. */}
        <p className="text-[11px] leading-relaxed text-fg-placeholder">
          ตัวเลขในการ์ดด้านบนเป็นของ <span className="font-semibold">{data.period.labelTh}</span>{' '}
          · รายได้รวม = ยอดที่ลูกค้าจ่ายก่อนหัก VAT · รายได้สุทธิ = ก่อน VAT หลังหักส่วนลดและคืนเงิน
          · เงินเติมกระเป๋า (top-up) ไม่นับเป็นรายได้ขายสินค้า · “รายได้” ไม่เท่ากับ “เงินรับจริง” —
          ดูการ์ดเงินรับจริงด้านล่าง
        </p>

        {/* Money received vs recognised sales (FIN-01). An order can be
            completed by an admin or exist as legacy data without any payment
            evidence; that is sales on paper, not cash in the bank. */}
        <div className="rounded-xl border border-line-subtle bg-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-fg-secondary">
              เงินเข้า–ออก · {data.period.labelTh}
            </h2>
            <span className="text-xs text-fg-placeholder">
              ยอดขาย ≠ เงินเข้า · จ่ายด้วยเครดิตกระเป๋าไม่ใช่เงินเข้าใหม่
            </span>
          </div>
          <MetricGrid columns={4}>
            <MiniStat
              label="รับชำระจากภายนอก (ผู้ให้บริการ)"
              value={revenue.cashReceived}
              icon={Banknote}
              tone="positive"
            />
            <MiniStat
              label="เติมกระเป๋า (เงินเข้า)"
              value={revenue.walletDeposits}
              icon={Wallet}
              tone="brand"
            />
            <MiniStat
              label="จ่ายด้วยเครดิตกระเป๋า (ไม่ใช่เงินเข้า)"
              value={revenue.walletReceived}
              icon={CreditCard}
              tone="neutral"
            />
            <MiniStat
              label="ยังไม่มีหลักฐานการรับเงิน"
              value={revenue.unverifiedRevenue}
              icon={AlertTriangle}
              tone="negative"
            />
          </MetricGrid>
          <p className="mt-3 text-[11px] leading-relaxed text-fg-placeholder">
            เงินเข้าจริงรวม {formatThb(revenue.totalIncomingCash)} = ชำระภายนอก{' '}
            {formatThb(revenue.cashReceived)} + เติมกระเป๋า {formatThb(revenue.walletDeposits)}{' '}
            ({revenue.walletDepositsCount} รายการ)
            · จ่ายด้วยเครดิตกระเป๋า {formatThb(revenue.walletReceived)} ({revenue.walletOrders} ออเดอร์){' '}
            <span className="font-semibold">ไม่นับเป็นเงินเข้าใหม่</span> — นับครั้งเดียวตอนเติมเงิน
            · ยังไม่มีหลักฐาน {revenue.unverifiedOrders} ออเดอร์: แอดมินยืนยันเอง (มีเลขอ้างอิงที่พิมพ์เอง){' '}
            {formatThb(revenue.manualClaim)} ({revenue.manualClaimOrders}) และข้อมูลเก่า{' '}
            {formatThb(revenue.unclassifiedRevenue)} ({revenue.unclassifiedOrders}) — เป็นยอดขายบนกระดาษ
            แต่ <span className="font-semibold">ไม่ใช่เงินที่ได้รับ</span>
            · เติมกระเป๋าที่ไม่มีหลักฐานผู้ให้บริการ {formatThb(revenue.walletDepositsUnverified)} ({' '}
            {revenue.walletDepositsUnverifiedCount} รายการ) · เครดิตที่แอดมินให้{' '}
            {formatThb(revenue.adminGrantedCredit)} · ของแถม/ออกให้ฟรี {revenue.complimentaryOrders} ออเดอร์
            (ไม่นับเป็นรายได้)
          </p>
        </div>

        {/* ── Gross Profit (cost snapshot basis) ── */}
        <div className="rounded-xl border border-line-subtle bg-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-fg-secondary">
              กำไรขั้นต้น · {data.period.labelTh}
            </h2>
            <span className="text-xs text-fg-placeholder">
              ครอบคลุมต้นทุน {revenue.profitCoveragePct}% ของรายได้ก่อน VAT
            </span>
          </div>
          <MetricGrid columns={4}>
            <MiniStat label="กำไรขั้นต้น" value={revenue.grossProfit} icon={TrendingUp} tone="positive" />
            <MiniStat label="รายได้ที่ทราบต้นทุน" value={revenue.knownCostRevenue} icon={DollarSign} tone="brand" />
            <MiniStat label="รายได้ที่ยังไม่ทราบต้นทุน" value={revenue.unknownCostRevenue} icon={AlertTriangle} tone="muted" />
            <MiniStat label="คืนเงิน" value={revenue.refundAmount} icon={RotateCcw} tone="negative" />
          </MetricGrid>
          <p className="mt-3 text-[11px] text-fg-placeholder">
            กำไรขั้นต้น = รายได้ก่อน VAT − ต้นทุนสินค้าที่บันทึกไว้ (ไม่ใช่กำไรสุทธิ) · รายได้ก่อน VAT{' '}
            {formatThb(revenue.netRevenueExVat)} · ค่าธรรมเนียมผู้ให้บริการชำระเงิน: ไม่มีข้อมูล ·
            ต้นทุนจากการคืนเงิน: ไม่ทราบ
          </p>
        </div>

        {/* ── Revenue Breakdown Bar ── */}
        <div className="rounded-xl border border-line-subtle bg-surface p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-fg-secondary">รายได้เดือนนี้</h2>
              <p className="text-[10px] text-fg-placeholder">
                ภาพรวมเดือนปัจจุบัน — ไม่ขึ้นกับช่วงที่เลือกด้านบน
              </p>
            </div>
            <span className="text-xs text-fg-placeholder">
              {new Date().toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}
            </span>
          </div>
          {/* 5 figures: 3-up at 768 (5-up made ฿1,234.56 wrap), 5-up at 1280. */}
          <MetricGrid columns={5}>
            <MiniStat
              label="รายได้รวม (ก่อน VAT)"
              value={revenue.revenueThisMonth.grossRevenue}
              icon={DollarSign}
              tone="positive"
            />
            <MiniStat
              label="รายได้สุทธิ (ก่อน VAT)"
              value={revenue.revenueThisMonth.netRevenue}
              icon={TrendingUp}
              tone="brand"
            />
            <MiniStat
              label="VAT ที่จัดเก็บ"
              value={revenue.revenueThisMonth.vatCollected}
              icon={BarChart3}
              tone="muted"
            />
            <MiniStat
              label="ส่วนลด"
              value={revenue.revenueThisMonth.discountAmount}
              icon={Zap}
              tone="muted"
            />
            <MiniStat
              label="คืนเงิน"
              value={revenue.revenueThisMonth.refundAmount}
              icon={RotateCcw}
              tone="negative"
            />
          </MetricGrid>
        </div>

        {/* ── Charts Row ── */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Revenue Chart */}
          <div className="rounded-xl border border-line-subtle bg-surface p-5 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg-secondary">
                รายได้ · {data.period.labelTh}
              </h2>
              <Link
                href="/management/analytics"
                className="flex items-center gap-1 text-xs text-fg-brand hover:text-fg-brand"
              >
                ดูทั้งหมด <ArrowUpRight size={12} />
              </Link>
            </div>
            <MiniBarChart data={revenue.revenueByDay} maxHeight={120} />
            <div className="mt-2 flex justify-between text-[10px] text-clay-400">
              {revenue.revenueByDay.map((d, i) => (
                <span key={d.date || `label-${i}`}>{d.date.slice(5)}</span>
              ))}
            </div>
          </div>

          {/* Payment Methods */}
          <div className="rounded-xl border border-line-subtle bg-surface p-5">
            <h2 className="mb-4 text-sm font-semibold text-fg-secondary">วิธีชำระเงิน</h2>
            <div className="space-y-4">
              {revenue.revenueByPaymentMethod.map((pm) => {
                const Icon = PAYMENT_ICONS[pm.method] ?? CreditCard;
                return (
                  <div key={pm.method}>
                    <div className="mb-1.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Icon size={14} className="text-fg-placeholder" />
                        <span className="text-xs font-medium text-fg-secondary">
                          {paymentMethodLabel(pm.method)}
                        </span>
                      </div>
                      <span className="text-xs text-fg-placeholder">{pm.count} ออเดอร์</span>
                    </div>
                    <HBar
                      value={pm.count}
                      max={paymentMax}
                      color={pm.method === 'promptpay' ? 'bg-peach-500' : 'bg-sapphire-400'}
                    />
                    <p className="mt-1 text-right text-xs tabular-nums text-fg-placeholder">
                      {formatThb(pm.total)}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 rounded-lg bg-surface p-3 text-center">
              <p className="text-xs text-fg-placeholder">PromptPay คิดเป็น</p>
              <p className="text-lg font-bold text-fg-brand">{revenue.promptpaySharePct}%</p>
              <p className="text-[10px] text-clay-400">ของรายได้ทั้งหมด</p>
            </div>
          </div>
        </div>

        {/* ── Orders Table + Activity Feed ── */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Recent Orders */}
          <div className="rounded-xl border border-line-subtle bg-surface lg:col-span-2">
            <div className="flex items-center justify-between border-b border-line-subtle px-5 py-4">
              <h2 className="text-sm font-semibold text-fg-secondary">ออเดอร์ล่าสุด</h2>
              <Link
                href="/management/orders"
                className="flex items-center gap-1 text-xs text-fg-brand hover:text-fg-brand"
              >
                ดูทั้งหมด <ArrowUpRight size={12} />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line-subtle">
                    <th className="px-5 py-2.5 text-left text-xs font-medium text-clay-400">
                      ออเดอร์
                    </th>
                    <th className="px-5 py-2.5 text-left text-xs font-medium text-clay-400">
                      ลูกค้า
                    </th>
                    <th className="px-5 py-2.5 text-left text-xs font-medium text-clay-400">
                      สินค้า
                    </th>
                    <th className="px-5 py-2.5 text-right text-xs font-medium text-clay-400">
                      จำนวน
                    </th>
                    <th className="px-5 py-2.5 text-center text-xs font-medium text-clay-400">
                      สถานะ
                    </th>
                    <th className="px-5 py-2.5 text-right text-xs font-medium text-clay-400">
                      เวลา
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => {
                    const statusInfo = STATUS_MAP[order.status] ?? {
                      label: order.status,
                      color: 'bg-surface text-fg-placeholder border-line-subtle',
                    };
                    const PayIcon = PAYMENT_ICONS[order.payment] ?? CreditCard;
                    return (
                      <tr
                        key={order.id}
                        className="border-b border-line-subtle/30 transition-colors hover:bg-surface"
                      >
                        <td className="px-5 py-3">
                          <span className="font-mono text-xs text-fg-muted">{order.id}</span>
                        </td>
                        <td className="px-5 py-3 text-xs text-fg-muted">{order.customer}</td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-1.5">
                            <PayIcon size={12} className="text-clay-400" />
                            <span className="text-xs text-fg-secondary">{order.product}</span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-xs tabular-nums text-fg-secondary">
                          {formatThb(order.amount)}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium',
                              statusInfo.color,
                            )}
                          >
                            {statusInfo.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right text-xs text-clay-400">
                          <Clock size={10} className="mr-1 inline" />
                          {formatOrderTime(order.time)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Activity Feed */}
          <div className="rounded-xl border border-line-subtle bg-surface">
            <div className="flex items-center justify-between border-b border-line-subtle px-5 py-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-fg-secondary">
                <Activity size={14} className="text-fg-brand" />
                กิจกรรมล่าสุด
              </h2>
              <span className="flex h-2 w-2 animate-pulse rounded-full bg-jade-500" />
            </div>
            <div className="divide-y divide-clay-200">
              {recentOrders.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-fg-muted">ยังไม่มีกิจกรรม</p>
              ) : (
                recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex gap-3 px-5 py-3 transition-colors hover:bg-surface/30"
                  >
                    <div className="mt-0.5 flex-shrink-0 text-fg-success">
                      <ShoppingCart size={14} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs leading-relaxed text-fg-secondary">
                        {order.customer} สั่งซื้อ {order.product}
                      </p>
                      <p className="mt-0.5 text-[10px] text-clay-400">
                        {formatOrderTime(order.time)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Bottom Row: Top Products + Customer Metrics + Low Stock ── */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Top Products */}
          <div className="rounded-xl border border-line-subtle bg-surface p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg-secondary">สินค้าขายดี</h2>
              <Link
                href="/management/products"
                className="flex items-center gap-1 text-xs text-fg-brand hover:text-fg-brand"
              >
                ดูทั้งหมด <ArrowUpRight size={12} />
              </Link>
            </div>
            <div className="space-y-3">
              {products.topProducts.map((p, i) => {
                const maxRevenue = products.topProducts[0]?.totalRevenue ?? 1;
                return (
                  // productId alone is NOT unique here: groupBy splits one
                  // variant into a row per historical productNameTh, so a
                  // renamed product showed up twice under the same variantId
                  // and React logged duplicate-key errors (live check
                  // 2026-10-24). The (variantId, name) pair is the group's
                  // own granularity — unique by construction.
                  <div key={`${p.productId}-${p.name}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold',
                            i === 0
                              ? 'bg-peach-500 text-white'
                              : i === 1
                                ? 'bg-clay-300 text-clay-800'
                                : 'bg-clay-200 text-fg-placeholder',
                          )}
                        >
                          {i + 1}
                        </span>
                        <span className="text-xs text-fg-secondary">{p.name}</span>
                      </div>
                      <span className="font-mono text-xs text-fg-placeholder">
                        {p.totalSold} ชิ้น
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <HBar value={p.totalRevenue} max={maxRevenue} color="bg-peach-500" />
                      <span className="flex-shrink-0 whitespace-nowrap text-right text-[10px] tabular-nums text-fg-placeholder">
                        {formatThb(p.totalRevenue)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Customer Metrics */}
          <div className="rounded-xl border border-line-subtle bg-surface p-5">
            <h2 className="mb-4 text-sm font-semibold text-fg-secondary">เมตริกลูกค้า</h2>
            <div className="space-y-4">
              <MetricRow
                label="ลูกค้าทั้งหมด"
                value={customers.totalCustomers.toLocaleString()}
                sub=""
              />
              <MetricRow
                label="ลูกค้า ACTIVE"
                value={customers.activeCustomers.toLocaleString()}
                sub={
                  customers.totalCustomers > 0
                    ? `${Math.round((customers.activeCustomers / customers.totalCustomers) * 100)}%`
                    : '0%'
                }
              />
              <MetricRow
                label="ลูกค้าใหม่เดือนนี้"
                value={`+${customers.newCustomersThisMonth}`}
                sub=""
                highlight
              />
              <MetricRow
                label="ออเดอร์เฉลี่ย/คน"
                value={customers.averageOrdersPerCustomer.toString()}
                sub=""
              />
              <MetricRow
                label="LTV เฉลี่ย"
                value={formatThb(customers.averageCustomerLifetimeValue)}
                sub=""
              />
              <MetricRow
                label="อัตราซื้อซ้ำ"
                value={`${customers.returningCustomerRate}%`}
                sub=""
              />
            </div>
          </div>

          {/* Low Stock Alerts */}
          <div className="rounded-xl border border-line-subtle bg-surface">
            <div className="flex items-center justify-between border-b border-line-subtle px-5 py-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-fg-secondary">
                <AlertTriangle size={14} className="text-fg-brand" />
                สินค้าที่ขายได้ใกล้หมด
              </h2>
              <Link
                href="/management/inventory"
                className="flex items-center gap-1 text-xs text-fg-brand hover:text-fg-brand"
              >
                ดูทั้งหมด <ArrowUpRight size={12} />
              </Link>
            </div>
            <div className="divide-y divide-clay-200">
              {lowStockItems.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-fg-muted">
                  ไม่มีสินค้าที่ขายได้ใกล้หมด
                </p>
              ) : (
                lowStockItems.map((item) => {
                  // Bar is the ESTIMATE against the threshold: the typed number
                  // alone said "low" on a package whose codes had run out, and
                  // "plenty" on one that could deliver nothing.
                  const pct = Math.min(
                    100,
                    Math.round((item.estimatedAvailable / item.threshold) * 100),
                  );
                  return (
                    <div key={item.id} className="px-5 py-3 transition-colors hover:bg-surface/30">
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-fg-secondary">
                            {item.name}
                          </p>
                          <p className="font-mono text-[10px] text-clay-400">{item.sku}</p>
                        </div>
                        <div className="text-right">
                          <p
                            className={cn(
                              'text-sm font-bold tabular-nums',
                              item.estimatedAvailable === 0 ? 'text-fg-error' : 'text-fg-brand',
                            )}
                          >
                            {item.estimatedAvailable}
                          </p>
                          <p className="text-[10px] text-clay-400">/{item.threshold}</p>
                        </div>
                      </div>
                      <p className="mt-1 text-[10px] text-clay-400">
                        กรอก {item.nominalStock} · พร้อม {item.readyInventory} · รอชำระ{' '}
                        {item.pendingUnpaidDemand} · ประมาณการ
                      </p>
                      <div className="mt-2">
                        <HBar
                          value={Math.min(item.estimatedAvailable, item.threshold)}
                          max={item.threshold}
                          color={pct <= 60 ? 'bg-coral-500' : 'bg-peach-500'}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ── Page footer: release identity ──
            Deliberately at the END of the page (client ask 2026-10-29): the
            number lives in the top-bar chip and the sidebar line on every
            screen, so down here it only has to be the full, copyable record. */}
        <footer aria-label="เวอร์ชันระบบ">
          <ReleaseCard />
        </footer>
      </div>
    </AdminShell>
  );
}

// ─── Sub Components ───────────────────────────────────────

/**
 * Which build is actually serving requests (audit finding 1, 2026-10-27).
 *
 * The endpoint is public and unauthenticated, so this reads it through the
 * shared `useRelease` hook — one cached request per session that the top bar
 * chip and the sidebar footer line share — instead of this page's old private
 * fetch. Its whole point is answering "what code is actually serving
 * requests?": the stamp used to name a commit that did not contain the
 * deployed routes (reported dbe8acd while serving b057e55), and the dashboard
 * is where an operator should SEE that.
 *
 * `gitSha` carries `-dirty` when the bundle was made from an uncommitted tree:
 * `next build` compiles the working copy, so that build exists in NO commit
 * and cannot be rolled back or diffed by anyone. The verifier refuses to pack
 * such a bundle, so seeing the warning here means a deploy skipped that gate.
 *
 * Placement: the page footer (below Quick Actions), not under the title — the
 * title already carries the always-on chip, and the card is the full record:
 * values worth reading and copying, not a headline.
 */
function ReleaseCard(): React.JSX.Element | null {
  const { release, fetchedAt, failed } = useRelease();
  const [copied, setCopied] = useState(false);

  // Transient "คัดลอกแล้ว": reverts itself, with the timeout cleared on
  // unmount so a fast navigation cannot leak it.
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (failed) {
    return <p className="mt-2 text-xs text-fg-placeholder">ดึงข้อมูลเวอร์ชันไม่สำเร็จ</p>;
  }
  // Silent while loading: an empty line is better than a flicker under the title.
  if (!release) return null;

  const d = deriveRelease(release);
  // Nothing verifiable — say so rather than render an empty card.
  if (!d.usable) {
    return <p className="mt-2 text-xs text-fg-placeholder">ไม่มีข้อมูลเวอร์ชัน</p>;
  }

  const copyText = [
    // Same token the chip renders: the release number when stamped, the raw
    // build id otherwise — the copy payload never disagrees with what is on screen.
    d.displayBuild ? `build ${d.displayBuild}` : 'ไม่มี build id',
    d.shaKnown ? `commit ${release.gitSha}` : 'ไม่มี commit',
    ...(d.refKnown ? [`ref ${release.gitRef}`] : []),
    ...(d.dirty ? [DIRTY_WARNING_TEXT] : []),
  ].join(' · ');

  const handleCopy = (): void => {
    const clip = navigator.clipboard;
    // Clipboard API is absent on insecure origins — fail quietly, the values
    // are still selectable on the card.
    if (!clip) return;
    void clip
      .writeText(copyText)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  return (
    <div className="flex w-full items-start justify-between gap-3 rounded-lg border border-line-subtle bg-surface px-4 py-3">
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-fg-placeholder">เวอร์ชันระบบ</p>
        <div className="mt-1.5">
          <ReleaseBadge variant="full" />
        </div>
        {fetchedAt !== null && (
          <p className="mt-1.5 text-[11px] text-fg-placeholder">
            อ่านค่าเมื่อ {new Date(fetchedAt).toLocaleTimeString('th-TH', { hour12: false })} น.
          </p>
        )}
        {d.dirty && (
          <span className="mt-2 inline-block rounded-md border border-error bg-error px-2 py-0.5 text-xs font-medium text-fg-error">
            {DIRTY_WARNING_TEXT}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 rounded-md border border-line px-2.5 py-1.5 text-xs text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand"
        aria-label="คัดลอกข้อมูลเวอร์ชันระบบ"
      >
        {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
      </button>
    </div>
  );
}

function KPICard({
  icon: Icon,
  label,
  value,
  subtitle,
  iconBg,
  alert = false,
  href,
}: {
  icon: React.ComponentType<Record<string, unknown>>;
  label: string;
  value: string;
  subtitle: string;
  iconBg: string;
  alert?: boolean;
  /**
   * Present = the card is a link. B03: the pending-delivery KPI is all-time
   * `pending_manual_fulfilment`, so the destination is the orders list
   * filtered to exactly that status — never a period-scoped view and never an
   * action. The card performs no write.
   */
  href?: string;
}) {
  const className = cn(
    'transition-smart group rounded-xl border bg-surface p-4 duration-200 hover:border-line',
    alert ? 'border-line-brand shadow-brand-glow' : 'border-line-subtle',
    href && 'block hover:border-line-brand',
  );
  const body = (
    <>
      <div className="mb-3 flex items-center justify-between">
        <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', iconBg)}>
          <Icon size={18} strokeWidth={1.5} />
        </div>
      </div>
      <p className="text-xs font-medium text-fg-placeholder">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        {/* tabular-nums: KPI digits must not reflow as values change */}
        <p className="whitespace-nowrap text-2xl font-bold tabular-nums text-fg">{value}</p>
      </div>
      <p className="mt-1 text-[11px] text-fg-placeholder">{subtitle}</p>
    </>
  );
  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  return <div className={className}>{body}</div>;
}

function MiniStat({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<Record<string, unknown>>;
  tone: 'neutral' | 'muted' | 'brand' | 'positive' | 'negative';
}) {
  return (
    <MetricTile
      label={label}
      tone={tone}
      icon={<Icon size={12} aria-hidden="true" />}
      value={<MoneyValue amount={value} tone={tone === 'negative' ? 'negative' : tone} />}
    />
  );
}

function MetricRow({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-fg-placeholder">{label}</span>
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            'tabular-nums whitespace-nowrap text-sm font-semibold',
            highlight ? 'text-fg-success' : 'text-fg-secondary',
          )}
        >
          {value}
        </span>
        {sub && <span className="text-[10px] text-clay-400">({sub})</span>}
      </div>
    </div>
  );
}

function QuickAction({
  href,
  icon: Icon,
  label,
  badge,
}: {
  href: string;
  icon: React.ComponentType<Record<string, unknown>>;
  label: string;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      className="transition-smart group flex items-center gap-3 rounded-lg border border-line-subtle bg-surface px-4 py-3 duration-200 hover:border-line-brand hover:bg-surface"
    >
      <Icon size={16} className="text-fg-placeholder transition-colors group-hover:text-fg-brand" />
      <span className="flex-1 text-sm font-medium text-fg-secondary transition-colors group-hover:text-fg">
        {label}
      </span>
      {badge !== undefined && (
        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-peach-500/20 px-1.5 text-[10px] font-bold text-fg-brand">
          {badge}
        </span>
      )}
      <ChevronRight
        size={14}
        className="text-fg-placeholder transition-colors group-hover:text-fg-brand"
      />
    </Link>
  );
}
