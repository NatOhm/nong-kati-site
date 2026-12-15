'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Download, Loader2, RefreshCw, Search } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { StatusBanner } from '@/components/admin/OperationalSurface';
import {
  CountValue,
  MetricGrid,
  MetricTile,
  MoneyValue,
  PeriodTabs,
  ReportControls,
  ReportPageHeader,
} from '@/components/admin/ReportSurface';
import { adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { safeJson } from '@/lib/json';

/**
 * Per-dealer/member sales report (client ask: "สถิติตัวแทน/สมาชิกที่ซื้อสินค้า —
 * ดูได้ว่าสมาชิกคนไหนทำยอดขายได้เท่าไร"). Ranks every customer who has bought
 * (revenue-recognized orders) by spend, with profit where cost data exists.
 * Spec confirmed with the client: all customers, all-time + this-month toggle,
 * CSV export.
 *
 * T06 presentation: the period sits above the filters, money columns share one
 * right-aligned tabular formatter, and profit without cost data renders as
 * "ไม่มีข้อมูล" instead of a ฿0.00 that reads like a measured zero. The fetch,
 * the PII masking and the server-side export boundary are unchanged.
 */

interface Row {
  customerId: string;
  email: string;
  fullName: string | null;
  tier: string;
  walletBalanceThb: number;
  orders: number;
  units: number;
  spendThb: number;
  profitThb: number;
  profitCoveragePct: number;
}

interface Totals {
  orders: number;
  units: number;
  spendThb: number;
  profitThb: number;
}

const TIER_LABEL: Record<string, string> = {
  retail: 'ทั่วไป',
  member: 'สมาชิก',
  dealer: 'ตัวแทนจำหน่าย',
};

const PERIODS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'month', label: 'เดือนนี้' },
] as const;

