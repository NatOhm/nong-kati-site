'use client';

/**
 * Admin 3.0 dashboard — ภาพรวมร้าน.
 *
 * Structure copied from the approved V2 prototype, in its own priority order:
 *
 *   1. heading + permission-aware quick actions
 *   2. งานที่ต้องจัดการ      — current operational work, oldest first
 *   3. สถานะงานวันนี้        — what is open right now
 *   4. สรุปตามช่วงวันที่     — money, always labelled by provenance
 *   5. recent orders + low stock, so the page keeps its old drill-downs
 *
 * Two data sources, deliberately separate:
 *  - `/api/v1/admin/ops/queues` carries NO date range. Changing the reporting
 *    period must not change today's queues.
 *  - `/api/v1/admin/dashboard?range=` carries the money and follows the
 *    Bangkok-time window. Nothing here recalculates the financial numbers —
 *    Build 749's services stay the only owner.
 *
 * Permission boundary: quick actions are hidden when the verified role lacks
 * the permission, and the missing capability is NAMED with the roles that can
 * do it. Hiding is presentation only; every destination still checks on the
 * server.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Boxes,
  CheckCircle2,
  Clock,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  DIRTY_WARNING_TEXT,
  ReleaseBadge,
  deriveRelease,
  useRelease,
} from '@/components/layout/ReleaseBadge';
import {
  Admin3Button,
  Admin3EmptyState,
  Admin3ErrorState,
  Admin3LoadingState,
  Admin3Metric,
  Admin3PageHeader,
  Admin3PermissionNote,
  Admin3QueueCard,
} from '@/components/admin3/shared';
import { adminFetch, adminJson } from '@/lib/adminSession';
import { readVerifiedIdentity } from '@/lib/admin3Identity';
import { createLatestRequestGuard } from '@/lib/latestRequest';
import { roleHasPermission } from '@/lib/rbac';
import { formatThb } from '@/lib/pricing';
import { orderStatusLabel } from '@/lib/orderStatus';
import type { OpsQueueId, OpsQueueView } from '@/lib/opsQueues';
import { QUEUE_OLDEST_PREFIX } from '@/lib/opsQueueCopy';
import { type AdminRole, type Permission } from '@/types/auth';

// ─── Wire types (what the two endpoints answer) ────────────────────────────

interface DashboardData {
  sales: {
    todayOrders: number;
    todayRevenue: number;
    todayCompleted: number;
    todayFailed: number;
    pendingManualFulfilment: number;
    lowStockAlerts: number;
  };
  period: { preset: string; labelTh: string; bucket: 'day' | 'month' };
  revenue: {
    grossRevenue: number;
    cashReceived: number;
    walletDeposits: number;
    totalIncomingCash: number;
    unverifiedRevenue: number;
    unverifiedOrders: number;
    grossProfit: number;
    knownCostRevenue: number;
    profitCoveragePct: number;
  };
  recentOrders: {
    id: string;
    customer: string;
    product: string;
    amount: number;
    status: string;
    time: string;
  }[];
}

interface QueuesResponse {
  queues: OpsQueueView[];
  generatedAt: string;
}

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

const QUEUE_ICON: Record<OpsQueueId, LucideIcon> = {
  slip: Banknote,
  blocked: AlertTriangle,
  ready: Package,
  messages: MessageSquare,
  lowStock: Boxes,
};

const QUEUE_TONE: Record<OpsQueueId, 'neutral' | 'warning' | 'danger' | 'info' | 'success'> = {
  slip: 'warning',
  blocked: 'danger',
  ready: 'info',
  messages: 'info',
  lowStock: 'warning',
};

/** Age in the same wording the queue rows use. */
function formatWait(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'ไม่ทราบ';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'น้อยกว่า 1 นาที';
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม.`;
  return `${Math.floor(hours / 24)} วัน`;
}

function formatOrderTime(iso: string): string {
  return new Date(iso).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminDashboardPage(): React.JSX.Element {
  const [role, setRole] = useState<AdminRole | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [queues, setQueues] = useState<OpsQueueView[]>([]);
  const [queuesError, setQueuesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [queuesLoading, setQueuesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [preset, setPreset] = useState('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // The role is the one /me verified (shared with the shell). The page prop
  // below is only a placeholder and never becomes a permission decision.
  useEffect(() => {
    const cached = readVerifiedIdentity();
    if (cached) setRole(cached.role);
    let cancelled = false;
    adminFetch('/api/v1/auth/admin/me')
      .then(async (response) =>
        response.ok ? ((await response.json()) as { role?: string | null }) : null,
      )
      .then((me) => {
        if (cancelled || !me?.role) return;
        setRole(me.role as AdminRole);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const loadQueues = useCallback(async (): Promise<void> => {
    try {
      const result = await adminJson<QueuesResponse>('/api/v1/admin/ops/queues');
      setQueues(result.queues);
      setQueuesError(null);
    } catch {
      setQueuesError('โหลดคิวงานไม่สำเร็จ — ตัวเลขด้านล่างไม่ใช่ศูนย์ แต่ยังไม่ได้รับข้อมูล');
    } finally {
      setQueuesLoading(false);
    }
  }, []);

  /**
   * Newest request wins (NK02-01 / NK03-02): a slower 30-day answer must not
   * land under a newer 7-day label, and an old error must not replace a newer
   * success. Same guard as inventory and finance.
   */
  const moneyGuard = useRef(createLatestRequestGuard());

  const loadMoney = useCallback(async (): Promise<void> => {
    const request = moneyGuard.current.begin();
    try {
      const params = new URLSearchParams({ range: preset });
      if (preset === 'custom') {
        if (customFrom) params.set('from', customFrom);
        if (customTo) params.set('to', customTo);
      }
      const result = await adminJson<DashboardData>(
        `/api/v1/admin/dashboard?${params.toString()}`,
        { signal: request.signal },
      );
      if (!request.isCurrent()) return;
      setData(result);
      setError(null);
      setLastUpdated(Date.now());
    } catch {
      if (!request.isCurrent()) return;
      setError('โหลดข้อมูลการเงินไม่สำเร็จ — คิวงานด้านบนยังใช้ได้');
    } finally {
      if (request.isCurrent()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [preset, customFrom, customTo]);

  useEffect(() => {
    void loadQueues();
  }, [loadQueues]);

  useEffect(() => {
    void loadMoney();
    const guard = moneyGuard.current;
    return () => guard.cancel();
  }, [loadMoney]);

  // A dashboard left open on a second monitor showed the morning's totals
  // (client report 2026-11-13). Poll while visible, refresh on return.
  useEffect(() => {
    const tick = (): void => {
      if (document.visibilityState !== 'visible') return;
      void loadQueues();
      void loadMoney();
    };
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [loadQueues, loadMoney]);

  const refresh = (): void => {
    setRefreshing(true);
    void loadQueues();
    void loadMoney();
  };

  const can = useCallback(
    (permission: Permission): boolean => (role ? roleHasPermission(role, permission) : false),
    [role],
  );

  const quickActions = useMemo(
    () =>
      [
        {
          key: 'search-order',
          label: 'ค้นหาคำสั่งซื้อ',
          href: '/management/orders',
          permission: 'orders:read' as Permission,
          icon: Search,
        },
        {
          key: 'restock',
          label: 'เติมสต็อก',
          href: '/management/inventory',
          permission: 'inventory:upload' as Permission,
          icon: Boxes,
        },
        {
          key: 'add-product',
          label: 'เพิ่มสินค้า',
          href: '/management/products',
          permission: 'products:write' as Permission,
          icon: Plus,
        },
        {
          key: 'messages',
          label: 'เปิดกล่องข้อความ',
          href: '/management/tickets',
          permission: 'tickets:read' as Permission,
          icon: MessageSquare,
        },
      ] as const,
    [],
  );

  const slipQueue = queues.find((queue) => queue.id === 'slip');
  const unreadMessages = queues.find((queue) => queue.id === 'messages');
  const blockedQueue = queues.find((queue) => queue.id === 'blocked');
  const readyQueue = queues.find((queue) => queue.id === 'ready');
  const lowStockQueue = queues.find((queue) => queue.id === 'lowStock');

  const oldestQueue = queues
    .filter((queue) => queue.count > 0 && queue.oldest)
    .sort(
      (a, b) => new Date(a.oldest ?? 0).getTime() - new Date(b.oldest ?? 0).getTime(),
    )[0];

  const openWork = (blockedQueue?.count ?? 0) + (readyQueue?.count ?? 0);
  const money = data?.revenue;
  const label = data?.period.labelTh ?? 'วันนี้';

  return (
    <AdminShell
      staffRole="super_admin"
      notificationCount={(slipQueue?.count ?? 0) + (blockedQueue?.count ?? 0)}
      breadcrumbs={[{ label: 'ภาพรวม' }, { label: 'แดชบอร์ด' }]}
    >
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="ภาพรวม"
          title="ภาพรวมร้าน"
          description="ติดตามงานปัจจุบันและผลการขาย — งานที่ค้างมาก่อนตัวเลขย้อนหลังเสมอ"
          actions={
            <>
              {quickActions
                .filter((action) => can(action.permission))
                .map((action) => (
                  <Link
                    key={action.key}
                    href={action.href}
                    className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-line-subtle bg-surface px-4 text-sm font-semibold text-fg hover:bg-surface-base"
                  >
                    <action.icon size={16} strokeWidth={1.65} aria-hidden={true} />
                    {action.label}
                  </Link>
                ))}
              <Admin3Button
                size="sm"
                onClick={refresh}
                loading={refreshing}
                aria-label="รีเฟรชข้อมูลแดชบอร์ด"
              >
                <RefreshCw size={14} aria-hidden="true" />
                รีเฟรช
              </Admin3Button>
            </>
          }
        />

        {/* Restricted capabilities are named, not simply missing. */}
        {role && quickActions.some((action) => !can(action.permission)) && (
          <div className="rounded-[8px] border border-line bg-surface-sunken px-3 py-2">
            <p className="text-xs font-medium text-fg-secondary">การดำเนินการที่บทบาทนี้ทำไม่ได้</p>
            <ul className="mt-1 space-y-0.5">
              {quickActions
                .filter((action) => !can(action.permission))
                .map((action) => (
                  <li key={action.key}>
                    <Admin3PermissionNote
                      permission={action.permission}
                      action={action.label}
                    />
                  </li>
                ))}
            </ul>
          </div>
        )}

        {/* ── 1 + 2: current work first ── */}
        <div className="grid gap-[15px] xl:grid-cols-[minmax(0,1.7fr)_minmax(250px,1fr)]">
          <section
            aria-labelledby="ops-queues"
            className="min-w-0 rounded-[12px] border border-line-subtle bg-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3.5">
              <h2 id="ops-queues" className="text-[19px] font-semibold text-fg">
                งานที่ต้องจัดการ
              </h2>
              {oldestQueue?.oldest ? (
                <span className="rounded-[6px] bg-[#f7e7cb] px-2 py-1 text-xs font-semibold text-[#784411]">
                  เก่าสุด {QUEUE_OLDEST_PREFIX[oldestQueue.id]} {formatWait(oldestQueue.oldest)} ·{' '}
                  {oldestQueue.label}
                </span>
              ) : queues.some((queue) => queue.count > 0) ? (
                // Low stock is real work with no clock on it. Saying "no work"
                // beside a non-zero row was the wrong summary of an honest list.
                <span className="text-xs text-fg-muted">
                  งานค้างรวม {queues.reduce((sum, queue) => sum + queue.count, 0)} รายการ ·
                  คิวสต็อกต่ำไม่มีเวลารอ
                </span>
              ) : (
                <span className="text-xs text-fg-muted">ไม่มีงานค้างในคิวที่บทบาทนี้เห็น</span>
              )}
            </div>

            {queuesLoading ? (
              <div className="p-4">
                <Admin3LoadingState label="กำลังโหลดคิวงาน" rows={4} />
              </div>
            ) : queuesError ? (
              <div className="p-4">
                <Admin3ErrorState
                  title="โหลดคิวงานไม่สำเร็จ"
                  message={queuesError}
                  onRetry={() => {
                    setQueuesLoading(true);
                    void loadQueues();
                  }}
                />
              </div>
            ) : queues.length === 0 ? (
              <div className="p-4">
                <Admin3EmptyState
                  subject="คิวงาน"
                  description="บทบาทนี้ไม่มีสิทธิ์เปิดคิวใด ๆ — ติดต่อผู้ดูแลระบบหากคิดว่าไม่ถูกต้อง"
                />
              </div>
            ) : (
              <ul className="divide-y divide-line-subtle">
                {queues.map((queue) => (
                  <Admin3QueueCard
                    key={queue.id}
                    icon={QUEUE_ICON[queue.id]}
                    label={queue.label}
                    count={queue.count}
                    href={queue.href}
                    oldestLabel={
                      queue.oldest
                        ? `${QUEUE_OLDEST_PREFIX[queue.id]} ${formatWait(queue.oldest)}`
                        : null
                    }
                    ageBasis={queue.count > 0 ? queue.ageBasis : null}
                    emptyReason={queue.emptyReason}
                    tone={QUEUE_TONE[queue.id]}
                  />
                ))}
              </ul>
            )}

            <p className="border-t border-line-subtle px-4 py-2.5 text-[11px] leading-relaxed text-fg-muted">
              ทุกคิวใช้กฎเดียวกับหน้าปลายทาง · เวลาที่แสดงคือเวลาอัปโหลดสลิป เวลาข้อความลูกค้า
              หรือเวลาที่เปิดคำสั่งซื้อ — ไม่ใช่นาฬิกาการชำระเงิน เพราะระบบยังไม่มีฟิลด์นั้น
              และยังไม่มีกำหนดส่ง จึงไม่แสดงงานเกินกำหนด
            </p>
          </section>

          <section
            aria-labelledby="today-status"
            className="min-w-0 rounded-[12px] border border-line-subtle bg-surface"
          >
            <div className="border-b border-line-subtle px-4 py-3.5">
              <h2 id="today-status" className="text-[19px] font-semibold text-fg">
                สถานะงานวันนี้
              </h2>
            </div>
            <div className="px-4 py-3">
              {data === null && loading ? (
                <Admin3LoadingState label="กำลังโหลดสถานะงานวันนี้" rows={3} />
              ) : (
                <ul className="divide-y divide-line-subtle">
                  <SummaryRow
                    icon={ShoppingCart}
                    label="คำสั่งซื้อที่เปิดวันนี้"
                    value={data?.sales.todayOrders ?? 0}
                    hint={`สำเร็จ ${data?.sales.todayCompleted ?? 0} · ล้มเหลว ${data?.sales.todayFailed ?? 0}`}
                    href="/management/orders"
                  />
                  <SummaryRow
                    icon={Clock}
                    label="ชำระแล้ว แต่ยังไม่ส่งมอบ"
                    value={openWork}
                    hint={`รอของ ${blockedQueue?.count ?? 0} · พร้อมส่ง ${readyQueue?.count ?? 0}`}
                    href="/management/orders?queue=ready"
                  />
                  {can('tickets:read') && (
                    <SummaryRow
                      icon={MessageSquare}
                      label="ข้อความลูกค้ายังไม่ได้อ่าน"
                      value={unreadMessages?.count ?? 0}
                      hint="บทสนทนาที่ยังไม่มีใครในทีมอ่าน"
                      href="/management/tickets?unread=1"
                    />
                  )}
                </ul>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-fg-muted">
                ตัวเลขในคิวคำสั่งซื้อกับข้อความอาจเป็นงานเดียวกันได้ — ไม่ได้บวกกันเพื่อหลีกเลี่ยงการนับซ้ำ
              </p>
            </div>
          </section>
        </div>

        {/* ── 3: money, by period, with provenance ── */}
        <section
          aria-labelledby="finance-summary"
          className="min-w-0 rounded-[12px] border border-line-subtle bg-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3.5">
            <h2 id="finance-summary" className="text-[19px] font-semibold text-fg">
              สรุปตามช่วงวันที่
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/management/finance"
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-fg-brand hover:underline"
              >
                เปิดการเงิน <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
              <label htmlFor="dashboard-range" className="sr-only">
                ช่วงเวลา
              </label>
              <select
                id="dashboard-range"
                value={preset}
                onChange={(event) => setPreset(event.target.value)}
                className="h-9 rounded-[8px] border border-line-subtle bg-surface px-2 text-sm text-fg"
              >
                {RANGE_OPTIONS.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
              {preset === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <label htmlFor="dashboard-from" className="sr-only">
                    ตั้งแต่วันที่
                  </label>
                  <input
                    id="dashboard-from"
                    type="date"
                    value={customFrom}
                    onChange={(event) => setCustomFrom(event.target.value)}
                    className="h-9 rounded-[8px] border border-line-subtle bg-surface px-2 text-sm text-fg"
                  />
                  <span className="text-sm text-fg-muted">ถึง</span>
                  <label htmlFor="dashboard-to" className="sr-only">
                    ถึงวันที่
                  </label>
                  <input
                    id="dashboard-to"
                    type="date"
                    value={customTo}
                    onChange={(event) => setCustomTo(event.target.value)}
                    className="h-9 rounded-[8px] border border-line-subtle bg-surface px-2 text-sm text-fg"
                  />
                </div>
              )}
              <span className="text-sm text-fg-muted">{label} · เวลาไทย</span>
            </div>
          </div>

          <div className="px-4 py-4">
            {error && data === null ? (
              <Admin3ErrorState
                title="โหลดข้อมูลการเงินไม่สำเร็จ"
                message={error}
                onRetry={() => void loadMoney()}
              />
            ) : data === null ? (
              <Admin3LoadingState label="กำลังโหลดสรุปการเงิน" rows={3} />
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-3">
                  <Admin3Metric
                    label={`ยอดขายที่ยืนยันแล้ว · ${label}`}
                    value={formatThb(money?.grossRevenue ?? 0)}
                    provenance="confirmed"
                    explanation="ผลรวมของคำสั่งซื้อที่อยู่ในสถานะรับรู้รายได้ตามบริการการเงินเดิม (Build 749) ภายในช่วงวันที่นี้ ไม่ได้คำนวณใหม่ในหน้านี้"
                  />
                  <Admin3Metric
                    label={`เงินเข้าที่ตรวจสอบได้ · ${label}`}
                    value={formatThb(money?.totalIncomingCash ?? 0)}
                    provenance="confirmed"
                    explanation="ยอดรับชำระจากผู้ให้บริการบวกเงินเติมกระเป๋าที่มีหลักฐาน ไม่นับการจ่ายด้วยเครดิตกระเป๋าเป็นเงินเข้าใหม่"
                  />
                  <Admin3Metric
                    label={`กำไรขั้นต้นที่คำนวณได้ · ${label}`}
                    value={formatThb(money?.grossProfit ?? 0)}
                    provenance="estimated"
                    caveat={`ครอบคลุมต้นทุน ${money?.profitCoveragePct ?? 0}% ของรายได้ก่อน VAT`}
                    explanation="รายได้ก่อน VAT ลบต้นทุนสินค้าที่บันทึกไว้ (ส่วนที่ทราบต้นทุน) ไม่ใช่กำไรสุทธิ และยังไม่มีค่าธรรมเนียมผู้ให้บริการและต้นทุนจากการคืนเงิน"
                  />
                </div>

                <p className="mt-3 text-[11px] leading-relaxed text-fg-muted">
                  มูลค่าที่รอตรวจสลิป {formatThb(slipQueue?.valueThb ?? 0)} ({slipQueue?.count ?? 0}{' '}
                  รายการ) <span className="font-semibold">ยังไม่นับเป็นรายได้</span> เพราะยังไม่ผ่านการยืนยัน
                  · ยอดที่ยังไม่มีหลักฐานการรับเงิน {formatThb(money?.unverifiedRevenue ?? 0)} (
                  {money?.unverifiedOrders ?? 0} ออเดอร์) เป็นยอดขายบนกระดาษ ไม่ใช่เงินที่ได้รับ ·
                  รายได้ที่ทราบต้นทุน {formatThb(money?.knownCostRevenue ?? 0)} จากยอดขาย{' '}
                  {formatThb(money?.grossRevenue ?? 0)} — กำไรที่แสดงจึงเป็นส่วนที่คำนวณได้เท่านั้น
                </p>

                {lastUpdated !== null && (
                  <p className="mt-2 text-[11px] text-fg-placeholder">
                    อัปเดตล่าสุด{' '}
                    {new Date(lastUpdated).toLocaleTimeString('th-TH', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}{' '}
                    น.
                  </p>
                )}
              </>
            )}
          </div>
        </section>

        {/* ── 4: existing drill-downs ── */}
        <div className="grid gap-[15px] xl:grid-cols-[minmax(0,1.7fr)_minmax(250px,1fr)]">
          <section
            aria-labelledby="recent-orders"
            className="min-w-0 rounded-[12px] border border-line-subtle bg-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3.5">
              <h2 id="recent-orders" className="text-[19px] font-semibold text-fg">
                คำสั่งซื้อล่าสุด
              </h2>
              <Link href="/management/orders" className="text-sm font-semibold text-fg-brand hover:underline">
                ดูทั้งหมด
              </Link>
            </div>
            {data === null && loading ? (
              <div className="p-4">
                <Admin3LoadingState label="กำลังโหลดคำสั่งซื้อล่าสุด" rows={3} />
              </div>
            ) : (data?.recentOrders.length ?? 0) === 0 ? (
              <div className="p-4">
                <Admin3EmptyState subject="คำสั่งซื้อล่าสุด" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <caption className="sr-only">คำสั่งซื้อล่าสุด</caption>
                  <thead>
                    <tr className="bg-surface-sunken text-left text-xs uppercase tracking-[0.04em] text-fg-muted">
                      <th scope="col" className="px-4 py-2 font-semibold">เลขที่</th>
                      <th scope="col" className="px-4 py-2 font-semibold">สินค้า</th>
                      <th scope="col" className="px-4 py-2 font-semibold">สถานะ</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">ยอด</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">เวลา</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.recentOrders.map((order) => (
                      <tr key={order.id} className="border-t border-line-subtle">
                        <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-fg-secondary">
                          {order.id}
                        </td>
                        <td className="max-w-[220px] truncate px-4 py-2 text-fg-secondary">
                          {order.product}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-xs text-fg-muted">
                          {orderStatusLabel(order.status)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-fg-secondary">
                          {formatThb(order.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right text-xs text-fg-muted">
                          {formatOrderTime(order.time)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {can('inventory:read') && (
          <section
            aria-labelledby="low-stock"
            className="min-w-0 rounded-[12px] border border-line-subtle bg-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3.5">
              <h2 id="low-stock" className="flex items-center gap-2 text-[19px] font-semibold text-fg">
                <TrendingUp size={17} strokeWidth={1.65} aria-hidden="true" />
                สต็อกต่ำ
              </h2>
              <Link
                href="/management/inventory?low=1"
                className="text-sm font-semibold text-fg-brand hover:underline"
              >
                ดูทั้งหมด
              </Link>
            </div>
            <div className="px-4 py-3">
              {lowStockQueue && lowStockQueue.count === 0 ? (
                <p className="text-sm text-fg-muted">{lowStockQueue.emptyReason}</p>
              ) : (
                <>
                  <p className="text-sm text-fg-secondary">
                    {lowStockQueue?.count ?? 0} สินค้าต่ำกว่าเกณฑ์ · ใช้ตัวเลขประมาณการที่พร้อมส่งจริง
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {(lowStockQueue?.items ?? []).map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate text-fg-secondary">{item.title}</span>
                        <span className="shrink-0 tabular-nums text-xs text-fg-muted">{item.meta}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="border-t border-line-subtle px-4 py-2.5">
              <div className="flex flex-wrap gap-2">
                {can('reports:read') && (
                  <Link
                    href="/management/reports"
                    className="text-xs font-semibold text-fg-brand hover:underline"
                  >
                    เปิดรายงานการเงิน
                  </Link>
                )}
                {can('reports:read') && (
                  <Link
                    href="/management/analytics"
                    className="text-xs font-semibold text-fg-brand hover:underline"
                  >
                    เปิด Analytics
                  </Link>
                )}
              </div>
            </div>
          </section>
          )}
        </div>

        <p className="flex items-center gap-1.5 text-[11px] text-fg-placeholder">
          <CheckCircle2 size={12} aria-hidden="true" />
          ตัวเลขเงินทั้งหมดมาจากบริการเดิม ไม่ได้คำนวณใหม่ในหน้านี้ · คิวงานไม่ขึ้นกับช่วงวันที่ด้านบน
        </p>

        {/* Release identity stays a dashboard capability: it is the one place
            that answers "which build is actually serving requests?". */}
        <footer aria-label="เวอร์ชันระบบ">
          <ReleaseCard />
        </footer>
      </div>
    </AdminShell>
  );
}

/**
 * Which build is serving requests (audit finding 1, 2026-10-27).
 *
 * The endpoint is public, so this reads it through the shared `useRelease`
 * hook — one cached request per session that the top bar chip also uses.
 * `gitSha` carries `-dirty` when the bundle came from an uncommitted tree; that
 * build exists in no commit and cannot be rolled back, which is why the
 * warning stays visible here.
 */
function ReleaseCard(): React.JSX.Element | null {
  const { release, fetchedAt, failed } = useRelease();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (failed) {
    return <p className="text-xs text-fg-placeholder">ดึงข้อมูลเวอร์ชันไม่สำเร็จ</p>;
  }
  if (!release) return null;

  const d = deriveRelease(release);
  if (!d.usable) {
    return <p className="text-xs text-fg-placeholder">ไม่มีข้อมูลเวอร์ชัน</p>;
  }

  const copyText = [
    d.displayBuild ? `build ${d.displayBuild}` : 'ไม่มี build id',
    d.shaKnown ? `commit ${release.gitSha}` : 'ไม่มี commit',
    ...(d.refKnown ? [`ref ${release.gitRef}`] : []),
    ...(d.dirty ? [DIRTY_WARNING_TEXT] : []),
  ].join(' · ');

  const handleCopy = (): void => {
    const clip = navigator.clipboard;
    if (!clip) return;
    void clip
      .writeText(copyText)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  return (
    <div className="flex w-full items-start justify-between gap-3 rounded-[12px] border border-line-subtle bg-surface px-4 py-3">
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
          <span className="mt-2 inline-block rounded-[6px] border border-error bg-error px-2 py-0.5 text-xs font-medium text-fg-error">
            {DIRTY_WARNING_TEXT}
          </span>
        )}
      </div>
      <Admin3Button size="sm" onClick={handleCopy} aria-label="คัดลอกข้อมูลเวอร์ชันระบบ">
        {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
      </Admin3Button>
    </div>
  );
}

function SummaryRow({
  icon: Icon,
  label,
  value,
  hint,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  hint: string;
  href: string;
}): React.JSX.Element {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-2.5 hover:text-fg">
        <span className="grid shrink-0 place-items-center rounded-[6px] bg-surface-sunken p-1.5 text-fg-muted">
          <Icon size={16} strokeWidth={1.65} aria-hidden={true} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-fg">{label}</span>
          <span className="mt-0.5 block text-xs text-fg-muted">{hint}</span>
        </span>
        <span className="shrink-0 tabular-nums text-lg font-bold text-fg">{value}</span>
      </Link>
    </li>
  );
}
