'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Eye, XCircle, CheckCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

import { AdminShell } from '@/components/layout/AdminShell';
import {
  DataTable,
  RowDensityToggle,
  TableRowState,
  useTableDensity,
} from '@/components/admin/DataTable';
import { ListHeader, ListToolbar, ListToolbarGroup } from '@/components/admin/ListToolbar';
import {
  OrderDetailWorkspace,
  type OrderDetail,
  type RefundDraft,
} from '@/components/admin/OrderDetailWorkspace';
import { StatusBanner } from '@/components/admin/OperationalSurface';
import { useAdminIdentity } from '@/components/layout/useAdminIdentity';
import { adminJson, adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { formatThb } from '@/lib/pricing';
import { formatOrderLineDetail, orderLineOptionLabel } from '@/lib/orderLineLabel';
import { paymentMethodLabel } from '@/lib/paymentMethods';
import {
  orderFulfillmentLabel,
  orderPaymentLabel,
  withStatusColors,
} from '@/lib/orderStatus';
import { slipCheckLabel } from '@/lib/slipCheckReason';
import { QUEUE_LABEL, type OrderQueueId } from '@/lib/opsQueueCopy';
import { ROLE_PERMISSIONS } from '@/types/auth';

/**
 * Admin Orders — real data from /api/v1/admin/orders.
 * ระบบตรวจสอบการชำระเงิน: pending_payment / pending_manual_fulfilment orders
 * expose ยืนยันการชำระเงิน — server claims atomically, assigns gift codes,
 * decrements stock and completes the order in one transaction.
 */

interface OrderRow {
  id: string;
  orderNumber: string;
  customerEmail: string;
  status: string;
  paymentMethod: string | null;
  subtotalThb: number;
  discountThb: number;
  totalThb: number;
  itemCount: number;
  manualFulfilmentReason: string | null;
  /** Customer sent a slip for manual check (ส่งสลิปให้แอดมินตรวจ). */
  slipImageUrl: string | null;
  /** Auto-verification success (ref + verified amount + provider) when the slip passed. */
  slip: { ref: string; amountThb: number; verifiedAt: string | null; by: string | null } | null;
  /** Last auto-check (success or fail) — null when never checked. */
  slipCheck: { provider: string | null; error: string | null; checkedAt: string | null } | null;
  createdAt: string;
  completedAt: string | null;
}

/** Masked delivery overview + audited reveal payload from GET /orders/:id/delivery. */
interface DeliveryLine {
  itemId: string;
  productNameTh: string;
  skuCode: string;
  deliveryStatus: string | null;
  latestCode: { id: string; status: string | null; createdAt: string | null } | null;
  codesCount: number;
}

interface RevealedCode {
  itemId: string;
  productNameTh: string;
  skuCode: string;
  code: string;
  status: string | null;
  createdAt: string | null;
}

interface DeliveryReveal {
  id: string;
  orderNumber: string;
  lines: DeliveryLine[];
  revealedCodes: RevealedCode[];
}

// Labels come from the shared map (src/lib/orderStatus.ts); this page owns
// only the per-status text color. The key set doubles as the status-filter
// chip list below, so it stays explicit.
const STATUS_LABELS = withStatusColors({
  pending_payment: 'text-amber-600',
  payment_confirmed: 'text-sapphire-700',
  pending_manual_fulfilment: 'text-fg-brand',
  code_delivered: 'text-fg-success',
  completed: 'text-fg-success',
  refunded: 'text-fg-error',
  failed: 'text-fg-error',
  expired: 'text-fg-muted',
  abandoned: 'text-fg-muted',
});

export default function AdminOrdersPage(): React.JSX.Element {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [selectedOrder, setSelectedOrder] = useState<OrderDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  /**
   * Operational queue from the dashboard link (`?queue=slip|blocked|ready`).
   * The server applies the SAME rule the dashboard counted with, so the badge
   * and this list cannot disagree.
   */
  const [queueFilter, setQueueFilter] = useState<OrderQueueId | null>(null);
  /** Arrived from a support conversation (`?from=ticket&ticket=<id>`). */
  const [ticketOrigin, setTicketOrigin] = useState<string | null>(null);
  /** A `?status=` the route does not recognise — reported, never applied. */
  const [invalidStatus, setInvalidStatus] = useState<string | null>(null);
  /** The URL is read once before the first fetch, so a deep link loads filtered. */
  const [urlReady, setUrlReady] = useState(false);
  /**
   * `?order=<id>` re-opens one order. The inventory handoff links back with it,
   * so "replenish this variant, then return to the order" ends on the record
   * the operator started from — with the readiness numbers re-read.
   */
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  /** The last id this page auto-opened, so a re-render cannot refetch it. */
  const autoOpenedRef = useRef<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { density, toggle: toggleDensity } = useTableDensity();
  // Client-side gating only mirrors the server: the drawer offers the restock
  // handoff to roles that can actually open inventory, and a handoff NOTE to
  // the rest. While identity loads, no link is offered (server still enforces).
  const { identity } = useAdminIdentity();
  const perms = identity ? (ROLE_PERMISSIONS[identity.role] ?? []) : null;
  const canRestock = perms
    ? perms.includes('inventory:read') && perms.includes('inventory:upload')
    : false;
  const canDeliver = perms ? perms.includes('orders:write') : true;
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  /** Newest load() wins: its AbortController supersedes any in-flight one. */
  const loadAbortRef = useRef<AbortController | null>(null);
  /** Draft inputs vs applied filters — search runs on Enter/ค้นหา only. */
  const [emailInput, setEmailInput] = useState('');
  const [orderNumberInput, setOrderNumberInput] = useState('');
  const [emailFilter, setEmailFilter] = useState('');
  const [orderNumberFilter, setOrderNumberFilter] = useState('');
  /** Explicit, permission-gated delivery-code reveal (never automatic). */
  const [revealBusy, setRevealBusy] = useState(false);
  const [revealData, setRevealData] = useState<DeliveryReveal | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Latest-wins: abort the in-flight load before starting another, and
    // only the still-current request may write orders/statusCounts. Without
    // this, overlapping loads (StrictMode's double mount effect, quick
    // filter changes) apply responses out of order and a stale unfiltered
    // response silently clobbers the filter the user just applied — exactly
    // the "never silently fall back to the unfiltered list" invariant the
    // e2e filter spec guards (admin-search-history-reveal, 2026-10-17).
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (emailFilter) params.set('email', emailFilter);
      if (orderNumberFilter) params.set('orderNumber', orderNumberFilter);
      if (queueFilter) params.set('queue', queueFilter);
      const data = await adminJson<{ orders: OrderRow[]; statusCounts: Record<string, number> }>(
        `/api/v1/admin/orders/search${params.size ? `?${params}` : ''}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted || loadAbortRef.current !== controller) return;
      setOrders(data.orders);
      setStatusCounts(data.statusCounts);
      setLoadError(null);
    } catch {
      // A superseded/aborted load is expected — only a live one is an error.
      if (controller.signal.aborted || loadAbortRef.current !== controller) return;
      // The table owns its own failure state; the action banner stays for
      // mutations (verify / refund), so a failed read cannot look like a
      // failed payment confirmation.
      setLoadError('โหลดคำสั่งซื้อไม่สำเร็จ');
    } finally {
      if (loadAbortRef.current === controller) setLoading(false);
    }
  }, [statusFilter, emailFilter, orderNumberFilter, queueFilter]);

  // Deep links are applied BEFORE the first fetch: a refused delete arrives as
  // `?orderNumber=NK-…`, and the pending-delivery KPI arrives as
  // `?status=pending_manual_fulfilment`. The status value is validated against
  // the real status set; an unknown value is reported and ignored (falling
  // back to the unfiltered list) instead of sending a typo to the API and
  // rendering a plausible "no pending orders" screen. Draft inputs and the
  // filter are client state only (no useSearchParams/Suspense).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialOrderNumber = params.get('orderNumber');
    if (initialOrderNumber) {
      setOrderNumberInput(initialOrderNumber);
      setOrderNumberFilter(initialOrderNumber);
    }
    const rawStatus = params.get('status');
    if (rawStatus) {
      if (Object.hasOwn(STATUS_LABELS, rawStatus)) setStatusFilter(rawStatus);
      else setInvalidStatus(rawStatus);
    }
    const rawQueue = params.get('queue');
    if (rawQueue === 'slip' || rawQueue === 'blocked' || rawQueue === 'ready') {
      setQueueFilter(rawQueue);
    }
    const rawOrder = params.get('order');
    if (rawOrder) setOpenOrderId(rawOrder);
    const ticketId = params.get('ticket');
    if (params.get('from') === 'ticket' && ticketId) setTicketOrigin(ticketId);
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!openOrderId || autoOpenedRef.current === openOrderId) return undefined;
    autoOpenedRef.current = openOrderId;
    let alive = true;
    adminJson<OrderDetail>(`/api/v1/admin/orders/${openOrderId}`)
      .then((detail) => {
        if (alive) setSelectedOrder(detail);
      })
      .catch(() => {
        if (alive) setActionError('โหลดรายละเอียดไม่สำเร็จ — เปิดจากรายการอีกครั้ง');
      });
    return () => {
      alive = false;
    };
  }, [openOrderId]);

  useEffect(() => {
    if (urlReady) void load();
  }, [load, urlReady]);

  /**
   * Status is a canonical address, not just component state: `router.replace`
   * semantics without pulling in the router (the page already reads the URL
   * directly on mount). A filter change never stacks a history entry.
   */
  const applyStatus = (next: string) => {
    setStatusFilter(next);
    // A status chip is a different question from a queue: choosing one clears
    // the queue so the header never claims a rule the rows do not follow.
    setQueueFilter(null);
    setInvalidStatus(null);
    const params = new URLSearchParams(window.location.search);
    if (next) params.set('status', next);
    else params.delete('status');
    params.delete('queue');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  };

  const applySearch = () => {
    setEmailFilter(emailInput.trim());
    setOrderNumberFilter(orderNumberInput.trim());
  };

  const openDetail = async (id: string) => {
    try {
      const detail = await adminJson<OrderDetail>(`/api/v1/admin/orders/${id}`);
      setSelectedOrder(detail);
    } catch {
      setActionError('โหลดรายละเอียดไม่สำเร็จ');
    }
  };

  /**
   * ระบบตรวจสอบการชำระเงิน — confirm the slip: server fulfils codes + stock.
   */
  const verifyPayment = async (id: string, bankRef: string) => {
    setVerifyingId(id);
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await adminJson<{ status: string; codesDelivered?: number; message?: string }>(
        `/api/v1/admin/orders/${id}/verify-payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bankRef }),
        },
      );
      if (res.status === 'completed') {
        setActionMessage(`ยืนยันสำเร็จ — ส่งโค้ดแล้ว ${res.codesDelivered ?? 0} รายการ`);
      } else {
        setActionMessage(res.message ?? 'ยืนยันแล้ว');
      }
      setSelectedOrder(null);
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setActionError(
        msg.includes('ALREADY_CONFIRMED')
          ? 'ออเดอร์นี้ถูกยืนยันไปแล้ว'
          : msg.includes('BANK_REF_ALREADY_USED')
            ? 'หมายเลขอ้างอิงนี้ใช้ยืนยันออเดอร์อื่นไปแล้ว — ตรวจสลิปอีกครั้ง'
            : msg.includes('BANK_REF')
              ? 'กรอกหมายเลขอ้างอิงการโอนจากสลิปให้ถูกต้องก่อนยืนยัน'
              : msg.includes('FORBIDDEN')
                ? 'ไม่มีสิทธิ์ยืนยันการชำระเงิน'
                : 'ยืนยันไม่สำเร็จ กรุณาลองใหม่',
      );
    } finally {
      setVerifyingId(null);
    }
  };
  /**
   * ส่งอีเมลยืนยันออเดอร์ซ้ำ — สำหรับกรณีเมลไม่ถึงลูกค้า.
   * ปลายทางคืออีเมลที่บันทึกไว้กับออเดอร์เสมอ (ฝั่งเซิร์ฟเวอร์บังคับ)
   */
  const resendEmail = async (id: string) => {
    setResendingId(id);
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await adminJson<{ data: { sentTo: string } }>(
        `/api/v1/admin/orders/${id}/resend-email`,
        { method: 'POST' },
      );
      setActionMessage(`ส่งอีเมลยืนยันซ้ำไปที่ ${res.data.sentTo} แล้ว`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setActionError(
        msg.includes('FORBIDDEN') || msg.includes('INSUFFICIENT_PERMISSIONS')
          ? 'ไม่มีสิทธิ์ส่งอีเมลซ้ำ'
          : msg.includes('EMAIL_SEND_FAILED')
            ? 'ส่งอีเมลไม่สำเร็จ — ผู้ให้บริการอีเมลอาจมีปัญหา'
            : msg.includes('ORDER_NOT_FOUND')
              ? 'ไม่พบออเดอร์นี้'
              : 'ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่',
      );
    } finally {
      setResendingId(null);
    }
  };

  /**
   * คืนเงิน — RECORD ONLY. แอดมินกดคืนที่เกตเวย์ก่อน แล้วค่อยบันทึกที่นี่
   * พร้อมหมายเลขอ้างอิงจากเกตเวย์ ระบบจะไม่ยิงไปเรียกเกตเวย์เอง
   * เพื่อไม่ให้กดซ้ำแล้วคืนเงินซ้ำ
   */
  const submitRefund = async (order: OrderDetail, draft: RefundDraft) => {
    setRefundingId(order.id);
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await adminJson<{ data: { codesVoided: number } }>(
        `/api/v1/admin/orders/${order.id}/refund`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gatewayRefundReference: draft.gatewayRef.trim(),
            refundAmountThb:
              draft.amount.trim() === '' ? order.totalAmountThb : Number(draft.amount),
            reasonCategory: draft.category,
            reasonDetail: draft.detail.trim() || undefined,
            voidCodes: draft.voidCodes,
            refundToCredit: draft.toCredit,
          }),
        },
      );
      setActionMessage(
        `บันทึกการคืนเงินแล้ว — void โค้ด ${res.data.codesVoided} รายการ` +
          (draft.voidCodes ? '' : ' (ไม่ได้ void โค้ด)') +
          (draft.toCredit ? ' · เพิ่มเครดิตเข้ากระเป๋าลูกค้าแล้ว' : ''),
      );
      setSelectedOrder(null);
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setActionError(
        msg.includes('GATEWAY_REF_REQUIRED')
          ? 'ต้องกรอกหมายเลขอ้างอิงการคืนเงินจากเกตเวย์'
          : msg.includes('REFUND_AMOUNT_EXCEEDS_ORDER')
            ? `ยอดคืนเงินต้องไม่เกินยอดรวม (${formatThb(order.totalAmountThb)})`
            : msg.includes('INVALID_REFUND_AMOUNT')
              ? 'ยอดคืนเงินต้องเป็นตัวเลขมากกว่า 0'
              : msg.includes('ALREADY_REFUNDED')
                ? 'ออเดอร์นี้คืนเงินไปแล้ว'
                : msg.includes('NO_CUSTOMER_FOR_CREDIT')
                  ? 'ออเดอร์นี้ไม่มีบัญชีลูกค้า — คืนเป็นเครดิตไม่ได้'
                  : msg.includes('NOT_REFUNDABLE')
                    ? 'คืนเงินได้เฉพาะออเดอร์ที่ส่งมอบสำเร็จแล้วเท่านั้น'
                    : msg.includes('FORBIDDEN') || msg.includes('INSUFFICIENT_PERMISSIONS')
                      ? 'ไม่มีสิทธิ์คืนเงิน'
                      : 'บันทึกการคืนเงินไม่สำเร็จ กรุณาลองใหม่',
      );
    } finally {
      setRefundingId(null);
    }
  };

  /**
   * เปิดเผยโค้ดส่งมอบ — deliberate, explicit action. The server requires
   * `orders:delivery:reveal` and writes an audit event per revealed code;
   * nothing is fetched until the staff member confirms here.
   */
  const openDeliveryReveal = async (
    order: Pick<OrderRow, 'id' | 'orderNumber' | 'customerEmail'>,
  ) => {
    const ok = window.confirm(
      `เปิดเผยโค้ดส่งมอบสำหรับออเดอร์ ${order.orderNumber}\nลูกค้า: ${order.customerEmail}\n\nการเปิดเผยแต่ละครั้งจะถูกบันทึกใน audit log และต้องมีสิทธิ์ orders:delivery:reveal`,
    );
    if (!ok) return;
    setRevealBusy(true);
    setRevealError(null);
    try {
      const data = await adminJson<DeliveryReveal>(`/api/v1/admin/orders/${order.id}/delivery`);
      setRevealData(data);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setRevealError(
        msg.includes('FORBIDDEN') || msg.includes('INSUFFICIENT_PERMISSIONS')
          ? 'ไม่มีสิทธิ์เปิดเผยโค้ดส่งมอบ (ต้องการสิทธิ์ orders:delivery:reveal)'
          : msg.includes('ORDER_NOT_FOUND')
            ? 'ไม่พบออเดอร์นี้'
            : 'เปิดเผยโค้ดไม่สำเร็จ กรุณาลองใหม่',
      );
    } finally {
      setRevealBusy(false);
    }
  };

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'คำสั่งซื้อ' }]}>
      <div className="space-y-6">
        <ListHeader
          title="คำสั่งซื้อ"
          actions={
            <>
              <RowDensityToggle density={density} onToggle={toggleDensity} />
              <button
                onClick={() => void load()}
                className="inline-flex items-center gap-1.5 rounded-md border border-line-subtle px-3 py-1.5 text-sm text-fg-secondary hover:bg-surface"
              >
                <RefreshCw size={14} className={cn(loading && 'animate-spin')} aria-hidden="true" />
                รีเฟรช
              </button>
            </>
          }
        />

        {actionMessage && (
          <StatusBanner
            tone="success"
            title={actionMessage}
            onDismiss={() => setActionMessage(null)}
          />
        )}
        {actionError && (
          <StatusBanner
            tone="error"
            title={actionError}
            onDismiss={() => setActionError(null)}
          />
        )}
        {invalidStatus && (
          <div
            role="status"
            className="rounded-md border border-line-subtle bg-surface px-4 py-3 text-sm text-fg-warning"
          >
            ไม่รู้จักตัวกรองสถานะ “{invalidStatus}” — แสดงคำสั่งซื้อทั้งหมด
            <button
              type="button"
              onClick={() => setInvalidStatus(null)}
              className="ml-3 text-xs font-semibold underline"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Email / order-number search — GET /api/v1/admin/orders/search */}
        <ListToolbar label="ค้นหาคำสั่งซื้อ">
          <ListToolbarGroup grow>
            <div className="relative w-full sm:max-w-xs sm:flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
              />
              <input
                type="text"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applySearch()}
                placeholder="ค้นหาอีเมลลูกค้า..."
                className="w-full rounded-md border border-line-subtle bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-clay-400 focus:border-line-brand"
              />
            </div>
            <div className="relative w-full sm:max-w-xs sm:flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
              />
              <input
                type="text"
                value={orderNumberInput}
                onChange={(e) => setOrderNumberInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applySearch()}
                placeholder="ค้นหาหมายเลขคำสั่งซื้อ..."
                className="w-full rounded-md border border-line-subtle bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-clay-400 focus:border-line-brand"
              />
            </div>
          </ListToolbarGroup>
          <ListToolbarGroup>
            <button
              onClick={applySearch}
              disabled={loading}
              className="rounded-md bg-peach-500 px-4 py-2 text-sm font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
            >
              {loading ? 'กำลังค้นหา...' : 'ค้นหา'}
            </button>
            {(emailFilter || orderNumberFilter) && (
              <button
                onClick={() => {
                  setEmailInput('');
                  setOrderNumberInput('');
                  setEmailFilter('');
                  setOrderNumberFilter('');
                }}
                className="rounded-md border border-line-subtle px-3 py-2 text-sm text-fg-secondary hover:bg-surface"
              >
                ล้างตัวกรอง
              </button>
            )}
          </ListToolbarGroup>
        </ListToolbar>

        {/* Arrived from a conversation: keep the way back, so the operator does
            not lose the customer's context after reading the order. */}
        {ticketOrigin && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-sunken px-3 py-2 text-sm">
            <p className="text-fg-secondary">เปิดจากบทสนทนาลูกค้า — คำสั่งซื้อนี้เป็นของลูกค้าในบทสนทนานั้น</p>
            <Link
              href={`/management/tickets?ticket=${encodeURIComponent(ticketOrigin)}`}
              className="rounded-md border border-line-subtle bg-surface px-2.5 py-1 text-xs font-medium text-fg-brand hover:bg-surface-elevated"
            >
              ← กลับไปยังบทสนทนา
            </Link>
          </div>
        )}

        {/* Queue banner — the dashboard sent us here with a rule, so say which
            one and offer a way back to the full list. */}
        {queueFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-sunken px-3 py-2 text-sm">
            <p className="text-fg-secondary">
              กำลังแสดงคิว: <span className="font-semibold text-fg">{QUEUE_LABEL[queueFilter]}</span>{' '}
              ({orders.length} รายการ) · กฎเดียวกับที่แดชบอร์ดนับ
            </p>
            <button
              type="button"
              onClick={() => {
                setQueueFilter(null);
                const params = new URLSearchParams(window.location.search);
                params.delete('queue');
                const query = params.toString();
                window.history.replaceState(
                  null,
                  '',
                  `${window.location.pathname}${query ? `?${query}` : ''}`,
                );
              }}
              className="rounded-md border border-line-subtle bg-surface px-2.5 py-1 text-xs font-medium text-fg-secondary hover:bg-surface-elevated"
            >
              ล้างคิว
            </button>
          </div>
        )}

        {/* Status filter tabs — `aria-pressed` carries the current one, so the
            chip row is a filter, not a set of one-way buttons. */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => applyStatus('')}
            aria-pressed={statusFilter === ''}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors',
              statusFilter === ''
                ? 'bg-peach-500 text-white'
                : 'bg-surface text-fg-secondary hover:bg-surface-elevated',
            )}
          >
            ทั้งหมด
          </button>
          {Object.entries(STATUS_LABELS).map(([key, { label }]) =>
            (statusCounts[key] ?? 0) > 0 || statusFilter === key ? (
              <button
                key={key}
                onClick={() => applyStatus(key)}
                aria-pressed={statusFilter === key}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors',
                  statusFilter === key
                    ? 'bg-peach-500 text-white'
                    : 'bg-surface text-fg-secondary hover:bg-surface-elevated',
                )}
              >
                {label} ({statusCounts[key] ?? 0})
              </button>
            ) : null,
          )}
        </div>

        {/* Orders table — the shell owns column widths and the contained scroll. */}
        <DataTable
          label="รายการคำสั่งซื้อ"
          density={density}
          minWidth={1120}
          columns={[
            // 1115px total: fits the 1440 content track (lg:px-8 leaves ~1144)
            // without shrinking a column into a wrap, while 1280 and below
            // keep the contained local scroll. The status cell's two meta
            // lines must stay separate or its min-content blows this budget.
            { key: 'number', label: 'หมายเลข', width: 148 },
            { key: 'email', label: 'อีเมล', width: 228 },
            { key: 'status', label: 'สถานะ', align: 'center', width: 146 },
            { key: 'method', label: 'ชำระผ่าน', align: 'center', width: 116 },
            { key: 'slip', label: 'สลิป (ref/ยอด)', width: 130 },
            { key: 'total', label: 'ยอดรวม', align: 'right', width: 109 },
            { key: 'date', label: 'วันที่', align: 'center', width: 102 },
            { key: 'actions', label: 'จัดการ', align: 'right', width: 136 },
          ]}
        >
          <tbody>
            {loadError ? (
              <TableRowState
                colSpan={8}
                kind="error"
                title={loadError}
                detail="การเชื่อมต่อหรือสิทธิ์อาจมีปัญหา — ลองโหลดใหม่"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <TableRowState colSpan={8} kind="loading" title="กำลังโหลดคำสั่งซื้อ…" />
            ) : orders.length === 0 ? (
              <TableRowState
                colSpan={8}
                kind="empty"
                title={
                  queueFilter || statusFilter || emailFilter || orderNumberFilter
                    ? 'ไม่พบคำสั่งซื้อที่ตรงกับตัวกรอง'
                    : 'ยังไม่มีคำสั่งซื้อ'
                }
                detail={
                  queueFilter
                    ? 'คิวนี้ว่างเมื่อกฎไม่ตรงกับคำสั่งซื้อใดเลย — ไม่ได้หมายความว่าระบบโหลดไม่สำเร็จ'
                    : statusFilter || emailFilter || orderNumberFilter
                      ? 'ล้างตัวกรองหรือเปลี่ยนสถานะเพื่อดูรายการอื่น'
                      : undefined
                }
              />
            ) : (
              orders.map((order) => (
                <tr key={order.id} className="border-b border-line-subtle hover:bg-surface">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-fg-secondary">
                    {order.orderNumber}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-secondary">
                    {order.customerEmail}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'block whitespace-nowrap text-xs font-medium',
                        STATUS_LABELS[order.status]?.color,
                      )}
                    >
                      {STATUS_LABELS[order.status]?.label ?? order.status}
                    </span>
                    {/* Two dimensions from one stored status: the money side
                        and the delivery side. Neither is inferred from a
                        field the order does not have. */}
                    {/* Separate lines, not one 180px sentence: as a single
                        nowrap line this cell set the table's minimum width and
                        pushed the action column past the card at 1440. */}
                    <span className="mt-0.5 block whitespace-nowrap text-[10px] text-fg-muted">
                      ชำระ: {orderPaymentLabel(order.status)}
                    </span>
                    <span className="block whitespace-nowrap text-[10px] text-fg-muted">
                      ส่ง: {orderFulfillmentLabel(order.status)}
                    </span>
                    {order.slipImageUrl && order.status === 'pending_payment' && (
                      <span className="mt-1 block whitespace-nowrap text-[10px] font-semibold text-fg-brand">
                        📎 ส่งสลิปแล้ว
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-center text-xs text-fg-muted">
                    {order.paymentMethod ? paymentMethodLabel(order.paymentMethod) : '—'}
                  </td>
                  <td className="px-4 py-3 text-left text-xs">
                    {order.slip ? (
                      <span
                        className="inline-flex max-w-[200px] items-center gap-1 text-fg-success"
                        title={`ตรวจสลิปอัตโนมัติ (${order.slip.by === 'slip2go:auto' ? 'Slip2Go' : order.slip.by === 'slipok:auto' ? 'SlipOK' : 'อัตโนมัติ'})${order.slip.verifiedAt ? ` เมื่อ ${new Date(order.slip.verifiedAt).toLocaleString('th-TH')}` : ''}`}
                      >
                        <ShieldCheck size={13} className="shrink-0" />
                        <span className="truncate font-mono">{order.slip.ref}</span>
                        <span className="whitespace-nowrap text-fg-muted">
                          · {formatThb(order.slip.amountThb)}
                        </span>
                      </span>
                    ) : order.slipCheck?.error ? (
                      <span
                        className="inline-flex max-w-[200px] items-center gap-1 text-fg-warning"
                        title={`ตรวจอัตโนมัติไม่ผ่าน: ${order.slipCheck.error}${order.slipCheck.provider ? ` · ${order.slipCheck.provider === 'slip2go' ? 'Slip2Go' : order.slipCheck.provider === 'slipok' ? 'SlipOK' : order.slipCheck.provider}` : ''}${order.slipCheck.checkedAt ? ` · ${new Date(order.slipCheck.checkedAt).toLocaleString('th-TH')}` : ''}`}
                      >
                        <XCircle size={13} className="shrink-0" />
                        {/* Thai label in the row; the raw code stays in the tooltip
                              above — an admin should not read RECEIVER_UNCONFIGURED
                              as noise. */}
                        <span className="truncate">
                          {slipCheckLabel(order.slipCheck.error) ?? order.slipCheck.error}
                        </span>
                      </span>
                    ) : (
                      <span className="text-fg-placeholder">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-fg-secondary">
                    {formatThb(order.totalThb)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-center text-xs text-fg-muted">
                    {new Date(order.createdAt).toLocaleDateString('th-TH')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {(order.status === 'pending_payment' ||
                        order.status === 'pending_manual_fulfilment') && (
                        <button
                          onClick={() =>
                            order.status === 'pending_payment'
                              ? // The reference is required, so a fresh
                                // confirmation opens the detail panel instead
                                // of confirming on a button that has no field.
                                void openDetail(order.id)
                              : void verifyPayment(order.id, '')
                          }
                          disabled={verifyingId === order.id}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-jade-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-jade-500 disabled:opacity-60"
                        >
                          <CheckCircle size={12} />
                          {verifyingId === order.id
                            ? 'กำลังยืนยัน...'
                            : order.status === 'pending_manual_fulfilment'
                              ? 'ส่งโค้ดอีกครั้ง'
                              : 'ยืนยันการชำระเงิน'}
                        </button>
                      )}
                      <button
                        onClick={() => void openDetail(order.id)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-surface px-2 py-1.5 text-xs font-semibold text-fg-muted hover:bg-surface-elevated hover:text-fg"
                      >
                        <Eye size={12} aria-hidden="true" /> ดูรายละเอียด
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>

        {/* Delivery reveal modal — shown only after an explicit, audited reveal */}
        {revealData && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line-subtle bg-surface-base p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-fg">
                    โค้ดส่งมอบ — {revealData.orderNumber}
                  </h2>
                  <p className="text-xs text-fg-muted">
                    เปิดเผยด้วยสิทธิ์ orders:delivery:reveal · บันทึกใน audit log แล้ว
                  </p>
                </div>
                <button onClick={() => setRevealData(null)} className="text-fg-muted hover:text-fg">
                  <XCircle size={20} />
                </button>
              </div>

              <div className="space-y-3">
                {revealData.lines.map((line) => {
                  const codes = revealData.revealedCodes.filter((c) => c.itemId === line.itemId);
                  return (
                    <div
                      key={line.itemId}
                      className="rounded border border-line-subtle p-3 text-sm"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-fg">{line.productNameTh}</p>
                        <span className="text-xs text-fg-muted">
                          {line.codesCount} โค้ด · {line.deliveryStatus ?? '—'}
                        </span>
                      </div>
                      {orderLineOptionLabel(line.skuCode) && (
                        <p className="text-xs text-fg-muted">
                          แพ็กเกจ {orderLineOptionLabel(line.skuCode)}
                        </p>
                      )}
                      {codes.length > 0 ? (
                        <div className="mt-2 space-y-1">
                          {codes.map((c, idx) => (
                            <div
                              key={`${line.itemId}-${idx}`}
                              className="flex items-center justify-between rounded bg-surface px-2 py-1.5"
                            >
                              <code className="break-all font-mono text-xs text-fg">{c.code}</code>
                              <span className="ml-2 shrink-0 text-[10px] text-fg-muted">
                                {c.status ?? '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-fg-muted">
                          ไม่มีโค้ดที่เปิดเผยได้ในรายการนี้
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="mt-4 text-center text-xs text-fg-muted">
                โค้ดเหล่านี้เป็นความลับ — อย่าคัดลอกไปไว้ในแชตหรือหน้าจอที่ไม่จำเป็น
              </p>
            </div>
          </div>
        )}

        {/* Order detail workspace — T05. Same actions, same permissions as the
            inline modal it replaces; the drawer now traps focus and Escape
            closes it. */}
        {selectedOrder && (
          <OrderDetailWorkspace
            order={selectedOrder}
            statusClassName={STATUS_LABELS[selectedOrder.status]?.color}
            statusLabel={STATUS_LABELS[selectedOrder.status]?.label ?? selectedOrder.status}
            onClose={() => {
              autoOpenedRef.current = null;
              setSelectedOrder(null);
            }}
            onVerify={(id, bankRef) => void verifyPayment(id, bankRef)}
            verifying={verifyingId === selectedOrder.id}
            onResend={(id) => void resendEmail(id)}
            resending={resendingId === selectedOrder.id}
            onRefund={(order, draft) => void submitRefund(order, draft)}
            refunding={refundingId === selectedOrder.id}
            onReveal={(order) => void openDeliveryReveal(order)}
            revealBusy={revealBusy}
            revealError={revealError}
            canRestock={canRestock}
            canDeliver={canDeliver}
          />
        )}
      </div>
    </AdminShell>
  );
}

