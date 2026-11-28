'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Eye, ShieldOff, ShieldCheck, XCircle, Tag, Wallet } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { adminFetch } from '@/lib/adminSession';
import { TIER_LABELS, type PriceTier } from '@/lib/pricing';
import { cn } from '@/utils/cn';
import { formatThb } from '@/lib/pricing';
import { orderLineOptionLabel } from '@/lib/orderLineLabel';
import { withStatusColors } from '@/lib/orderStatus';
import { safeJson } from '@/lib/json';
import { CopyButton } from '@/components/order/CopyButton';

/**
 * Admin Customers — real DB-backed list + detail + price-tier management
 * (ราคาปลีก/สมาชิก/ตัวแทนจำหน่าย). Tiers change what the customer pays on
 * the storefront; changes are audited server-side.
 */

type CustomerListItem = {
  id: string;
  email: string;
  fullName: string;
  status: string;
  tier: PriceTier;
  emailVerified: boolean;
  totalOrders: number;
  totalSpendThb: number;
  walletBalanceThb: number;
  createdAt: string;
  lastLoginAt: string | null;
};

type CustomerDetail = Omit<CustomerListItem, 'createdAt' | 'lastLoginAt'> & {
  phoneNumber: string | null;
  walletBalanceThb: number;
  marketingOptIn: boolean;
  failedLoginAttempts: number;
  recentOrders: {
    orderNumber: string;
    status: string;
    totalAmountThb: number;
    createdAt: string;
  }[];
};

const TIER_BADGE: Record<PriceTier, string> = {
  retail: 'bg-clay-500/15 text-clay-700',
  member: 'bg-peach-500/15 text-peach-700',
  dealer: 'bg-jade-500/15 text-jade-700',
};

/**
 * Order history from GET /api/v1/admin/customers/:id/history.
 * The server masks PII unless the caller has customers:read:full and never
 * returns raw delivery codes from this endpoint.
 */
type HistoryOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string | null;
  subtotalThb: number;
  vatAmountThb: number;
  discountThb: number;
  totalAmountThb: number;
  manualFulfilmentReason: string | null;
  requiresTaxInvoice: boolean;
  createdAt: string;
  completedAt: string | null;
  slip: {
    ref: string;
    verifiedAt: string | null;
    receiverAccount: string | null;
  } | null;
  items: {
    id: string;
    productNameTh: string;
    skuCode: string;
    quantity: number;
    lineTotalThb: number;
    deliveryStatus: string | null;
  }[];
};

type CustomerHistory = {
  id: string;
  email: string;
  phone: string | null;
  createdAt: string;
  orderCount: number;
  orders: HistoryOrder[];
};

// Labels from the shared map (src/lib/orderStatus.ts); colors stay local.
const HISTORY_STATUS = withStatusColors({
  pending_payment: 'text-amber-600',
  payment_confirmed: 'text-sapphire-700',
  pending_manual_fulfilment: 'text-fg-brand',
  completed: 'text-fg-success',
  refunded: 'text-fg-error',
  failed: 'text-fg-error',
  expired: 'text-fg-muted',
  abandoned: 'text-fg-muted',
});

const TIER_OPTIONS: PriceTier[] = ['retail', 'member', 'dealer'];

