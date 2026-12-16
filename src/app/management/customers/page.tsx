'use client';

/**
 * Admin 3.0 — ลูกค้า (Phase 05).
 *
 * One master–detail workspace over the existing endpoints:
 *   GET  /api/v1/admin/customers                 list (search + status)
 *   GET  /api/v1/admin/customers/:id             account detail
 *   GET  /api/v1/admin/customers/:id/history     orders (server-masked PII)
 *   GET  /api/v1/admin/customers/:id/ledger      wallet, top-ups, refunds, conversations
 *   PATCH /api/v1/admin/customers/:id            credit (customers:credit) / tier
 *   PATCH /api/v1/admin/customers/:id/block       block (customers:block)
 *
 * The page adds explanation and confirmation, never a new financial operation.
 * A credit adjustment shows the customer, the amount, the current and expected
 * balance, the reason, and the real consequences before it runs. Server-side
 * permissions stay the only boundary.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Ban,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Wallet,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { Drawer } from '@/components/feedback/Drawer';
import {
  Admin3Button,
  Admin3ConfirmDialog,
  Admin3EmptyState,
  Admin3ErrorState,
  Admin3LoadingState,
  Admin3PageHeader,
  Admin3PermissionNote,
} from '@/components/admin3/shared';
import { adminFetch, adminJson } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';
import { formatThb, TIER_LABELS, type PriceTier } from '@/lib/pricing';
import { orderLineOptionLabel } from '@/lib/orderLineLabel';
import { orderStatusLabel } from '@/lib/orderStatus';
import { useAdminIdentity } from '@/components/layout/useAdminIdentity';
import { roleHasPermission } from '@/lib/rbac';
import { cn } from '@/utils/cn';
import { type AdminRole, type Permission } from '@/types/auth';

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
  marketingOptIn: boolean;
  failedLoginAttempts: number;
  recentOrders: {
    orderNumber: string;
    status: string;
    totalAmountThb: number;
    createdAt: string;
  }[];
};

type HistoryOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string | null;
  totalAmountThb: number;
  createdAt: string;
  completedAt: string | null;
  slip: { ref: string; verifiedAt: string | null } | null;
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
  orderCount: number;
  orders: HistoryOrder[];
};

type Ledger = {
  walletBalanceThb: number;
  topups: {
    id: string;
    amountThb: number;
    method: string;
    methodLabel: string;
    status: string;
    reference: string | null;
    verified: boolean;
    createdAt: string;
  }[];
  refunds: {
    id: string;
    amountThb: number;
    reasonCategory: string;
    reasonDetail: string | null;
    reference: string;
    toCredit: boolean;
    codesVoidedCount: number;
    createdAt: string;
    orderId: string;
    orderNumber: string;
  }[];
  tickets: {
    id: string;
    ticketNumber: string;
    subject: string;
    status: string;
    unreadCount: number;
    createdAt: string;
  }[];
};

const TIER_OPTIONS: PriceTier[] = ['retail', 'member', 'dealer'];
const PAGE_SIZE = 50;

function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const TICKET_STATUS: Record<string, string> = {
  open: 'รอดำเนินการ',
  answered: 'ตอบกลับแล้ว',
  closed: 'ปิดแล้ว',
};

export default function AdminCustomersPage(): React.JSX.Element {
  const { identity } = useAdminIdentity();
  const role: AdminRole | null = identity?.role ?? null;
  const can = (permission: Permission): boolean => (role ? roleHasPermission(role, permission) : false);

  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [history, setHistory] = useState<CustomerHistory | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [creditAmount, setCreditAmount] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [creditError, setCreditError] = useState<string | null>(null);
  const [confirmCredit, setConfirmCredit] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  /**
   * One idempotency key per confirmed submission. A submit whose outcome is
   * unknown (timeout, lost response, network error) keeps its key, so pressing
   * confirm again replays the committed request instead of adding credit
   * twice. The key changes only after success, a customer switch, or an edit to
   * the amount/reason — those are different submissions.
   */
  const creditSubmissionRef = useRef<{
    customerId: string;
    amount: number;
    note: string;
    key: string;
  } | null>(null);

  const load = useCallback(
    async (params?: { q?: string; status?: string }) => {
      setLoading(true);
      setError(null);
      try {
        const search = new URLSearchParams();
        if (params?.q) search.set('q', params.q);
        if (params?.status) search.set('status', params.status);
        const res = await adminFetch(`/api/v1/admin/customers?${search.toString()}`, {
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
        setError(e instanceof Error ? e.message : 'โหลดรายชื่อลูกค้าไม่สำเร็จ');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openCustomer = useCallback(async (id: string) => {
    creditSubmissionRef.current = null;
    setSelectedId(id);
    setDetail(null);
    setHistory(null);
    setLedger(null);
    setDetailError(null);
    setDetailLoading(true);
    setCreditAmount('');
    setCreditNote('');
    setCreditError(null);
    setNotice(null);
    try {
      const [detailResult, historyResult, ledgerResult] = await Promise.all([
        adminJson<CustomerDetail>(`/api/v1/admin/customers/${id}`),
        adminJson<CustomerHistory>(`/api/v1/admin/customers/${id}/history`).catch(() => null),
        adminJson<Ledger>(`/api/v1/admin/customers/${id}/ledger`).catch(() => null),
      ]);
      setDetail(detailResult);
      setHistory(historyResult);
      setLedger(ledgerResult);
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : 'โหลดข้อมูลลูกค้าไม่สำเร็จ');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // A conversation links here with `?customer=<id>`: open that account, so the
  // operator keeps the customer context when moving between workspaces.
  useEffect(() => {
    const customerId = new URLSearchParams(window.location.search).get('customer');
    if (customerId) void openCustomer(customerId);
  }, [openCustomer]);

  const closeDetail = (): void => {
    creditSubmissionRef.current = null;
    setSelectedId(null);
    setDetail(null);
    setHistory(null);
    setLedger(null);
    setDetailError(null);
    setCreditError(null);
    setConfirmCredit(false);
    setConfirmBlock(false);
  };

  const amountValue = Number(creditAmount);
  const amountFinite = creditAmount.trim() !== '' && Number.isFinite(amountValue);
  const amountPrecisionOk =
    amountFinite && Math.abs(amountValue * 100 - Math.round(amountValue * 100)) <= 1e-6;
  const amountValid =
    amountFinite && amountValue !== 0 && amountPrecisionOk && Math.abs(amountValue) <= 1_000_000;
  const amountError =
    creditAmount.trim() === ''
      ? null
      : !amountFinite
        ? 'กรุณาใส่จำนวนเป็นตัวเลข'
        : Math.abs(amountValue) > 1_000_000
          ? 'จำนวนต้องไม่เกิน ฿1,000,000'
          : !amountPrecisionOk
            ? 'ใส่ทศนิยมได้ไม่เกิน 2 ตำแหน่ง'
            : amountValue === 0
              ? 'จำนวนต้องไม่เป็นศูนย์'
              : null;
  const noteValid = creditNote.trim().length > 0;
  const balanceNow = ledger?.walletBalanceThb ?? detail?.walletBalanceThb ?? 0;
  const balanceAfter = Math.round((balanceNow + (amountValid ? amountValue : 0)) * 100) / 100;

  const submitCredit = async (): Promise<void> => {
    if (!detail || !amountValid) return;
    const note = creditNote.trim();
    if (!note) {
      setCreditError('กรุณาระบุเหตุผลสำหรับการปรับเครดิต');
      return;
    }
    const prior = creditSubmissionRef.current;
    const key =
      prior &&
      prior.customerId === detail.id &&
      prior.amount === amountValue &&
      prior.note === note
        ? prior.key
        : crypto.randomUUID();
    creditSubmissionRef.current = {
      customerId: detail.id,
      amount: amountValue,
      note,
      key,
    };

    setBusy(true);
    setNotice(null);
    // A request that never answers is as uncertain as one that dies. Abort it
    // so the operator gets a retryable state instead of a stuck dialog; the
    // key stays, so the retry replays a submission that already committed.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await adminFetch(`/api/v1/admin/customers/${detail.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'credit',
          amountThb: amountValue,
          note: note || undefined,
          idempotencyKey: key,
        }),
      });
      const data = await safeJson<{
        error?: string;
        balanceThb?: number;
        emailed?: boolean;
        replayed?: boolean;
      }>(res);
      if (!res.ok) {
        setCreditError(
          data.error === 'INSUFFICIENT_BALANCE'
            ? 'ยอดเครดิตไม่พอสำหรับหัก — ไม่มีรายการใดถูกบันทึก'
            : data.error === 'NOTE_REQUIRED'
              ? 'กรุณาระบุเหตุผลสำหรับการปรับเครดิต'
              : data.error === 'INVALID_PRECISION'
                ? 'จำนวนเงินมีทศนิยมเกิน 2 ตำแหน่ง — ไม่มีรายการใดถูกบันทึก'
                : data.error === 'IDEMPOTENCY_KEY_REUSED'
                  ? 'คีย์รายการนี้ถูกใช้กับรายละเอียดอื่นแล้ว — ตรวจจำนวน เหตุผล และลูกค้า แล้วทำรายการใหม่'
                  : `ทำรายการไม่สำเร็จ: ${data.error ?? `HTTP ${res.status}`}`,
        );
        return;
      }
      const successNotice = data.replayed
        ? `รายการนี้บันทึกไว้แล้ว — ไม่ได้เพิ่มเครดิตซ้ำ · คงเหลือ ${formatThb(data.balanceThb ?? 0)}`
        : `ปรับเครดิต ${formatThb(amountValue)} สำเร็จ — คงเหลือ ${formatThb(data.balanceThb ?? 0)}${
            data.emailed ? ' · ส่งอีเมลแจ้งลูกค้าแล้ว' : ' · ยังส่งอีเมลไม่ได้'
          }`;
      creditSubmissionRef.current = null;
      setCreditError(null);
      setConfirmCredit(false);
      setCreditAmount('');
      setCreditNote('');
      void load({ q: query, status });
      // openCustomer clears the notice for a customer switch; set the outcome
      // after the refresh so the operator actually sees it.
      await openCustomer(detail.id);
      setNotice(successNotice);
    } catch {
      // The request may have committed even though no response arrived. Keep
      // the key and tell the operator to retry the SAME submission; the server
      // will replay it instead of crediting twice.
      setCreditError(
        'ส่งคำขอไม่สำเร็จ — ผลลัพธ์ยังไม่แน่ชัด กด “ยืนยัน” อีกครั้งเพื่อส่งรายการเดิมซ้ำ ระบบจะไม่เพิ่มเครดิตซ้ำ',
      );
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  };

  const toggleBlock = async (): Promise<void> => {
    if (!detail) return;
    const block = detail.status !== 'blocked';
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/customers/${detail.id}/block`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocked: block }),
      });
      if (!res.ok) {
        setNotice('เปลี่ยนสถานะบัญชีไม่สำเร็จ');
        return;
      }
      setNotice(block ? 'บล็อคบัญชีลูกค้าแล้ว' : 'ปลดบล็อคบัญชีแล้ว');
      setConfirmBlock(false);
      void load({ q: query, status });
      await openCustomer(detail.id);
    } finally {
      setBusy(false);
    }
  };

  const changeTier = async (tier: PriceTier): Promise<void> => {
    if (!detail) return;
    const res = await adminFetch(`/api/v1/admin/customers/${detail.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier }),
    });
    if (!res.ok) {
      setNotice('เปลี่ยนระดับราคาไม่สำเร็จ');
      return;
    }
    setNotice(`เปลี่ยนระดับราคาเป็น ${TIER_LABELS[tier]} แล้ว`);
    void load({ q: query, status });
    await openCustomer(detail.id);
  };

  const visible = useMemo(() => customers.slice(0, PAGE_SIZE), [customers]);

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'ลูกค้า' }]}>
      <div className="space-y-[15px]">
        <Admin3PageHeader
          eyebrow="ลูกค้า"
          title="ลูกค้า"
          description="ค้นหาบัญชี ดูประวัติการซื้อ กระเป๋าเครดิต และบทสนทนาที่เกี่ยวข้อง — ข้อมูลส่วนตัวถูกจำกัดตามสิทธิ์"
          actions={
            <Admin3Button size="sm" onClick={() => void load({ q: query, status })} loading={loading}>
              <RefreshCw size={14} aria-hidden="true" /> รีเฟรช
            </Admin3Button>
          }
        />

        <div className="flex flex-wrap items-end gap-2 rounded-[12px] border border-line-subtle bg-surface p-3" role="search">
          <div className="min-w-[14rem] flex-1">
            <label htmlFor="customer-search" className="mb-1 block text-xs font-medium text-fg-muted">
              ค้นหา
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-placeholder" aria-hidden="true" />
              <input
                id="customer-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void load({ q: query, status });
                }}
                placeholder="อีเมล หรือชื่อลูกค้า"
                className="h-9 w-full rounded-[6px] border border-line bg-surface-elevated pl-8 pr-3 text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label htmlFor="customer-status" className="mb-1 block text-xs font-medium text-fg-muted">
              สถานะบัญชี
            </label>
            <select
              id="customer-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-9 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
            >
              <option value="">ทุกสถานะ</option>
              <option value="active">ใช้งาน</option>
              <option value="blocked">บล็อค</option>
            </select>
          </div>
          <Admin3Button size="sm" variant="primary" onClick={() => void load({ q: query, status })}>
            ค้นหา
          </Admin3Button>
          <Admin3Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setQuery('');
              setStatus('');
              void load({ q: '', status: '' });
            }}
            disabled={!query && !status}
          >
            ล้างตัวกรอง
          </Admin3Button>
        </div>

        {notice && (
          <div className="rounded-[8px] border border-line bg-surface-sunken px-3 py-2 text-sm text-fg-secondary" role="status">
            {notice}
          </div>
        )}
        {error && <Admin3ErrorState title="โหลดรายชื่อลูกค้าไม่สำเร็จ" message={error} onRetry={() => void load({ q: query, status })} />}

        {loading && !loaded ? (
          <Admin3LoadingState label="กำลังโหลดลูกค้า" rows={5} />
        ) : visible.length === 0 ? (
          <Admin3EmptyState
            subject="ลูกค้า"
            filtered={Boolean(query || status)}
            description={
              query || status
                ? 'ไม่มีลูกค้าที่ตรงกับคำค้นหรือสถานะที่เลือก — ข้อมูลอาจมีอยู่ แต่ถูกตัวกรองซ่อนไว้'
                : 'ยังไม่มีลูกค้าในระบบ'
            }
          />
        ) : (
          <DataTable
            label="รายชื่อลูกค้า"
            minWidth={900}
            columns={[
              { key: 'customer', label: 'ลูกค้า' },
              { key: 'account', label: 'บัญชี', width: 150 },
              { key: 'tier', label: 'ระดับราคา', width: 130 },
              { key: 'orders', label: 'คำสั่งซื้อ', align: 'right', width: 110 },
              { key: 'wallet', label: 'เครดิตคงเหลือ', align: 'right', width: 140 },
              { key: 'spend', label: 'ยอดซื้อสะสม', align: 'right', width: 140 },
              { key: 'open', label: 'เปิด', align: 'right', width: 90 },
            ]}
          >
            <tbody>
              {visible.map((customer) => (
                <tr
                  key={customer.id}
                  onClick={() => void openCustomer(customer.id)}
                  className={cn(
                    'cursor-pointer border-b border-line-subtle last:border-0 hover:bg-surface-elevated',
                    selectedId === customer.id && 'bg-surface-elevated',
                  )}
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-fg">{customer.fullName || '—'}</p>
                    <p className="text-xs text-fg-muted">{customer.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
                        customer.status === 'blocked'
                          ? 'bg-[#f7e2db] text-[#892f22]'
                          : 'bg-[#e5efe8] text-[#265845]',
                      )}
                    >
                      {customer.status === 'blocked' ? 'บล็อค' : 'ใช้งาน'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-fg-secondary">{TIER_LABELS[customer.tier]}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg-secondary">{customer.totalOrders}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg">{formatThb(customer.walletBalanceThb)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg-secondary">{formatThb(customer.totalSpendThb)}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-fg-brand">
                      เปิด <ArrowUpRight size={12} aria-hidden="true" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        {customers.length > PAGE_SIZE && (
          <p className="text-xs text-fg-muted">
            แสดง {PAGE_SIZE} จาก {customers.length} รายการ — ใช้คำค้นเพื่อแคบลง
          </p>
        )}
      </div>

      <Drawer
        isOpen={Boolean(selectedId)}
        onClose={closeDetail}
        side="right"
        title={detail ? detail.fullName || detail.email : 'ข้อมูลลูกค้า'}
        width="min(680px, 100vw)"
      >
        {detailLoading ? (
          <div className="p-4">
            <Admin3LoadingState label="กำลังโหลดข้อมูลลูกค้า" rows={4} />
          </div>
        ) : detailError || !detail ? (
          <div className="p-4">
            <Admin3ErrorState
              title="โหลดข้อมูลลูกค้าไม่สำเร็จ"
              message={detailError ?? 'ไม่พบข้อมูล'}
              onRetry={() => selectedId && void openCustomer(selectedId)}
            />
          </div>
        ) : (
          <div className="space-y-5 text-sm">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-fg">ข้อมูลบัญชี</h3>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <Field label="อีเมล" value={detail.email} />
                <Field label="โทรศัพท์" value={detail.phoneNumber ?? '—'} />
                <Field label="สถานะ" value={detail.status === 'blocked' ? 'บล็อค' : 'ใช้งาน'} />
                <Field label="ยืนยันอีเมล" value={detail.emailVerified ? 'ยืนยันแล้ว' : 'ยังไม่ยืนยัน'} />
                <Field label="คำสั่งซื้อทั้งหมด" value={String(detail.totalOrders)} />
                <Field label="ยอดซื้อสะสม" value={formatThb(detail.totalSpendThb)} />
              </dl>
              <div>
                <p className="mb-1 text-xs text-fg-muted">ระดับราคา</p>
                <div className="flex flex-wrap gap-2">
                  {TIER_OPTIONS.map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      disabled={!can('customers:write')}
                      onClick={() => void changeTier(tier)}
                      className={cn(
                        'rounded-[6px] border px-2.5 py-1 text-xs font-medium',
                        detail.tier === tier
                          ? 'border-[#3b2a23] bg-[#3b2a23] text-white'
                          : 'border-line-subtle bg-surface text-fg-secondary hover:bg-surface-elevated',
                        !can('customers:write') && 'cursor-not-allowed opacity-60',
                      )}
                    >
                      {TIER_LABELS[tier]}
                    </button>
                  ))}
                </div>
                {!can('customers:write') && <Admin3PermissionNote permission="customers:write" action="เปลี่ยนระดับราคา" />}
              </div>
            </section>

            <section className="space-y-2 rounded-[12px] border border-line-subtle bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <Wallet size={14} aria-hidden="true" /> กระเป๋าเครดิต
                </h3>
                <p className="text-[19px] font-bold tabular-nums text-fg">
                  {formatThb(ledger?.walletBalanceThb ?? detail.walletBalanceThb)}
                </p>
              </div>
              <p className="text-xs text-fg-muted">
                ปรับเครดิตจะบันทึกในประวัติการเดินเงินของลูกค้า (TopUpLog · admin_credit) และ audit log
                — ไม่กระทบคำสั่งซื้อหรือสต๊อก และระบบยังไม่เปิดการให้เครดิตอัตโนมัติ
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="credit-amount" className="mb-1 block text-xs font-medium text-fg-muted">
                    จำนวนเงิน (+ เพิ่ม / - หัก)
                  </label>
                  <input
                    id="credit-amount"
                    type="number"
                    step="0.01"
                    value={creditAmount}
                    onChange={(event) => {
                      setCreditAmount(event.target.value);
                      setCreditError(null);
                    }}
                    placeholder="+100 หรือ -50"
                    aria-invalid={Boolean(amountError)}
                    className="h-9 w-32 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
                  />
                  {amountError && (
                    <p className="mt-1 text-xs font-medium text-fg-error">{amountError}</p>
                  )}
                </div>
                <div className="min-w-[10rem] flex-1">
                  <label htmlFor="credit-note" className="mb-1 block text-xs font-medium text-fg-muted">
                    เหตุผล (ต้องระบุ)
                  </label>
                  <input
                    id="credit-note"
                    type="text"
                    required
                    aria-required="true"
                    maxLength={200}
                    value={creditNote}
                    onChange={(event) => {
                      setCreditNote(event.target.value);
                      setCreditError(null);
                    }}
                    placeholder="เช่น ชดเชยโค้ดใช้งานไม่ได้"
                    className="h-9 w-full rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
                  />
                </div>
                <Admin3Button
                  size="sm"
                  variant="primary"
                  disabled={!amountValid || !noteValid || !can('customers:credit')}
                  onClick={() => {
                    setCreditError(null);
                    setConfirmCredit(true);
                  }}
                >
                  ตรวจสอบก่อนบันทึก
                </Admin3Button>
              </div>
              {!can('customers:credit') && <Admin3PermissionNote permission="customers:credit" action="ปรับเครดิต" />}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-fg">ประวัติการเดินเงิน</h3>
              {!ledger ? (
                <p className="text-xs text-fg-muted">โหลดประวัติกระเป๋าไม่ได้ — ตัวเลขด้านบนยังมาจากข้อมูลลูกค้า</p>
              ) : ledger.topups.length === 0 ? (
                <p className="text-xs text-fg-muted">ยังไม่มีรายการเติมหรือใช้เครดิต</p>
              ) : (
                <ul className="divide-y divide-line-subtle rounded-[8px] border border-line-subtle">
                  {ledger.topups.map((row) => (
                    <li key={row.id} className="flex items-start justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-xs text-fg-secondary">
                          {dateTime(row.createdAt)} · {row.methodLabel}
                        </p>
                        <p className="text-[11px] text-fg-placeholder">
                          {row.status === 'completed'
                            ? row.verified
                              ? 'ยืนยันด้วยการตรวจสลิป'
                              : row.method === 'admin_credit'
                                ? 'เครดิตที่ร้านมอบให้'
                                : row.method === 'refund_credit'
                                  ? 'คืนเงินเป็นเครดิต'
                                  : ['bank_transfer', 'manual', 'slip'].includes(row.method)
                                    ? 'สำเร็จ แต่ยังไม่มีหลักฐานการโอน (รายการเก่า)'
                                    : 'สำเร็จ'
                            : row.status === 'pending'
                              ? 'รอตรวจสอบ — ยังไม่เป็นเงินเข้า'
                              : 'ไม่สำเร็จ'}
                          {row.reference ? ` · ${row.reference}` : ''}
                        </p>
                      </div>
                      <p
                        className={cn(
                          'shrink-0 tabular-nums',
                          row.amountThb < 0 ? 'text-fg-muted' : 'text-fg',
                        )}
                      >
                        {row.amountThb < 0 ? '−' : '+'}
                        {formatThb(Math.abs(row.amountThb))}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-fg-placeholder">
                รายการลบ (−) คือการใช้เครดิตซื้อสินค้า ไม่ใช่เงินเข้าใหม่ — เงินถูกนับตอนเติมแล้ว
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-fg">ประวัติการคืนเงิน</h3>
              {!ledger || ledger.refunds.length === 0 ? (
                <p className="text-xs text-fg-muted">ยังไม่มีรายการคืนเงิน</p>
              ) : (
                <ul className="space-y-2">
                  {ledger.refunds.map((refund) => (
                    <li key={refund.id} className="rounded-[8px] border border-line-subtle px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/management/orders?order=${encodeURIComponent(refund.orderId)}`}
                          className="font-mono text-xs text-fg-brand hover:underline"
                        >
                          {refund.orderNumber}
                        </Link>
                        <span className="tabular-nums text-xs font-semibold text-fg">
                          {formatThb(refund.amountThb)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-fg-muted">
                        {refund.toCredit ? 'คืนเป็นเครดิตกระเป๋า' : 'คืนผ่านช่องทางเดิม (บันทึกอ้างอิง)'} ·{' '}
                        {dateTime(refund.createdAt)} · เหตุผล {refund.reasonCategory}
                      </p>
                      <p className="text-[11px] text-fg-placeholder">
                        void โค้ด {refund.codesVoidedCount} รายการ — โค้ดที่ส่งถึงลูกค้าแล้วเรียกคืนไม่ได้
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-fg">ประวัติคำสั่งซื้อ</h3>
              {!history ? (
                <p className="text-xs text-fg-muted">ไม่มีสิทธิ์หรือโหลดประวัติคำสั่งซื้อไม่ได้</p>
              ) : history.orders.length === 0 ? (
                <p className="text-xs text-fg-muted">ลูกค้ายังไม่มีคำสั่งซื้อ</p>
              ) : (
                <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {history.orders.map((order) => (
                    <li key={order.id} className="rounded-[8px] border border-line-subtle px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/management/orders?order=${encodeURIComponent(order.id)}`}
                          className="font-mono text-xs text-fg-brand hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        <span className="text-xs text-fg-secondary">{orderStatusLabel(order.status)}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-fg-placeholder">
                        <span>
                          {dateOnly(order.createdAt)}
                          {order.slip ? ` · สลิป ${order.slip.ref}` : ''}
                        </span>
                        <span className="tabular-nums text-fg-secondary">{formatThb(order.totalAmountThb)}</span>
                      </div>
                      {order.items.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-fg-placeholder">
                          {order.items
                            .map(
                              (item) =>
                                `${item.productNameTh}${
                                  orderLineOptionLabel(item.skuCode) ? ` · ${orderLineOptionLabel(item.skuCode)}` : ''
                                } × ${item.quantity} (${item.deliveryStatus ?? '—'})`,
                            )
                            .join(' · ')}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                <MessageSquare size={14} aria-hidden="true" /> บทสนทนาที่เกี่ยวข้อง
              </h3>
              {!ledger ? (
                <p className="text-xs text-fg-muted">โหลดบทสนทนาไม่ได้</p>
              ) : ledger.tickets.length === 0 ? (
                <p className="text-xs text-fg-muted">ยังไม่มีบทสนทนาของลูกค้ารายนี้</p>
              ) : (
                <ul className="space-y-1.5">
                  {ledger.tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <Link
                        href={`/management/tickets?ticket=${encodeURIComponent(ticket.id)}`}
                        className="flex items-center justify-between gap-2 rounded-[8px] border border-line-subtle px-3 py-2 hover:bg-surface-elevated"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium text-fg">{ticket.subject}</span>
                          <span className="text-[11px] text-fg-placeholder">
                            {ticket.ticketNumber} · {TICKET_STATUS[ticket.status] ?? ticket.status} ·{' '}
                            {dateOnly(ticket.createdAt)}
                          </span>
                        </span>
                        {ticket.unreadCount > 0 && (
                          <span className="shrink-0 rounded-full bg-[#892f22] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            ยังไม่ได้อ่าน {ticket.unreadCount}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {!can('tickets:read') && <Admin3PermissionNote permission="tickets:read" action="เปิดบทสนทนา" />}
            </section>

            <section className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-4">
              <div>
                <Admin3Button
                  size="sm"
                  variant={detail.status === 'blocked' ? 'secondary' : 'danger'}
                  disabled={!can('customers:block')}
                  onClick={() => setConfirmBlock(true)}
                >
                  {detail.status === 'blocked' ? (
                    <>
                      <UserCheck size={14} aria-hidden="true" /> ปลดบล็อคบัญชี
                    </>
                  ) : (
                    <>
                      <Ban size={14} aria-hidden="true" /> บล็อคบัญชี
                    </>
                  )}
                </Admin3Button>
                {!can('customers:block') && <Admin3PermissionNote permission="customers:block" action="บล็อคบัญชี" />}
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-fg-placeholder">
                <ShieldCheck size={12} aria-hidden="true" /> สิทธิ์ถูกตรวจที่เซิร์ฟเวอร์ทุกครั้ง
              </p>
            </section>
          </div>
        )}
      </Drawer>

      <Admin3ConfirmDialog
        open={confirmCredit && Boolean(detail)}
        title="ยืนยันการปรับเครดิต"
        tone={amountValue < 0 ? 'danger' : 'primary'}
        confirmLabel={amountValue < 0 ? 'ยืนยันหักเครดิต' : 'ยืนยันเพิ่มเครดิต'}
        busy={busy}
        error={creditError}
        onCancel={() => {
          setConfirmCredit(false);
          setCreditError(null);
        }}
        onConfirm={() => void submitCredit()}
        target={[
          { label: 'ลูกค้า', value: detail ? `${detail.fullName || '—'} · ${detail.email}` : '—' },
          { label: 'รายการ', value: amountValue < 0 ? 'หักเครดิต' : 'เพิ่มเครดิต' },
          { label: 'จำนวน', value: formatThb(Math.abs(amountValue || 0)) },
          { label: 'เครดิตปัจจุบัน', value: formatThb(balanceNow) },
          { label: 'เครดิตหลังทำรายการ', value: formatThb(balanceAfter) },
          { label: 'เหตุผล', value: creditNote.trim() || 'ไม่ได้ระบุ' },
        ]}
        consequences={[
          `กระเป๋าเครดิตของลูกค้าจะเปลี่ยนจาก ${formatThb(balanceNow)} เป็น ${formatThb(balanceAfter)}`,
          'บันทึกหนึ่งรายการในประวัติการเดินเงินของลูกค้า (admin_credit) และ audit log',
          'ระบบจะพยายามส่งอีเมลแจ้งลูกค้า — ถ้าอีเมลยังไม่ตั้งค่า รายการยังบันทึกสำเร็จ',
          'ไม่มีผลกับสต๊อก คำสั่งซื้อ หรือสถานะการส่งมอบ',
          ...(amountValue < 0 && balanceAfter < 0
            ? ['เครดิตคงเหลือจะติดลบ — เซิร์ฟเวอร์จะปฏิเสธรายการนี้ (INSUFFICIENT_BALANCE)']
            : []),
        ]}
      />

      <Admin3ConfirmDialog
        open={confirmBlock && Boolean(detail)}
        title={detail?.status === 'blocked' ? 'ยืนยันปลดบล็อคบัญชี' : 'ยืนยันบล็อคบัญชี'}
        tone={detail?.status === 'blocked' ? 'primary' : 'danger'}
        confirmLabel={detail?.status === 'blocked' ? 'ปลดบล็อค' : 'บล็อคบัญชี'}
        busy={busy}
        onCancel={() => setConfirmBlock(false)}
        onConfirm={() => void toggleBlock()}
        target={[
          { label: 'ลูกค้า', value: detail ? `${detail.fullName || '—'} · ${detail.email}` : '—' },
          { label: 'สถานะปัจจุบัน', value: detail?.status === 'blocked' ? 'บล็อค' : 'ใช้งาน' },
          { label: 'สถานะหลังทำรายการ', value: detail?.status === 'blocked' ? 'ใช้งาน' : 'บล็อค' },
        ]}
        consequences={[
          detail?.status === 'blocked'
            ? 'ลูกค้าจะเข้าสู่ระบบและสั่งซื้อได้ตามปกติอีกครั้ง'
            : 'ลูกค้าจะลงชื่อเข้าใช้ไม่ได้ จนกว่าจะปลดบล็อค',
          'คำสั่งซื้อและกระเป๋าเครดิตเดิมไม่ถูกแก้ไข',
          'การเปลี่ยนสถานะถูกบันทึกใน audit log',
        ]}
      />
    </AdminShell>
  );
}

function Field({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="min-w-0">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="break-words font-medium text-fg">{value}</dd>
    </div>
  );
}