export default function CustomerSalesReportPage(): React.JSX.Element {
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [period, setPeriod] = useState<'all' | 'month'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const load = useCallback(async (p: 'all' | 'month'): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch(`/api/v1/admin/reports/customer-sales?period=${p}`);
      if (!res.ok)
        throw new Error((await safeJson<{ error?: string }>(res)).error ?? `HTTP ${res.status}`);
      const data = (await res.json()) as { customers: Row[]; totals: Totals };
      setRows(data.customers);
      setTotals(data.totals);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดรายงานไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(period);
  }, [load, period]);

  const filtered = useMemo(
    () =>
      query.trim()
        ? rows.filter((r) =>
            `${r.fullName ?? ''} ${r.email}`.toLowerCase().includes(query.trim().toLowerCase()),
          )
        : rows,
    [rows, query],
  );

  /**
   * CSV export — server-side: the file is built (and PII-masked) by
   * /api/v1/admin/reports/customer-sales/export (reports:export). The
   * client never assembles customer data into a file itself, so a limited
   * role can only ever download the masked file the server produces.
   * 403 (no reports:export) gets a friendly inline explanation instead of
   * a raw error.
   */
  async function exportCsv(): Promise<void> {
    setExporting(true);
    setExportError(null);
    try {
      const res = await adminFetch(`/api/v1/admin/reports/customer-sales/export?period=${period}`);
      if (!res.ok) {
        if (res.status === 403) {
          setExportError(
            'บัญชีของคุณไม่มีสิทธิ์ส่งออกไฟล์ CSV (ต้องการสิทธิ์ reports:export) — ขอสิทธิ์จากผู้ดูแลระบบ หรือใช้ข้อมูลบนหน้านี้แทน',
          );
          return;
        }
        const data = await safeJson<{ error?: string }>(res);
        setExportError(data.error ? `ส่งออกไม่สำเร็จ: ${data.error}` : 'ส่งออกไม่สำเร็จ');
        return;
      }
      // Filename from Content-Disposition; fallback to the local convention.
      const disposition = res.headers.get('content-disposition') ?? '';
      const m = /filename="([^"]+)"/.exec(disposition);
      const filename =
        m?.[1] ??
        `customer-sales-${period === 'month' ? 'เดือนนี้' : 'ทั้งหมด'}-${new Date().toISOString().slice(0, 10)}.csv`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ — ส่งออกไม่สำเร็จ');
    } finally {
      setExporting(false);
    }
  }

  return (
    <AdminShell
      staffRole="super_admin"
      breadcrumbs={[{ label: 'รายงาน' }, { label: 'ยอดซื้อรายคน' }]}
    >
      <div className="space-y-5">
        <ReportPageHeader
          title="ยอดซื้อรายคน (ตัวแทน/สมาชิก)"
          description="จัดอันดับลูกค้าตามยอดที่ซื้อจากร้าน — นับเฉพาะออเดอร์ที่ชำระเงินแล้ว"
          actions={
            <>
              <Link
                href="/management/customers"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-subtle bg-surface px-3 py-2.5 text-sm font-semibold text-fg-secondary transition-colors hover:text-fg-brand"
              >
                ลูกค้า <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => void load(period)}
                className="shrink-0 rounded-lg bg-surface p-2.5 text-fg-muted shadow-clay-sm transition-colors hover:text-fg"
                aria-label="รีเฟรช"
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => void exportCsv()}
                disabled={exporting || rows.length === 0}
                className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-peach-500 px-4 py-2.5 text-sm font-semibold text-fg shadow-clay-sm transition-colors hover:bg-peach-400 disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Download size={16} aria-hidden="true" />
                )}
                {exporting ? 'กำลังส่งออก…' : 'CSV'}
              </button>
            </>
          }
        />

        <ReportControls label="ช่วงเวลารายงาน">
          <PeriodTabs
            value={period}
            options={PERIODS}
            onChange={(next) => setPeriod(next)}
            disabled={loading}
          />
          <span className="text-xs text-fg-muted">ทั้งหมด = ทุกออเดอร์ · เดือนนี้ = ตั้งแต่ต้นเดือน</span>
        </ReportControls>

        {totals && !loading && (
          <MetricGrid columns={4}>
            <MetricTile
              label="ยอดรวม"
              tone="positive"
              value={<MoneyValue amount={totals.spendThb} tone="positive" />}
            />
            <MetricTile
              label="กำไร (เฉพาะที่มีต้นทุน)"
              value={<MoneyValue amount={totals.profitThb} />}
              hint="ไม่รวมรายการที่ยังไม่มีข้อมูลต้นทุน"
            />
            <MetricTile label="ออเดอร์" value={<CountValue value={totals.orders} />} />
            <MetricTile label="ชิ้น" value={<CountValue value={totals.units} />} />
          </MetricGrid>
        )}

        {error && (
          <StatusBanner tone="error" title={error} onRetry={() => void load(period)} />
        )}

        {exportError && <StatusBanner tone="error" title={exportError} />}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-placeholder"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อหรืออีเมล…"
              aria-label="ค้นหาลูกค้า"
              className="w-full rounded-lg border border-line bg-surface py-2.5 pl-10 pr-4 text-sm text-fg placeholder:text-fg-placeholder focus:border-peach-400"
            />
          </div>
          <p className="text-xs tabular-nums text-fg-muted">
            แสดง {filtered.length.toLocaleString('th-TH')} / {rows.length.toLocaleString('th-TH')}{' '}
            ราย
          </p>
        </div>

        <DataTable
          label="ยอดซื้อรายคน"
          minWidth={880}
          density="comfortable"
          columns={[
            { key: 'rank', label: '#', width: 56, align: 'right' },
            { key: 'customer', label: 'ลูกค้า' },
            { key: 'tier', label: 'ระดับ' },
            { key: 'orders', label: 'ออเดอร์', align: 'right', width: 100 },
            { key: 'units', label: 'ชิ้น', align: 'right', width: 90 },
            { key: 'spend', label: 'ยอดซื้อ', align: 'right', width: 150 },
            { key: 'profit', label: 'กำไร', align: 'right', width: 160 },
            { key: 'wallet', label: 'วอลเล็ต', align: 'right', width: 140 },
          ]}
        >
          <tbody>
            {loading ? (
              <TableRowState colSpan={8} kind="loading" />
            ) : filtered.length === 0 ? (
              <TableRowState
                colSpan={8}
                kind="empty"
                title={rows.length === 0 ? 'ยังไม่มีข้อมูล' : 'ไม่พบลูกค้าที่ค้นหา'}
                detail={
                  rows.length === 0
                    ? 'รายงานจะแสดงเมื่อมีออเดอร์ที่ชำระเงินแล้วจากลูกค้าที่ลงทะเบียน'
                    : 'ลองแก้คำค้นหาหรือล้างช่องค้นหา'
                }
              />
            ) : (
              filtered.map((r, i) => (
                <tr
                  key={r.customerId}
                  className="border-b border-line-subtle last:border-0 hover:bg-surface-sunken"
                >
                  <td className="px-4 py-3 text-right text-xs tabular-nums text-fg-placeholder">
                    {i + 1}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-fg">{r.fullName || '—'}</p>
                    <p className="text-xs text-fg-muted">{r.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                        r.tier === 'dealer'
                          ? 'bg-jade-500/15 text-fg-success'
                          : r.tier === 'member'
                            ? 'bg-peach-500/15 text-fg-brand'
                            : 'bg-surface-sunken text-fg-muted',
                      )}
                    >
                      {TIER_LABEL[r.tier] ?? r.tier}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg-secondary">
                    {r.orders.toLocaleString('th-TH')}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg-secondary">
                    {r.units.toLocaleString('th-TH')}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <MoneyValue amount={r.spendThb} className="font-semibold" />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {r.profitCoveragePct === 0 ? (
                      <MoneyValue amount={null} />
                    ) : (
                      <>
                        <MoneyValue amount={r.profitThb} />
                        {r.profitCoveragePct < 100 && (
                          <span className="ml-1 text-xs tabular-nums text-fg-placeholder">
                            ({r.profitCoveragePct}%)
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <MoneyValue amount={r.walletBalanceThb} tone="muted" />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>

        <p className="text-xs text-fg-muted">
          กำไรจะแสดงเมื่อรายการนั้นมีข้อมูลต้นทุน — เครื่องหมาย — คือ “ยังไม่มีข้อมูลต้นทุน”
          ไม่ใช่กำไร 0 บาท
        </p>
      </div>
    </AdminShell>
  );
}
