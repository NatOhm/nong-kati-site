/**
 * Admin Support Tickets — real DB-backed ticket queue (tickets:read /
 * tickets:write). List with status filter + search, detail drawer with the
 * customer's message, reply / close / reopen actions.
 *
 * T05 (2026-11-27): the queue now shares the T02 DataTable states, the detail
 * sits in the shared Drawer (role="dialog", trapped focus, Escape, scroll
 * lock) instead of a hand-built overlay, and the exchange reads as a
 * conversation. Replies, closure and reopening — and their server-side
 * permission checks — are untouched.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  Search,
  LifeBuoy,
  Loader2,
  CheckCircle2,
  XCircle,
  RotateCcw,
} from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { ListHeader, ListToolbar, ListToolbarGroup } from '@/components/admin/ListToolbar';
import {
  ConversationMessage,
  StatusBanner,
} from '@/components/admin/OperationalSurface';
import { Drawer } from '@/components/feedback/Drawer';
import { adminJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';

interface TicketListItem {
  id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  customerEmail: string;
  customerName: string | null;
  createdAt: string;
  answeredAt: string | null;
  unreadCount?: number;
}

interface ThreadMessage {
  id: string;
  authorType: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

interface TicketDetail extends TicketListItem {
  customerId: string | null;
  message: string;
  adminReply: string | null;
  answeredByName: string | null;
  closedAt: string | null;
  messages?: ThreadMessage[];
}

interface RelatedOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalAmountThb: number;
  createdAt: string;
}

const RELATED_STATUS: Record<string, string> = {
  pending_payment: 'รอชำระ',
  payment_confirmed: 'ชำระแล้ว',
  pending_manual_fulfilment: 'รอส่งมอบ',
  code_delivered: 'ส่งโค้ดแล้ว',
  completed: 'สำเร็จ',
  refunded: 'คืนเงิน',
  failed: 'ล้มเหลว',
  expired: 'หมดอายุ',
  abandoned: 'ยกเลิก',
};

const STATUS_TH: Record<string, string> = {
  open: 'ยังไม่ได้ตอบ',
  answered: 'ตอบกลับแล้ว',
  closed: 'ปิดแล้ว',
};

function statusChip(status: string): React.JSX.Element {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium',
        status === 'open' && 'bg-peach-500/15 text-peach-600',
        status === 'answered' && 'text-fg-success bg-jade-500/15',
        status === 'closed' && 'bg-neutral-500/15 text-fg-muted',
      )}
    >
      {STATUS_TH[status] ?? status}
    </span>
  );
}

export default function AdminTicketsPage(): React.JSX.Element {
  const [items, setItems] = useState<TicketListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [openCount, setOpenCount] = useState(0);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  /** Dashboard queue link (`?unread=1`): conversations nobody has read yet. */
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<TicketDetail | null>(null);
  const [relatedOrders, setRelatedOrders] = useState<RelatedOrder[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (q.trim()) params.set('q', q.trim());
      if (unreadOnly) params.set('unread', '1');
      const data = await adminJson<{ items: TicketListItem[]; total: number; openCount: number }>(
        `/api/v1/admin/tickets?${params.toString()}`,
      );
      setItems(data.items);
      setTotal(data.total);
      setOpenCount(data.openCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [status, q, unreadOnly]);

  // The URL is read once, before the first fetch, so the dashboard link lands
  // on the filtered list instead of flashing every ticket first.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('unread') === '1') setUnreadOnly(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setActionMsg(null);
    setActionErr(null);
    setReply('');
    setRelatedOrders([]);
    try {
      const data = await adminJson<{ ticket: TicketDetail; relatedOrders?: RelatedOrder[] }>(
        `/api/v1/admin/tickets/${id}`,
      );
      setSelected(data.ticket);
      setRelatedOrders(data.relatedOrders ?? []);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : 'โหลดตั๋วไม่สำเร็จ');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Coming back from an order: reopen the exact conversation it came from.
  useEffect(() => {
    const ticketId = new URLSearchParams(window.location.search).get('ticket');
    if (ticketId) void openDetail(ticketId);
  }, [openDetail]);

  const act = useCallback(
    async (action: 'reply' | 'close' | 'reopen') => {
      if (!selected) return;
      setActionBusy(true);
      setActionMsg(null);
      setActionErr(null);
      try {
        await adminJson(`/api/v1/admin/tickets/${selected.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action === 'reply' ? { action, reply } : { action }),
        });
        setActionMsg(
          action === 'reply'
            ? 'ตอบกลับแล้ว'
            : action === 'close'
              ? 'ปิดตั๋วแล้ว'
              : 'เปิดตั๋วใหม่แล้ว',
        );
        setReply('');
        const data = await adminJson<{ ticket: TicketDetail }>(
          `/api/v1/admin/tickets/${selected.id}`,
        );
        setSelected(data.ticket);
        void load();
      } catch (e) {
        setActionErr(e instanceof Error ? e.message : 'ทำรายการไม่สำเร็จ');
      } finally {
        setActionBusy(false);
      }
    },
    [selected, reply, load],
  );

  const closeDetail = useCallback(() => {
    setSelected(null);
    setRelatedOrders([]);
    setActionErr(null);
    setActionMsg(null);
  }, []);

  // Poll the open conversation while visible; hidden tabs do nothing. Opening
  // the detail already marks the shared inbox read server-side, so a poll
  // never loses a concurrently arriving customer message.
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (!selectedId) return;
    const id = selectedId;
    const tick = (): void => {
      if (document.visibilityState !== 'visible') return;
      void adminJson<{ ticket: TicketDetail }>(`/api/v1/admin/tickets/${id}`)
        .then((data) => setSelected(data.ticket))
        .catch(() => undefined);
    };
    const interval = window.setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [selectedId]);

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'ตั๋วสนับสนุน' }]}>
      <div className="space-y-6">
        <ListHeader
          title="ตั๋วสนับสนุน"
          description={
            <span className={cn(openCount > 0 ? 'font-medium text-fg-warning' : 'text-fg-muted')}>
              {openCount > 0 ? `${openCount} ตั๋วรอดำเนินการ` : 'ไม่มีตั๋วรอดำเนินการ'}
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 rounded-lg border border-line-subtle px-3 py-2 text-sm text-fg-secondary hover:bg-surface"
              aria-label="รีเฟรช"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
              รีเฟรช
            </button>
          }
        />

        <ListToolbar label="ตัวกรองตั๋ว">
          <ListToolbarGroup grow>
            <div className="flex flex-wrap gap-1">
              {[
                { v: '', label: 'ทั้งหมด' },
                { v: 'open', label: 'ยังไม่ได้ตอบ' },
                { v: 'answered', label: 'ตอบกลับแล้ว' },
                { v: 'closed', label: 'ปิดแล้ว' },
              ].map((f) => (
                <button
                  key={f.v}
                  type="button"
                  onClick={() => setStatus(f.v)}
                  aria-pressed={status === f.v}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-sm',
                    status === f.v
                      ? 'bg-surface-brand font-semibold text-fg-inverse'
                      : 'text-fg-muted hover:bg-surface-sunken',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </ListToolbarGroup>
          <ListToolbarGroup grow>
            <div className="relative w-full sm:max-w-xs">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-muted"
                aria-hidden="true"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="ค้นหา เลขตั๋ว / หัวข้อ / อีเมล"
                className="w-full rounded-lg border border-line-subtle bg-surface py-1.5 pl-8 pr-3 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
              />
            </div>
          </ListToolbarGroup>
        </ListToolbar>

        {unreadOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-sunken px-3 py-2 text-sm">
            <p className="text-fg-secondary">
              กำลังแสดง: <span className="font-semibold text-fg">ข้อความลูกค้ายังไม่ได้อ่าน</span> — บทสนทนาที่ยังไม่มีใครในทีมเปิดอ่านข้อความลูกค้า
            </p>
            <button
              type="button"
              onClick={() => {
                setUnreadOnly(false);
                const params = new URLSearchParams(window.location.search);
                params.delete('unread');
                const query = params.toString();
                window.history.replaceState(
                  null,
                  '',
                  `${window.location.pathname}${query ? `?${query}` : ''}`,
                );
              }}
              className="rounded-md border border-line-subtle bg-surface px-2.5 py-1 text-xs font-medium text-fg-secondary hover:bg-surface-elevated"
            >
              ล้างตัวกรอง
            </button>
          </div>
        )}

        {error && (
          <StatusBanner
            tone="error"
            title="โหลดรายการตั๋วไม่สำเร็จ"
            detail={error}
            onRetry={() => void load()}
          />
        )}

        <DataTable
          label="รายการตั๋วสนับสนุน"
          minWidth={860}
          columns={[
            { key: 'number', label: 'เลขตั๋ว', width: 128 },
            { key: 'subject', label: 'หัวข้อ' },
            { key: 'sender', label: 'ผู้ส่ง', width: 250 },
            { key: 'status', label: 'สถานะ', width: 118 },
            { key: 'created', label: 'ส่งเมื่อ', width: 140 },
          ]}
        >
          <tbody>
            {error ? (
              <TableRowState
                colSpan={5}
                kind="error"
                title="โหลดรายการตั๋วไม่สำเร็จ"
                detail="การเชื่อมต่อหรือสิทธิ์อาจมีปัญหา — ลองโหลดใหม่"
                onRetry={() => void load()}
              />
            ) : loading ? (
              <TableRowState colSpan={5} kind="loading" title="กำลังโหลดตั๋ว…" />
            ) : items.length === 0 ? (
              <TableRowState
                colSpan={5}
                kind="empty"
                title={
                  unreadOnly || q.trim() || status ? 'ไม่พบตั๋วที่ตรงกับตัวกรอง' : 'ไม่มีตั๋วในหมวดนี้'
                }
                detail={
                  unreadOnly
                    ? 'ไม่มีบทสนทนาที่ลูกค้ารอคำตอบในขณะนี้ — ไม่ได้หมายความว่าโหลดไม่สำเร็จ'
                    : q.trim() || status
                      ? 'ล้างตัวกรองหรือเปลี่ยนสถานะเพื่อดูรายการอื่น'
                      : undefined
                }
                icon={<LifeBuoy size={24} className="text-fg-muted" aria-hidden="true" />}
              />
            ) : (
              items.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => void openDetail(t.id)}
                  className="cursor-pointer border-b border-line-subtle last:border-0 hover:bg-surface-elevated"
                >
                  <td className="px-4 py-3 font-mono text-xs">
                    <span className="flex items-center gap-1.5">
                      {t.ticketNumber}
                      {(t.unreadCount ?? 0) > 0 && (
                        <span className="rounded-full bg-crimson-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {t.unreadCount}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="max-w-[240px] truncate px-4 py-3 font-medium text-fg">
                    {t.subject}
                  </td>
                  <td className="px-4 py-3 text-fg-muted">
                    <span className="line-clamp-2">
                      {t.customerName ? `${t.customerName} · ` : ''}
                      {t.customerEmail}
                    </span>
                  </td>
                  <td className="px-4 py-3">{statusChip(t.status)}</td>
                  <td className="px-4 py-3 text-xs text-fg-muted">
                    {new Date(t.createdAt).toLocaleString('th-TH', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>

        {!loading && !error && items.length > 0 && (
          <p className="text-xs text-fg-muted">
            ทั้งหมด {total} ตั๋ว · กดที่แถวเพื่อดูรายละเอียด
          </p>
        )}

        <Drawer
          isOpen={Boolean(selected) || detailLoading}
          onClose={closeDetail}
          side="right"
          title={selected ? `ตั๋ว ${selected.ticketNumber}` : 'ตั๋วสนับสนุน'}
          width="min(560px, 100vw)"
        >
          {detailLoading || !selected ? (
            <div className="flex justify-center py-16">
              <Loader2 className="animate-spin text-fg-muted" aria-label="กำลังโหลด" />
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-fg">{selected.subject}</h2>
                  {statusChip(selected.status)}
                </div>
                <p className="text-xs text-fg-muted">
                  {selected.customerName ? `${selected.customerName} · ` : ''}
                  {selected.customerEmail} · {new Date(selected.createdAt).toLocaleString('th-TH')}
                </p>
              </div>

              {/* Two different facts, never merged: an unread message is one
                  nobody opened; an unanswered conversation is one with no
                  staff reply yet. A conversation can be read and unanswered. */}
              <div className="flex flex-wrap gap-2 text-xs">
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 font-medium',
                    (selected.unreadCount ?? 0) > 0
                      ? 'bg-[#f7e2cb] text-[#784411]'
                      : 'bg-surface-sunken text-fg-muted',
                  )}
                >
                  {(selected.unreadCount ?? 0) > 0
                    ? `มีข้อความลูกค้าที่ยังไม่ได้อ่าน ${selected.unreadCount}`
                    : 'อ่านข้อความลูกค้าแล้ว'}
                </span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 font-medium',
                    selected.status === 'open'
                      ? 'bg-[#f7e2cb] text-[#784411]'
                      : 'bg-surface-sunken text-fg-muted',
                  )}
                >
                  {selected.status === 'open' ? 'ยังไม่ได้ตอบลูกค้า' : 'มีคำตอบจากทีมแล้ว'}
                </span>
              </div>

              {(selected.customerId || relatedOrders.length > 0) && (
                <section className="rounded-[8px] border border-line-subtle bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-fg">ลูกค้าและคำสั่งซื้อที่เกี่ยวข้อง</h3>
                    {selected.customerId && (
                      <Link
                        href={`/management/customers?customer=${encodeURIComponent(selected.customerId)}`}
                        className="text-xs font-semibold text-fg-brand hover:underline"
                      >
                        เปิดบัญชีลูกค้า →
                      </Link>
                    )}
                  </div>
                  {!selected.customerId ? (
                    <p className="mt-1 text-xs text-fg-muted">
                      บทสนทนานี้ไม่ได้ผูกกับบัญชีลูกค้า (ผู้ส่งไม่ได้เข้าสู่ระบบ) — ระบบจึงไม่เดาคำสั่งซื้อที่เกี่ยวข้อง
                    </p>
                  ) : relatedOrders.length === 0 ? (
                    <p className="mt-1 text-xs text-fg-muted">
                      บัญชีลูกค้านี้ยังไม่มีคำสั่งซื้อ — ความสัมพันธ์มาจากบัญชีลูกค้า ไม่ได้เดาจากอีเมล
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1">
                      {relatedOrders.map((order) => (
                        <li key={order.id}>
                          <Link
                            href={`/management/orders?order=${encodeURIComponent(order.id)}&from=ticket&ticket=${encodeURIComponent(selected.id)}`}
                            className="flex items-center justify-between gap-2 rounded-[6px] px-2 py-1 text-xs hover:bg-surface-elevated"
                          >
                            <span className="font-mono text-fg-brand">{order.orderNumber}</span>
                            <span className="text-fg-muted">
                              {RELATED_STATUS[order.status] ?? order.status} ·{' '}
                              {order.totalAmountThb.toLocaleString('th-TH')} ฿
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-1 text-[11px] text-fg-placeholder">
                    ความสัมพันธ์อ้างอิงจาก customerId ของตั๋วเท่านั้น — ลิงก์จะพากลับมาที่บทสนทนานี้
                  </p>
                </section>
              )}

              <div className="space-y-3">
                {(selected.messages ?? []).length > 0 ? (
                  (selected.messages ?? []).map((m) => (
                    <ConversationMessage
                      key={m.id}
                      side={m.authorType === 'admin' ? 'staff' : 'customer'}
                      meta={`${
                        m.authorType === 'admin'
                          ? `ตอบกลับโดย ${m.authorName ?? 'แอดมิน'}`
                          : 'ลูกค้า'
                      } · ${new Date(m.createdAt).toLocaleString('th-TH')}`}
                    >
                      {m.body}
                    </ConversationMessage>
                  ))
                ) : (
                  <>
                    <ConversationMessage
                      side="customer"
                      meta={`ลูกค้า · ${new Date(selected.createdAt).toLocaleString('th-TH')}`}
                    >
                      {selected.message}
                    </ConversationMessage>
                    {selected.adminReply && (
                      <ConversationMessage
                        side="staff"
                        meta={`ตอบกลับโดย ${selected.answeredByName ?? 'แอดมิน'}${
                          selected.answeredAt
                            ? ` · ${new Date(selected.answeredAt).toLocaleString('th-TH')}`
                            : ''
                        }`}
                      >
                        {selected.adminReply}
                      </ConversationMessage>
                    )}
                  </>
                )}
              </div>

              {actionMsg && <StatusBanner tone="success" title={actionMsg} />}
              {actionErr && <StatusBanner tone="error" title={actionErr} />}

              {selected.status !== 'closed' ? (
                <div className="space-y-2 border-t border-line-subtle pt-4">
                  <label htmlFor="admin-reply" className="block text-sm font-medium text-fg">
                    ตอบกลับ
                  </label>
                  <textarea
                    id="admin-reply"
                    rows={4}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="พิมพ์คำตอบถึงลูกค้า..."
                    className="w-full rounded-lg border border-line-subtle bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-line-brand"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy || !reply.trim()}
                      onClick={() => void act('reply')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-peach-500 px-4 py-2 text-sm font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
                    >
                      {actionBusy ? (
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      )}
                      ส่งคำตอบ
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void act('close')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line-subtle px-4 py-2 text-sm text-fg hover:bg-surface disabled:opacity-50"
                    >
                      <XCircle size={14} aria-hidden="true" />
                      ปิดตั๋ว
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border-t border-line-subtle pt-4">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void act('reopen')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line-subtle px-4 py-2 text-sm text-fg hover:bg-surface disabled:opacity-50"
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    เปิดตั๋วใหม่
                  </button>
                  {selected.closedAt && (
                    <p className="mt-2 text-xs text-fg-muted">
                      ปิดเมื่อ {new Date(selected.closedAt).toLocaleString('th-TH')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </Drawer>
      </div>
    </AdminShell>
  );
}
