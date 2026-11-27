'use client';

import { useState } from 'react';
import { Download, Filter, Search } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { ReportControls, ReportPageHeader } from '@/components/admin/ReportSurface';
import { adminJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';

/** Serialized AuditLogEntry as delivered by GET /api/v1/admin/audit-log. */
interface AuditLogRow {
  id: string;
  actorType: string;
  actorId: string;
  actorEmail: string;
  action: string;
  tableName: string;
  recordId: string;
  diff: { before: Record<string, unknown> | null; after: Record<string, unknown> | null } | null;
  ipAddress: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

const ACTION_LABELS: Record<string, string> = {
  resend_email: 'ส่งอีเมลอีกครั้ง',
  assign_code: 'กำหนดโค้ด',
  update_notes: 'อัปเดตหมายเหตุ',
  refund_issued: 'คืนเงิน',
  customer_blocked: 'บล็อคลูกค้า',
  customer_unblocked: 'ปลดบล็อค',
  staff_created: 'สร้างพนักงาน',
  role_change: 'เปลี่ยนบทบาท',
  staff_deactivated: 'ปิดใช้งานพนักงาน',
  staff_activated: 'เปิดใช้งานพนักงาน',
  order_created: 'สร้างคำสั่งซื้อ',
  payment_succeeded: 'ชำระเงินสำเร็จ',
  code_delivered: 'ส่งโค้ดสำเร็จ',
};

const ACTOR_TYPE_LABELS: Record<string, string> = {
  admin: 'Admin',
  customer: 'ลูกค้า',
  system: 'ระบบ',
};

const FILTER_INPUT =
  'w-full rounded-lg border border-line-subtle bg-surface px-2.5 py-2 text-sm text-fg-secondary placeholder:text-fg-placeholder focus:border-line-brand';

/**
 * Audit Log — read-only trail from GET /api/v1/admin/audit-log.
 *
 * T06 touched presentation only: the toolbar, table and pagination now use the
 * shared list/report primitives, and the action chips use semantic tones. The
 * known F1 defect — a failed search is caught into the same empty table as "no
 * results", with no error surfaced — is deliberately NOT fixed here; it belongs
 * to its own batch, and changing it would alter audit semantics.
 */
export default function AdminAuditPage(): React.JSX.Element {
  const [entries, setEntries] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // Filters
  const [actionFilter, setActionFilter] = useState('');
  const [tableFilter, setTableFilter] = useState('');
  const [actorTypeFilter, setActorTypeFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const pageSize = 20;

  const handleSearch = async (p: number = 1) => {
    setLoading(true);
    setPage(p);
    try {
      const qs = new URLSearchParams({ page: String(p), pageSize: String(pageSize) });
      if (actionFilter) qs.set('action', actionFilter);
      if (tableFilter) qs.set('tableName', tableFilter);
      if (actorTypeFilter) qs.set('actorType', actorTypeFilter);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      const result = await adminJson<{ entries: AuditLogRow[]; total: number }>(
        `/api/v1/admin/audit-log?${qs.toString()}`,
      );
      setEntries(result.entries);
      setTotal(result.total);
    } catch {
      // F1, preserved on purpose (see header comment): no error state here yet.
      setEntries([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    try {
      const qs = new URLSearchParams({ page: '1', pageSize: '100' });
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      const result = await adminJson<{ entries: AuditLogRow[]; total: number }>(
        `/api/v1/admin/audit-log?${qs.toString()}`,
      );
      const header = 'timestamp,actorType,actorEmail,action,tableName,recordId';
      const rows = result.entries.map((e) =>
        [e.createdAt, e.actorType, e.actorEmail, e.action, e.tableName, e.recordId]
          .map((v) => `"${String(v).replaceAll('"', '""')}"`)
          .join(','),
      );
      const csv = [header, ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Export is best-effort; the viewer itself remains usable.
    }
  };

  const totalPages = Math.ceil(total / pageSize);

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'Audit Log' }]}>
      <div className="space-y-5">
        <ReportPageHeader
          title="Audit Log"
          description="บันทึกการกระทำของผู้ดูแลและระบบ — อ่านย้อนหลังได้ตามช่วงวันที่และตาราง"
          actions={
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-2 rounded-lg border border-line-subtle bg-surface px-4 py-2 text-sm text-fg-secondary transition-colors hover:border-line-brand hover:text-fg"
            >
              <Download size={14} aria-hidden="true" /> ส่งออก CSV
            </button>
          }
        />

        {/* Filters: period first, then the narrowing fields. */}
        <section className="rounded-xl border border-line-subtle bg-surface p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-fg-secondary">
            <Filter size={14} aria-hidden="true" /> ตัวกรอง
          </div>
          <ReportControls label="ตัวกรองบันทึก">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="audit-action"
                className="mb-1 block text-xs text-fg-placeholder"
              >
                การกระทำ
              </label>
              <select
                id="audit-action"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className={FILTER_INPUT}
              >
                <option value="">ทั้งหมด</option>
                {Object.entries(ACTION_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="audit-table"
                className="mb-1 block text-xs text-fg-placeholder"
              >
                ตาราง
              </label>
              <input
                id="audit-table"
                type="text"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="store.orders"
                className={cn(FILTER_INPUT, 'font-mono')}
              />
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="audit-actor"
                className="mb-1 block text-xs text-fg-placeholder"
              >
                ผู้กระทำ
              </label>
              <select
                id="audit-actor"
                value={actorTypeFilter}
                onChange={(e) => setActorTypeFilter(e.target.value)}
                className={FILTER_INPUT}
              >
                <option value="">ทั้งหมด</option>
                <option value="admin">Admin</option>
                <option value="customer">ลูกค้า</option>
                <option value="system">ระบบ</option>
              </select>
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor="audit-from" className="mb-1 block text-xs text-fg-placeholder">
                จากวันที่
              </label>
              <input
                id="audit-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className={FILTER_INPUT}
              />
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor="audit-to" className="mb-1 block text-xs text-fg-placeholder">
                ถึงวันที่
              </label>
              <input
                id="audit-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className={FILTER_INPUT}
              />
            </div>
            <div className="self-end">
              <button
                type="button"
                onClick={() => handleSearch(1)}
                disabled={loading}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-peach-500 px-4 py-2 text-sm font-semibold text-fg transition-colors hover:bg-peach-400 disabled:opacity-50"
              >
                <Search size={14} aria-hidden="true" />
                {loading ? 'กำลังโหลด...' : 'ค้นหา'}
              </button>
            </div>
          </ReportControls>
        </section>

        <p className="text-sm tabular-nums text-fg-muted">พบ {total.toLocaleString('th-TH')} รายการ</p>

        <DataTable
          label="บันทึกการดูแลระบบ"
          minWidth={1040}
          columns={[
            { key: 'time', label: 'วันที่', width: 160 },
            { key: 'actor', label: 'ผู้กระทำ', width: 200 },
            { key: 'action', label: 'การกระทำ', width: 150 },
            { key: 'table', label: 'ตาราง', width: 160 },
            { key: 'record', label: 'Record ID', width: 120 },
            { key: 'detail', label: 'รายละเอียด', width: 180 },
            { key: 'ip', label: 'IP', width: 130 },
          ]}
        >
          <tbody>
            {loading ? (
              <TableRowState colSpan={7} kind="loading" />
            ) : entries.length === 0 ? (
              <TableRowState
                colSpan={7}
                kind="not-loaded"
                title='กด "ค้นหา" เพื่อแสดง Audit Log'
              />
            ) : (
              entries.map((entry) => (
                <tr
                  key={entry.id}
                  className="border-b border-line-subtle last:border-0 hover:bg-surface-sunken"
                >
                  <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-fg-placeholder">
                    {new Date(entry.createdAt).toLocaleString('th-TH')}
                  </td>
                  <td className="px-4 py-3">
                    <div className="max-w-[200px] truncate text-xs text-fg-secondary">
                      {entry.actorEmail}
                    </div>
                    <div className="text-[10px] text-fg-placeholder">
                      {ACTOR_TYPE_LABELS[entry.actorType] ?? entry.actorType}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium',
                        entry.action.includes('refund')
                          ? 'border-coral-300 bg-coral-500/10 text-fg-error'
                          : entry.action.includes('block')
                            ? 'border-peach-300 bg-peach-500/10 text-fg-brand'
                            : 'border-line-subtle bg-surface-sunken text-fg-muted',
                      )}
                    >
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-fg-placeholder">
                    {entry.tableName}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-fg-placeholder">
                    {entry.recordId.slice(0, 8)}...
                  </td>
                  <td className="px-4 py-3 text-xs text-fg-placeholder">
                    {entry.diff ? (
                      <span
                        className="inline-flex items-center gap-1"
                        title={`before: ${entry.diff.before ? 'มี' : 'ไม่มี'} · after: ${entry.diff.after ? 'มี' : 'ไม่มี'}`}
                      >
                        {entry.diff.before && (
                          <span className="font-mono text-fg-error">−</span>
                        )}
                        {entry.diff.after && (
                          <span className="font-mono text-fg-success">+</span>
                        )}
                        <span>เปลี่ยนแปลง</span>
                      </span>
                    ) : entry.metadata ? (
                      <span className="block max-w-[180px] truncate font-mono">
                        {JSON.stringify(entry.metadata)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-fg-placeholder">
                    {entry.ipAddress ?? '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handleSearch(page - 1)}
              disabled={page <= 1 || loading}
              className="rounded-lg border border-line-subtle px-3 py-1.5 text-sm text-fg-muted hover:bg-surface-elevated disabled:opacity-50"
            >
              ก่อนหน้า
            </button>
            <span className="text-sm tabular-nums text-fg-placeholder">
              หน้า {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => handleSearch(page + 1)}
              disabled={page >= totalPages || loading}
              className="rounded-lg border border-line-subtle px-3 py-1.5 text-sm text-fg-muted hover:bg-surface-elevated disabled:opacity-50"
            >
              ถัดไป
            </button>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