export default function AdminCustomersPage(): React.JSX.Element {
  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerDetail | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** False until the mount read settles — “not loaded” is not “empty”. */
  const [loaded, setLoaded] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const customerSelectionRequest = useRef(0);
  const [history, setHistory] = useState<CustomerHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const handleSearch = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setActionMessage(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.set('q', searchQuery);
      if (statusFilter) params.set('status', statusFilter);
      const res = await adminFetch(`/api/v1/admin/customers?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const result = (await res.json()) as { data: CustomerListItem[] };
      setCustomers(result.data);
      setLoaded(true);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'โหลดลูกค้าไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter]);

  // Load the full list once on mount. A failed read is an error, never an
  // empty customer base.
  useEffect(() => {
    setLoading(true);
    adminFetch('/api/v1/admin/customers', { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ data?: CustomerListItem[] }>;
      })
      .then((d) => {
        setCustomers(d.data ?? []);
        setLoadError(null);
        setLoaded(true);
      })
      .catch(() => setLoadError('โหลดรายชื่อลูกค้าไม่สำเร็จ'))
      .finally(() => setLoading(false));
  }, []);

  const handleViewCustomer = async (customerId: string) => {
    const requestId = ++customerSelectionRequest.current;
    setSelectedCustomer(null);
    setHistory(null);
    setHistoryError(null);
    setHistoryLoading(false);
    const res = await adminFetch(`/api/v1/admin/customers/${customerId}`, { cache: 'no-store' });
    if (requestId !== customerSelectionRequest.current || !res.ok) return;
    const customer = (await res.json()) as CustomerDetail;
    if (requestId !== customerSelectionRequest.current) return;
    setSelectedCustomer(customer);
    // Order history lives on its own endpoint; load it alongside the detail.
    void loadHistory(customerId, requestId);
  };

  const loadHistory = async (customerId: string, requestId: number) => {
    setHistoryLoading(true);
    setHistoryError(null);
    setHistory(null);
    try {
      const res = await adminFetch(`/api/v1/admin/customers/${customerId}/history`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const result = (await res.json()) as CustomerHistory;
      if (requestId === customerSelectionRequest.current) setHistory(result);
    } catch (e) {
      if (requestId === customerSelectionRequest.current) {
        setHistoryError(
          e instanceof Error &&
            (e.message === 'FORBIDDEN' || e.message === 'INSUFFICIENT_PERMISSIONS')
            ? 'ไม่มีสิทธิ์ดูประวัติคำสั่งซื้อ'
            : 'โหลดประวัติคำสั่งซื้อไม่สำเร็จ',
        );
      }
    } finally {
      if (requestId === customerSelectionRequest.current) setHistoryLoading(false);
    }
  };

  const closeCustomerDetail = () => {
    customerSelectionRequest.current += 1;
    setSelectedCustomer(null);
    setHistory(null);
    setHistoryLoading(false);
    setHistoryError(null);
  };

  const handleBlockToggle = async (customerId: string, currentStatus: string) => {
    // Block toggling goes through the same PATCH endpoint family; the block
    // action lives on its own route and needs customers:block permission.
    const block = currentStatus !== 'blocked';
    const res = await adminFetch(`/api/v1/admin/customers/${customerId}/block`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blocked: block }),
    });
    if (res.ok) {
      setActionMessage(block ? 'บล็อคลูกค้าสำเร็จ' : 'ปลดบล็อคสำเร็จ');
      closeCustomerDetail();
      void handleSearch();
    }
  };

  /** Wallet credit — signed amount; positive = add, negative = deduct. */
  const [creditAmount, setCreditAmount] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [creditBusy, setCreditBusy] = useState(false);
  // Receipt shown right after an adjustment (client ask 2026-11-05: the result
  // should pop up ready to copy — paste it into LINE — and the customer gets
  // the same record by email).
  const [creditReceipt, setCreditReceipt] = useState<{ text: string; emailed: boolean } | null>(
    null,
  );

  const handleCredit = async (customerId: string) => {
    const amount = Number(creditAmount);
    if (!Number.isFinite(amount) || amount === 0) {
      setActionMessage('ระบุจำนวนเงิน (ใส่เครื่องหมาย - หน้าตัวเลขเพื่อหักเครดิต)');
      return;
    }
    if (amount < 0 && !window.confirm(`ยืนยันหักเครดิต ${formatThb(Math.abs(amount))}?`)) return;
    setCreditBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/customers/${customerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'credit',
          amountThb: amount,
          note: creditNote || undefined,
        }),
      });
      const data = await safeJson<{ error?: string; balanceThb?: number; emailed?: boolean }>(res);
      if (!res.ok) {
        setActionMessage(
          data.error === 'INSUFFICIENT_BALANCE'
            ? 'ยอดเครดิตไม่พอสำหรับหัก'
            : (data.error ?? 'ทำรายการไม่สำเร็จ'),
        );
        return;
      }
      const balance = data.balanceThb ?? 0;
      setActionMessage(`ปรับเครดิต ${formatThb(amount)} สำเร็จ — คงเหลือ ${formatThb(balance)}`);
      const signed = `${amount > 0 ? '+' : '-'}${formatThb(Math.abs(amount))}`;
      setCreditReceipt({
        emailed: data.emailed === true,
        text: [
          'Nong-Kati — แจ้งปรับเครดิต',
          `ลูกค้า: ${selectedCustomer?.email ?? ''}`,
          `รายการ: ${amount > 0 ? 'เพิ่มเครดิต' : 'หักเครดิต'} ${signed}`,
          `เครดิตคงเหลือ: ${formatThb(balance)}`,
          ...(creditNote.trim() ? [`หมายเหตุ: ${creditNote.trim()}`] : []),
          `วันที่: ${new Date().toLocaleString('th-TH')}`,
        ].join('\n'),
      });
      setCreditAmount('');
      setCreditNote('');
      void handleSearch();
      void handleViewCustomer(customerId);
    } finally {
      setCreditBusy(false);
    }
  };

  const handleTierChange = async (customerId: string, tier: PriceTier) => {
    const res = await adminFetch(`/api/v1/admin/customers/${customerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier }),
    });
    if (!res.ok) {
      const data = await safeJson<{ error?: string }>(res);
      setActionMessage(data.error ?? 'เปลี่ยนระดับราคาไม่สำเร็จ');
      return;
    }
    setActionMessage(`เปลี่ยนระดับราคาเป็น ${TIER_LABELS[tier]} สำเร็จ`);
    // Refresh both the row and the open detail view.
    void handleSearch();
    void handleViewCustomer(customerId);
  };

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'ลูกค้า' }]}>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-fg">ลูกค้า</h1>

        {actionMessage && (
          <div className="rounded-md border border-jade-500/40 bg-jade-500/10 px-4 py-3 text-sm text-jade-700">
            {actionMessage}
          </div>
        )}
        {loadError && (
          <div
            role="alert"
            className="rounded-md border border-error bg-error px-4 py-3 text-sm text-fg-error"
          >
            {loadError}
            <button
              type="button"
              onClick={() => void handleSearch()}
              className="ml-3 font-semibold underline"
            >
              ลองอีกครั้ง
            </button>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative w-full sm:flex-1 md:max-w-md">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="ค้นหาอีเมล หรือชื่อ..."
              className="w-full rounded-md border border-line-subtle bg-surface py-2 pl-9 pr-3 text-sm text-fg placeholder:text-clay-400 focus:border-line-brand"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-md border border-line-subtle bg-surface px-3 py-2 text-sm text-fg-secondary focus:border-line-brand sm:w-auto"
            aria-label="กรองตามสถานะลูกค้า"
          >
            <option value="">ทุกสถานะ</option>
            <option value="active">ใช้งาน</option>
            <option value="blocked">บล็อค</option>
          </select>
          <button
            onClick={handleSearch}
            disabled={loading}
            className="rounded-md bg-peach-500 px-4 py-2 text-sm font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
          >
            {loading ? 'กำลังค้นหา...' : 'ค้นหา'}
          </button>
        </div>

        {/* Customer Detail Modal */}
        {selectedCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-line-subtle bg-surface-base p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-fg">
                  {selectedCustomer.fullName || selectedCustomer.email}
                </h2>
                <button onClick={closeCustomerDetail} className="text-fg-placeholder hover:text-fg">
                  <XCircle size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-fg-placeholder">อีเมล</p>
                    <p className="text-fg">{selectedCustomer.email}</p>
                  </div>
                  <div>
                    <p className="text-fg-placeholder">โทรศัพท์</p>
                    <p className="text-fg">{selectedCustomer.phoneNumber ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-fg-placeholder">สถานะ</p>
                    <p
                      className={cn(
                        'font-medium',
                        selectedCustomer.status === 'blocked' ? 'text-fg-error' : 'text-fg-success',
                      )}
                    >
                      {selectedCustomer.status === 'blocked' ? 'บล็อค' : 'ใช้งาน'}
                    </p>
                  </div>
                  <div>
                    <p className="text-fg-placeholder">อีเมลยืนยัน</p>
                    <p className="text-fg">
                      {selectedCustomer.emailVerified ? '✓ ยืนยันแล้ว' : '✗ ยังไม่ยืนยัน'}
                    </p>
                  </div>
                  <div>
                    <p className="text-fg-placeholder">คำสั่งซื้อทั้งหมด</p>
                    <p className="text-fg">{selectedCustomer.totalOrders}</p>
                  </div>
                  <div>
                    <p className="text-fg-placeholder">ยอดซื้อรวม (สะสม)</p>
                    <p className="text-fg">{formatThb(selectedCustomer.totalSpendThb)}</p>
                  </div>
                </div>

                {/* Wallet credit — admin adds/deducts store credit; logged to
                    TopUpLog('admin_credit') so the customer's ประวัติการเติมเงิน
                    always reflects the adjustment */}
                <div className="rounded-md border border-line-subtle bg-surface p-3">
                  <p className="mb-1 flex items-center gap-1.5 text-sm font-medium text-fg-muted">
                    <Wallet size={14} /> เครดิต/เงินในกระเป๋า
                  </p>
                  <p className="mb-2 text-lg font-bold text-fg">
                    {formatThb(selectedCustomer.walletBalanceThb)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={creditAmount}
                      onChange={(e) => setCreditAmount(e.target.value)}
                      placeholder="+100 หรือ -50"
                      className="w-28 rounded-md border border-line-subtle bg-surface px-2 py-1.5 text-sm text-fg placeholder:text-clay-400 focus:border-line-brand"
                    />
                    <input
                      type="text"
                      value={creditNote}
                      onChange={(e) => setCreditNote(e.target.value)}
                      placeholder="หมายเหตุ (ไม่บังคับ)"
                      className="min-w-36 flex-1 rounded-md border border-line-subtle bg-surface px-2 py-1.5 text-sm text-fg placeholder:text-clay-400 focus:border-line-brand"
                    />
                    <button
                      onClick={() => handleCredit(selectedCustomer.id)}
                      disabled={creditBusy || creditAmount.trim() === ''}
                      className="rounded-md bg-peach-500 px-3 py-1.5 text-sm font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
                    >
                      {creditBusy ? 'กำลังบันทึก...' : 'ปรับเครดิต'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-fg-placeholder">
                    บวก = เพิ่มเครดิต, ติดลบ = หักเครดิต — บันทึกในประวัติเติมเงินของลูกค้าอัตโนมัติ
                  </p>
                </div>

                {/* Price tier — changes what this customer pays storewide */}
                <div className="rounded-md border border-line-subtle bg-surface p-3">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-fg-muted">
                    <Tag size={14} /> ระดับราคา (สิทธิ์ราคาสมาชิก/ตัวแทน)
                  </p>
                  <div className="flex gap-2">
                    {TIER_OPTIONS.map((t) => (
                      <button
                        key={t}
                        onClick={() => handleTierChange(selectedCustomer.id, t)}
                        className={cn(
                          'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                          selectedCustomer.tier === t
                            ? 'bg-peach-500 text-fg'
                            : 'border border-line-subtle bg-surface-base text-fg-muted hover:bg-clay-300',
                        )}
                      >
                        {TIER_LABELS[t]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Full order history — GET /customers/:id/history (masked server-side).
                    Replaces the short recentOrders preview when loaded. */}
                {history && history.orders.length > 0 ? (
                  <div>
                    <p className="mb-2 text-sm font-medium text-fg-muted">
                      ประวัติคำสั่งซื้อ ({history.orderCount} รายการ)
                    </p>
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {history.orders.map((order) => {
                        const st = HISTORY_STATUS[order.status];
                        return (
                          <div
                            key={order.id}
                            className="rounded border border-line-subtle p-2.5 text-sm"
                          >
                            <div className="flex items-center justify-between">
                              <p className="font-mono text-xs text-fg-secondary">
                                {order.orderNumber}
                              </p>
                              <span
                                className={cn('text-xs font-medium', st?.color ?? 'text-fg-muted')}
                              >
                                {st?.label ?? order.status}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between text-xs text-fg-placeholder">
                              <span>
                                {new Date(order.createdAt).toLocaleDateString('th-TH')}
                                {order.completedAt
                                  ? ` · สำเร็จ ${new Date(order.completedAt).toLocaleDateString('th-TH')}`
                                  : ''}
                              </span>
                              <span className="font-medium text-fg-secondary">
                                {formatThb(order.totalAmountThb)}
                              </span>
                            </div>
                            {order.slip && (
                              <p className="mt-0.5 text-[11px] text-fg-success">
                                สลิป ref {order.slip.ref}
                                {order.slip.verifiedAt
                                  ? ` · ตรวจแล้ว ${new Date(order.slip.verifiedAt).toLocaleString('th-TH')}`
                                  : ''}
                              </p>
                            )}
                            {order.items.length > 0 && (
                              <p className="mt-0.5 text-[11px] text-fg-placeholder">
                                {order.items
                                  .map(
                                    (i) =>
                                      `${i.productNameTh}${orderLineOptionLabel(i.skuCode) ? ` · แพ็กเกจ ${orderLineOptionLabel(i.skuCode)}` : ''} · จำนวน ${i.quantity} (${i.deliveryStatus ?? '—'})`,
                                  )
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : historyLoading ? (
                  <p className="text-sm text-fg-placeholder">กำลังโหลดประวัติคำสั่งซื้อ...</p>
                ) : historyError ? (
                  <p className="text-sm text-fg-error">{historyError}</p>
                ) : history ? (
                  <p className="text-sm text-fg-placeholder">ลูกค้ายังไม่มีคำสั่งซื้อ</p>
                ) : (
                  /* Fallback preview from the detail payload while history loads. */
                  selectedCustomer.recentOrders.length > 0 && (
                    <div>
                      <p className="mb-2 text-sm font-medium text-fg-muted">คำสั่งซื้อล่าสุด</p>
                      {selectedCustomer.recentOrders.map((order, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded border border-line-subtle p-2 text-sm"
                        >
                          <div>
                            <p className="text-fg-secondary">{order.orderNumber}</p>
                            <p className="text-xs text-fg-placeholder">
                              {new Date(order.createdAt).toLocaleDateString('th-TH')}
                            </p>
                          </div>
                          <p className="text-fg-secondary">{formatThb(order.totalAmountThb)}</p>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* Actions */}
                <div className="flex gap-3 border-t border-line-subtle pt-4">
                  <button
                    onClick={() => handleBlockToggle(selectedCustomer.id, selectedCustomer.status)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm',
                      selectedCustomer.status === 'blocked'
                        ? 'border-jade-500/40 text-fg-success hover:bg-jade-900/20'
                        : 'border-coral-300 text-fg-error hover:bg-error',
                    )}
                  >
                    {selectedCustomer.status === 'blocked' ? (
                      <>
                        <ShieldCheck size={14} /> ปลดบล็อค
                      </>
                    ) : (
                      <>
                        <ShieldOff size={14} /> บล็อค
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Customers Table */}
        <DataTable
          label="รายชื่อลูกค้า"
          minWidth={1000}
          columns={[
            { key: 'email', label: 'อีเมล', width: 240 },
            { key: 'name', label: 'ชื่อ', width: 180 },
            { key: 'status', label: 'สถานะ', align: 'center', width: 110 },
            { key: 'tier', label: 'ระดับราคา', align: 'center', width: 120 },
            { key: 'orders', label: 'คำสั่งซื้อ', align: 'center', width: 110 },
            { key: 'wallet', label: 'เครดิตคงเหลือ', align: 'right', width: 140 },
            { key: 'actions', label: 'จัดการ', align: 'right', width: 130 },
          ]}
        >
          <tbody>
            {!loaded && loading ? (
              <TableRowState colSpan={7} kind="loading" title="กำลังโหลดลูกค้า…" />
            ) : !loaded ? (
              <TableRowState
                colSpan={7}
                kind="error"
                title={loadError ?? 'ยังไม่ได้โหลดรายชื่อลูกค้า'}
                detail="กดค้นหาเพื่อลองอีกครั้ง"
                onRetry={() => void handleSearch()}
              />
            ) : customers.length === 0 ? (
              <TableRowState
                colSpan={7}
                kind="empty"
                title="ไม่พบลูกค้า"
                detail={
                  searchQuery || statusFilter
                    ? 'ลองล้างตัวกรองหรือเปลี่ยนคำค้น'
                    : 'ยังไม่มีลูกค้าในระบบ'
                }
              />
            ) : (
              customers.map((customer) => (
                <tr key={customer.id} className="border-b border-line-subtle hover:bg-surface">
                  <td className="px-4 py-3 text-fg-secondary">{customer.email}</td>
                  <td className="px-4 py-3 text-fg-secondary">{customer.fullName || '—'}</td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                        customer.status === 'blocked'
                          ? 'bg-coral-500/15 text-fg-error'
                          : 'bg-jade-500/15 text-fg-success',
                      )}
                    >
                      {customer.status === 'blocked' ? 'บล็อค' : 'ใช้งาน'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                        TIER_BADGE[customer.tier],
                      )}
                    >
                      {TIER_LABELS[customer.tier]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center text-fg-muted">{customer.totalOrders}</td>
                  <td
                    className={cn(
                      'whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums',
                      customer.walletBalanceThb > 0 ? 'text-fg-success' : 'text-fg-muted',
                    )}
                  >
                    {formatThb(customer.walletBalanceThb)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleViewCustomer(customer.id)}
                      className="inline-flex items-center gap-1 rounded bg-surface px-2 py-1 text-xs text-fg-muted hover:bg-clay-300 hover:text-fg"
                    >
                      <Eye size={12} /> ดู
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>
      </div>

      {/* Credit receipt — copyable summary, plus the truth about the email. */}
      {creditReceipt && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="สรุปการปรับเครดิต"
            className="w-full max-w-md rounded-lg border border-line-subtle bg-surface-base p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-fg">สรุปการปรับเครดิต</h2>
              <button
                type="button"
                onClick={() => setCreditReceipt(null)}
                aria-label="ปิด"
                className="text-fg-placeholder hover:text-fg"
              >
                <XCircle size={20} />
              </button>
            </div>
            <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-surface p-3 font-mono text-xs leading-relaxed text-fg-secondary">
              {creditReceipt.text}
            </pre>
            <p className="mt-2 text-xs text-fg-muted">
              {creditReceipt.emailed
                ? 'ส่งอีเมลแจ้งลูกค้าแล้ว — ลูกค้ามีประวัติไว้ในกล่องจดหมาย'
                : 'ยังส่งอีเมลไม่ได้ (ตรวจการตั้งค่าอีเมล) — คัดลอกสรุปนี้ส่งให้ลูกค้าแทน'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <CopyButton text={creditReceipt.text} />
              <button
                type="button"
                onClick={() => setCreditReceipt(null)}
                className="rounded-md border border-line px-3 py-1.5 text-sm text-fg-secondary hover:bg-surface"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
