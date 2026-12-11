'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, MailWarning, RefreshCw, Send } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { ListHeader, ListToolbar, ListToolbarGroup } from '@/components/admin/ListToolbar';
import { StatusBanner, SummaryTile } from '@/components/admin/OperationalSurface';
import { adminJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus';

/**
 * T05 · Reconciliation workspace.
 *
 * The queue, the counts and the two recovery actions (rerun fulfilment, drain
 * the email outbox) are unchanged. What changed is the surface: the three
 * hand-built tables now share the T02 DataTable (contained scroll, four
 * distinct states, retry on a failed read), the header/tiles/banners come from
 * the T05 operational primitives, and every colour is a semantic role so dark
 * mode stops depending on `.text-clay-400`.
 */

/** Serialized payment row from GET /api/v1/admin/reconciliation. */
interface PaymentRow {
  id: string;
  orderId: string;
  trigger: string;
  paymentRef: string | null;
  recoveryError: string;
  createdAt: string;
  orderStatus: string;
  resolved: boolean;
}

/** Serialized EmailOutbox row with status=failed. */
interface DeadLetterRow {
  id: string;
  idempotencyKey: string;
  templateKey: string;
  toEmail: string;
  attempts: number;
  lastError: string | null;
  updatedAt: string;
}

/** Paid-verified order still pending_payment. */
interface WebhookGapRow {
  id: string;
  orderNumber: string;
  customerEmail: string;
  totalAmountThb: unknown;
  updatedAt: string;
}

interface QueueResponse {
  page: number;
  pageSize: number;
  total: number;
  payments: PaymentRow[];
  deadLetters: DeadLetterRow[];
  webhookGaps: WebhookGapRow[];
  counts: { paymentsOpen: number; deadLetters: number; webhookGaps: number };
}

// Canonical order-status wording comes from src/lib/orderStatus.ts (one
// status = one name across every admin surface); `unknown` is this page's
// own reconciliation fallback for a status the queue can't classify.
const STATUS_LABELS: Record<string, string> = {
  ...ORDER_STATUS_LABELS,
  unknown: 'ไม่ทราบสถานะ',
};

const TRIGGER_LABELS: Record<string, string> = {
  slip_verify_recovery_failed: 'ยืนยันสลิปล้มเหลว',
  admin_verify_recovery_failed: 'ยืนยันโดยแอดมินล้มเหลว',
  admin_resume_recovery_failed: 'ส่งมอบซ้ำล้มเหลว',
  webhook_recovery_failed: 'เว็บฮุกล้มเหลว',
  webhook_amount_mismatch: 'ยอดจากเว็บฮุกไม่ตรงกับออเดอร์',
  slip_seen_unconfirmed: 'สลิปเคยถูกตรวจแต่ยังยืนยันไม่ได้',
  slip_verified_unrecorded: 'ตรวจสลิปผ่านแต่ระบบไม่ได้บันทึก',
  slip_confirm_unresolved_unique: 'ยืนยันสลิปชนข้อจำกัดที่ไม่ทราบที่มา',
  unknown: 'ไม่ทราบสาเหตุ',
};

function ReconciliationCategory({
  title,
  body,
  href,
  action,
}: {
  title: string;
  body: string;
  href: string;
  action: string;
}): React.JSX.Element {
  return (
    <div className="rounded-[8px] border border-line-subtle bg-surface-base px-3 py-2">
      <dt className="font-semibold text-fg">{title}</dt>
      <dd className="mt-0.5 leading-relaxed text-fg-muted">{body}</dd>
      <dd className="mt-1">
        <a href={href} className="text-xs font-semibold text-fg-brand hover:underline">
          {action} →
        </a>
      </dd>
    </div>
  );
}

export default function AdminReconciliationPage(): React.JSX.Element {
  const [data, setData] = useState<QueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [draining, setDraining] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await adminJson<QueueResponse>('/api/v1/admin/reconciliation?page=1');
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดคิวงานไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rerun = async (orderId: string) => {
    setBusyOrder(orderId);
    setNotice('');
    try {
      const result = await adminJson<{
        status: string;
        resumed?: boolean;
        codesDelivered?: number;
        message?: string;
      }>(`/api/v1/admin/reconciliation/${orderId}/rerun-fulfilment`, { method: 'POST' });
      if (result.status === 'completed') {
        setNotice(`ส่งมอบสำเร็จ — โค้ด ${result.codesDelivered ?? 0} ชิ้น`);
      } else {
        setNotice(result.message ?? `สถานะปัจจุบัน: ${result.status}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'RERUN_FAILED';
      if (msg === 'ALREADY_SETTLED' || msg === 'ALREADY_CLAIMED') {
        setNotice('ออเดอร์นี้ถูกดำเนินการแล้วจากทางอื่น — กำลังรีเฟรชคิวงาน');
      } else if (msg === 'RECONCILIATION_REQUIRED' || msg === 'RERUN_FAILED') {
        setError('ดำเนินการไม่สำเร็จ — รายการถูกบันทึกกลับเข้าคิวงานแล้ว แก้สาเหตุแล้วลองอีกครั้ง');
      } else {
        setError(`ดำเนินการไม่สำเร็จ: ${msg}`);
      }
    } finally {
      setBusyOrder(null);
      await load();
    }
  };

  const drain = async () => {
    setDraining(true);
    setNotice('');
    try {
      const result = await adminJson<{
        sent?: number;
        failed?: number;
        failedRemaining?: number;
      }>('/api/v1/internal/email-outbox/drain?limit=25', { method: 'POST' });
      setNotice(
        `ส่งเมลสำเร็จ ${result.sent ?? 0} ฉบับ ล้มเหลว ${result.failed ?? 0} ฉบับ (ค้าง ${result.failedRemaining ?? 0})`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ส่งเมลซ้ำไม่สำเร็จ');
    } finally {
      setDraining(false);
    }
  };

  const payments = data?.payments ?? [];
  const deadLetters = data?.deadLetters ?? [];
  const gaps = data?.webhookGaps ?? [];
  const openPayments = payments.filter((p) => !p.resolved);

  /** Shared state row: the queue's own loading/failed read never reads as empty. */
  const stateRow = (colSpan: number): React.JSX.Element | null => {
    if (loading) return <TableRowState colSpan={colSpan} kind="loading" />;
    if (error) {
      return (
        <TableRowState
          colSpan={colSpan}
          kind="error"
          title="โหลดคิวงานไม่สำเร็จ"
          detail="การเชื่อมต่อหรือสิทธิ์อาจมีปัญหา — ลองโหลดใหม่"
          onRetry={() => void load()}
        />
      );
    }
    if (!data) return <TableRowState colSpan={colSpan} kind="not-loaded" />;
    return null;
  };

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'Reconciliation' }]}>
      <div className="space-y-6">
        <ListHeader
          title="Reconciliation"
          description="รายการที่ต้องการการดำเนินการจากทีมงาน — เงินเข้าแล้วแต่ส่งมอบ/ส่งเมลยังไม่เสร็จ"
          actions={
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-line-subtle px-4 py-2 text-sm text-fg-secondary hover:bg-surface disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={loading ? 'animate-spin' : undefined}
                aria-hidden="true"
              />
              รีเฟรช
            </button>
          }
        />

        {error && <StatusBanner tone="error" title={error} onDismiss={() => setError('')} />}
        {notice && !error && (
          <StatusBanner tone="success" title={notice} onDismiss={() => setNotice('')} />
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <SummaryTile
            label="การชำระเงินค้างยืนยัน"
            value={openPayments.length}
            tone={openPayments.length > 0 ? 'attention' : 'neutral'}
            hint={loading ? 'กำลังโหลด…' : undefined}
          />
          <SummaryTile
            label="อีเมลส่งไม่สำเร็จถาวร"
            value={deadLetters.length}
            tone={deadLetters.length > 0 ? 'attention' : 'neutral'}
          />
          <SummaryTile label="เว็บฮุกค้าง (เงินเข้า-ออเดอร์ค้าง)" value={gaps.length} />
        </div>

        {/* Phase 05: the same queue, with its categories explained. Every link
            opens the capability that already owns that work; nothing here
            performs a new financial operation. */}
        <section
          aria-labelledby="reconciliation-categories"
          className="rounded-[12px] border border-line-subtle bg-surface p-4"
        >
          <h2 id="reconciliation-categories" className="text-lg font-semibold text-fg">
            ประเภทรายการและความหมาย
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            ระบบแยก “รอตรวจ” ออกจาก “ตรวจแล้ว” และ “เงินเข้าแต่ยังส่งมอบไม่ครบ” — สถานะหนึ่งไม่แทนอีกสถานะหนึ่ง
          </p>
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <ReconciliationCategory
              title="ชำระเงินแล้ว รอตรวจสอบ"
              body="ลูกค้าส่งสลิปแล้ว ยังไม่มีผลยืนยัน — เงินยังไม่ถูกนับเป็นรายได้หรือเงินเข้า"
              href="/management/orders?queue=slip"
              action="เปิดคิวรอตรวจสลิป"
            />
            <ReconciliationCategory
              title="ชำระเงินที่ตรวจสอบแล้ว"
              body="ผู้ให้บริการหรือการตรวจสลิปยืนยันแล้ว — นับเป็นเงินเข้า แต่ยังต้องส่งมอบ"
              href="/management/orders?queue=ready"
              action="เปิดคิวพร้อมส่ง"
            />
            <ReconciliationCategory
              title="รายการเก่าที่ยังไม่มีหลักฐาน"
              body="รับรู้รายได้แต่ไม่มี PaymentAttempt หรือมีแต่อ้างอิงที่พนักงานพิมพ์เอง — ต้องตรวจหลักฐานภายนอก"
              href="/management/finance"
              action="ดูรายการและที่มาของค่า"
            />
            <ReconciliationCategory
              title="เงินเข้าแล้วแต่การส่งมอบไม่สมบูรณ์"
              body="ชำระแล้วแต่ของไม่พอหรือส่งโค้ดไม่สำเร็จ — เงินเข้าแล้ว งานยังค้าง"
              href="/management/orders?queue=blocked"
              action="เปิดคิวที่รอของ"
            />
            <ReconciliationCategory
              title="คืนเงินเป็นเครดิต"
              body="เงินไหลกลับเข้ากระเป๋าลูกค้า ไม่ใช่เงินเข้าใหม่ และไม่ใช่รายได้ของร้าน"
              href="/management/topups?type=credit"
              action="ดูประวัติการเดินเงิน"
            />
            <ReconciliationCategory
              title="การส่งมอบล้มเหลว / อีเมลส่งไม่สำเร็จ"
              body="รายการในตารางด้านล่าง — กดส่งมอบอีกครั้งหรือส่งอีเมลใหม่ได้เมื่อแก้สาเหตุแล้ว"
              href="#reconciliation-dead-letters"
              action="ไปที่ตารางอีเมล"
            />
          </dl>
          <p className="mt-2 text-[11px] text-fg-placeholder">
            หน้านี้ไม่มีการกระทบยอดธนาคารอัตโนมัติและไม่มีการปิดยอดรายวัน เพราะ backend ยังไม่มีความสามารถนั้น
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-fg">การชำระเงินที่ต้องดำเนินการ</h2>
          <DataTable
            label="การชำระเงินที่ต้องดำเนินการ"
            minWidth={960}
            columns={[
              { key: 'date', label: 'วันที่', width: 150 },
              { key: 'order', label: 'ออเดอร์', width: 108 },
              { key: 'status', label: 'สถานะ', width: 130 },
              { key: 'trigger', label: 'สาเหตุ', width: 220 },
              { key: 'error', label: 'ข้อผิดพลาด' },
              { key: 'actions', label: 'การดำเนินการ', align: 'right', width: 150 },
            ]}
          >
            <tbody>
              {stateRow(6) ??
                (payments.length === 0 ? (
                  <TableRowState
                    colSpan={6}
                    kind="empty"
                    title="ไม่มีรายการค้าง — ทุกการชำระเงินถูกส่งมอบแล้ว"
                  />
                ) : (
                  payments.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-line-subtle last:border-0 hover:bg-surface-elevated"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-muted">
                        {new Date(row.createdAt).toLocaleString('th-TH')}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-fg-muted">
                        {row.orderId.slice(0, 8)}…
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                            row.resolved
                              ? 'bg-surface-sunken text-fg-muted'
                              : 'bg-coral-500/15 text-fg-error',
                          )}
                        >
                          {STATUS_LABELS[row.orderStatus] ?? row.orderStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-fg-secondary">
                        {TRIGGER_LABELS[row.trigger] ?? row.trigger}
                      </td>
                      <td
                        className="max-w-[240px] truncate px-4 py-3 text-xs text-fg-muted"
                        title={row.recoveryError || undefined}
                      >
                        {row.recoveryError || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.resolved ? (
                          <span className="text-xs text-fg-muted">เสร็จสิ้นแล้ว</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void rerun(row.orderId)}
                            disabled={busyOrder === row.orderId}
                            className="rounded-lg bg-peach-500 px-3 py-1.5 text-xs font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
                          >
                            {busyOrder === row.orderId ? 'กำลังส่งมอบ...' : 'ส่งมอบอีกครั้ง'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ))}
            </tbody>
          </DataTable>
        </section>

        <section id="reconciliation-dead-letters" className="space-y-3">
          <ListToolbar label="อีเมลส่งไม่สำเร็จถาวร">
            <ListToolbarGroup grow>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-fg">
                <MailWarning size={18} aria-hidden="true" /> อีเมลส่งไม่สำเร็จถาวร
              </h2>
            </ListToolbarGroup>
            <ListToolbarGroup>
              <button
                type="button"
                onClick={() => void drain()}
                disabled={draining}
                className="inline-flex items-center gap-2 rounded-lg border border-line-subtle px-4 py-2 text-sm text-fg-secondary hover:bg-surface disabled:opacity-50"
              >
                <Send size={14} aria-hidden="true" /> {draining ? 'กำลังส่ง...' : 'ส่งใหม่ทั้งหมด'}
              </button>
            </ListToolbarGroup>
          </ListToolbar>

          <DataTable
            label="อีเมลส่งไม่สำเร็จถาวร"
            minWidth={820}
            columns={[
              { key: 'to', label: 'ผู้รับ', width: 220 },
              { key: 'template', label: 'ประเภท', width: 170 },
              { key: 'attempts', label: 'พยายามแล้ว', width: 110 },
              { key: 'error', label: 'ข้อผิดพลาดล่าสุด' },
              { key: 'updated', label: 'อัปเดตล่าสุด', width: 160 },
            ]}
          >
            <tbody>
              {stateRow(5) ??
                (deadLetters.length === 0 ? (
                  <TableRowState colSpan={5} kind="empty" title="ไม่มีอีเมลค้างส่ง" />
                ) : (
                  deadLetters.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-line-subtle last:border-0 hover:bg-surface-elevated"
                    >
                      <td className="break-all px-4 py-3 text-xs text-fg-secondary">
                        {row.toEmail}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-fg-muted">
                        {row.templateKey}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-fg-muted">
                        {row.attempts}
                      </td>
                      <td
                        className="max-w-[240px] truncate px-4 py-3 text-xs text-fg-muted"
                        title={row.lastError ?? undefined}
                      >
                        {row.lastError || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-muted">
                        {new Date(row.updatedAt).toLocaleString('th-TH')}
                      </td>
                    </tr>
                  ))
                ))}
            </tbody>
          </DataTable>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-fg">เงินเข้าแต่ออเดอร์ยังค้าง</h2>
          <DataTable
            label="เงินเข้าแต่ออเดอร์ยังค้าง"
            minWidth={820}
            columns={[
              { key: 'order', label: 'เลขออเดอร์', width: 160 },
              { key: 'customer', label: 'ลูกค้า', width: 220 },
              { key: 'total', label: 'ยอด (บาท)', align: 'right', width: 120 },
              { key: 'updated', label: 'อัปเดตล่าสุด', width: 160 },
              { key: 'actions', label: 'การดำเนินการ', align: 'right', width: 150 },
            ]}
          >
            <tbody>
              {stateRow(5) ??
                (gaps.length === 0 ? (
                  <TableRowState colSpan={5} kind="empty" title="ไม่มีรายการค้าง" />
                ) : (
                  gaps.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-line-subtle last:border-0 hover:bg-surface-elevated"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-fg-muted">
                        {row.orderNumber}
                      </td>
                      <td className="break-all px-4 py-3 text-xs text-fg-secondary">
                        {row.customerEmail}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums text-fg-secondary">
                        {Number(row.totalAmountThb).toLocaleString('th-TH')}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-muted">
                        {new Date(row.updatedAt).toLocaleString('th-TH')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void rerun(row.id)}
                          disabled={busyOrder === row.id}
                          className="rounded-lg bg-peach-500 px-3 py-1.5 text-xs font-medium text-fg hover:bg-peach-400 disabled:opacity-50"
                        >
                          {busyOrder === row.id ? 'กำลังส่งมอบ...' : 'ส่งมอบอีกครั้ง'}
                        </button>
                      </td>
                    </tr>
                  ))
                ))}
            </tbody>
          </DataTable>
        </section>

        {!loading && !error && data && (
          <p className="flex items-center gap-2 text-xs text-fg-muted">
            <AlertTriangle size={12} aria-hidden="true" />
            คิวงานทั้งหมด {data.total} รายการ · หน้านี้ {data.pageSize} แถว
          </p>
        )}
      </div>
    </AdminShell>
  );
}
