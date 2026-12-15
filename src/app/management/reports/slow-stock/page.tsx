'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Download, Loader2, RefreshCw, Save, Search } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable, TableRowState } from '@/components/admin/DataTable';
import { StatusBanner } from '@/components/admin/OperationalSurface';
import {
  CountValue,
  MetricGrid,
  MetricTile,
  MoneyValue,
  ReportCard,
  ReportControls,
  ReportPageHeader,
} from '@/components/admin/ReportSurface';
import { adminFetch } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';

/**
 * Slow-moving stock report (client ask #15: "รายงานสต๊อก — ขายดี และสินค้าค้างสต๊อก").
 * Variants with stock on hand that haven't sold in N days — never-sold first,
 * then most days since last sale, then most capital stuck. The N-days threshold
 * is admin-configurable and persisted in SiteSetting ('slow_stock').
 *
 * T06 presentation: the threshold reads as the report's parameter (above the
 * search), never-sold rows carry their own label rather than an infinity sign
 * alone, and a variant without cost data shows "ไม่มีข้อมูล" instead of ฿0.00.
 * The computation, the ordering and the PUT body are unchanged.
 */

interface Row {
  variantId: string;
  productName: string;
  productSlug: string;
  sku: string | null;
  label: string;
  stock: number;
  costThb: number | null;
  priceThb: number;
  stockValueThb: number | null;
  lastSaleAt: string | null;
  daysSinceLastSale: number | null;
  neverSold: boolean;
}

interface Totals {
  variants: number;
  units: number;
  stockValueThb: number;
  neverSoldCount: number;
}

function formatDaysAgo(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

export default function SlowStockReportPage(): React.JSX.Element {
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [daysInput, setDaysInput] = useState('');
  const [savingDays, setSavingDays] = useState(false);
  const [daysMsg, setDaysMsg] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch('/api/v1/admin/reports/slow-stock');
      if (!res.ok)
        throw new Error((await safeJson<{ error?: string }>(res)).error ?? `HTTP ${res.status}`);
      const data = (await res.json()) as { days: number; rows: Row[]; totals: Totals };
      setRows(data.rows);
      setTotals(data.totals);
      setDays(data.days);
      setDaysInput(String(data.days));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดรายงานไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveDays = useCallback(async (): Promise<void> => {
    const n = Number(daysInput);
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      setDaysMsg('กรุณาใส่ตัวเลข 1–365');
      return;
    }
    setSavingDays(true);
    setDaysMsg(null);
    try {
      const res = await adminFetch('/api/v1/admin/reports/slow-stock', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: n }),
      });
      if (!res.ok)
        throw new Error((await safeJson<{ error?: string }>(res)).error ?? `HTTP ${res.status}`);
      await load();
      setDaysMsg('บันทึกแล้ว');
    } catch (e) {
      setDaysMsg(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSavingDays(false);
    }
  }, [daysInput, load]);

  const filtered = useMemo(
    () =>
      query.trim()
        ? rows.filter((r) =>
            `${r.productName} ${r.label} ${r.sku ?? ''}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
          )
        : rows,
    [rows, query],
  );

  function exportCsv(): void {
    const header = [
      'สินค้า',
      'ตัวเลือก',
      'SKU',
      'สต๊อกคงเหลือ',
      'มูลค่าสต๊อก (ต้นทุน)',
      'ขายล่าสุด',
      'ไม่ได้ขาย (วัน)',
      'ราคาขาย',
    ];
    const lines = filtered.map((r) =>
      [
        r.productName,
        r.label,
        r.sku ?? '',
        r.stock,
        r.stockValueThb?.toFixed(2) ?? '',
        r.lastSaleAt ? new Date(r.lastSaleAt).toISOString().slice(0, 10) : 'ไม่เคยขาย',
        r.neverSold ? 'ไม่เคยขาย' : String(r.daysSinceLastSale),
        r.priceThb.toFixed(2),
      ]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(','),
    );
    const csv = '\uFEFF' + [header.join(','), ...lines].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `slow-stock-${days ?? 30}วัน-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell
      staffRole="super_admin"
      breadcrumbs={[{ label: 'รายงาน' }, { label: 'สินค้าค้างสต๊อก' }]}
    >
      <div className="space-y-5">
        <ReportPageHeader
          title="สินค้าค้างสต๊อก (ขายไม่เดิน)"
          description={`สินค้าที่มีสต๊อกแต่ไม่ได้ขายใน ${days ?? '…'} วันล่าสุด — เรียงจากไม่เคยขายเลยก่อน แล้วตามด้วยสินค้าที่ค้างนานที่สุด`}
          actions={
            <>
              <Link
                href="/management/inventory"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-subtle bg-surface px-3 py-2.5 text-sm font-semibold text-fg-secondary transition-colors hover:text-fg-brand"
              >
                คลังสินค้า <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => void load()}
                className="shrink-0 rounded-lg bg-surface p-2.5 text-fg-muted shadow-clay-sm transition-colors hover:text-fg"
                aria-label="รีเฟรช"
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={exportCsv}
                disabled={filtered.length === 0}
                className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-peach-500 px-4 py-2.5 text-sm font-semibold text-fg shadow-clay-sm transition-colors hover:bg-peach-400 disabled:opacity-50"
              >
                <Download size={16} aria-hidden="true" />
                CSV
              </button>
            </>
          }
        />

        {/* Reporting parameter: the threshold that defines "slow", above the search. */}
        <ReportControls label="เกณฑ์รายงาน">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-subtle bg-surface px-3 py-2">
            <label htmlFor="days-threshold" className="whitespace-nowrap text-sm text-fg-muted">
              ไม่ได้ขายภายใน
            </label>
            <input
              id="days-threshold"
              type="number"
              min={1}
              max={365}
              value={daysInput}
              onChange={(e) => {
                setDaysInput(e.target.value);
                setDaysMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void saveDays();
              }}
              className="w-16 rounded-lg border border-line bg-surface-base px-2 py-1 text-center text-sm font-semibold tabular-nums text-fg focus:border-peach-400"
            />
            <span className="whitespace-nowrap text-sm text-fg-muted">วัน</span>
            <button
              type="button"
              onClick={() => void saveDays()}
              disabled={savingDays || daysInput === String(days)}
              className="rounded-lg bg-peach-500 p-1.5 text-fg shadow-clay-sm transition-colors hover:bg-peach-400 disabled:opacity-40"
              aria-label="บันทึกจำนวนวัน"
            >
              {savingDays ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Save size={14} aria-hidden="true" />
              )}
            </button>
            <span className="text-xs text-fg-placeholder">บันทึกแล้วมีผลกับรายงานนี้ทันที</span>
          </div>
        </ReportControls>

        {daysMsg && (
          <StatusBanner
            tone={daysMsg === 'บันทึกแล้ว' ? 'success' : 'error'}
            title={daysMsg}
            {...(daysMsg === 'บันทึกแล้ว'
              ? {}
              : { onRetry: () => void saveDays(), retryLabel: 'ลองบันทึกอีกครั้ง' })}
          />
        )}

        {error && <StatusBanner tone="error" title={error} onRetry={() => void load()} />}

        {totals && !loading && (
          <MetricGrid columns={4}>
            <MetricTile label="รายการค้างสต๊อก" value={<CountValue value={totals.variants} />} />
            <MetricTile label="หน่วยค้างขาย" value={<CountValue value={totals.units} />} />
            <MetricTile
              label="มูลค่าสต๊อก (ต้นทุน)"
              value={<MoneyValue amount={totals.stockValueThb} />}
              hint="รวมเฉพาะรายการที่มีข้อมูลต้นทุน"
            />
            <MetricTile
              label="ไม่เคยขายเลย"
              tone={totals.neverSoldCount > 0 ? 'warning' : 'neutral'}
              value={<CountValue value={totals.neverSoldCount} />}
              hint="ไม่มีประวัติการขายตั้งแต่ลงสินค้า"
            />
          </MetricGrid>
        )}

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
              placeholder="ค้นหาชื่อสินค้า ตัวเลือก หรือ SKU…"
              aria-label="ค้นหาสินค้า"
              className="w-full rounded-lg border border-line bg-surface py-2.5 pl-10 pr-4 text-sm text-fg placeholder:text-fg-placeholder focus:border-peach-400"
            />
          </div>
          <p className="text-xs tabular-nums text-fg-muted">
            แสดง {filtered.length.toLocaleString('th-TH')} / {rows.length.toLocaleString('th-TH')}{' '}
            รายการ
          </p>
        </div>

        {!loading && !error && rows.length === 0 ? (
          <ReportCard>
            <p className="py-6 text-center text-sm text-fg-placeholder">
              {`ไม่มีสินค้าค้างสต๊อก — ทุกสินค้าที่มีสต๊อกขายได้ภายใน ${days ?? '…'} วันล่าสุด`}
            </p>
          </ReportCard>
        ) : (
          <DataTable
            label="สินค้าค้างสต๊อก"
            minWidth={820}
            columns={[
              { key: 'rank', label: '#', width: 56, align: 'right' },
              { key: 'product', label: 'สินค้า' },
              { key: 'stock', label: 'สต๊อกคงเหลือ', align: 'right', width: 130 },
              { key: 'value', label: 'มูลค่าสต๊อก', align: 'right', width: 150 },
              { key: 'last', label: 'ขายล่าสุด', width: 140 },
              { key: 'days', label: 'ไม่ได้ขาย', align: 'right', width: 130 },
            ]}
          >
            <tbody>
              {loading ? (
                <TableRowState colSpan={6} kind="loading" />
              ) : filtered.length === 0 ? (
                <TableRowState
                  colSpan={6}
                  kind="empty"
                  title="ไม่พบสินค้าที่ค้นหา"
                  detail="ลองแก้คำค้นหาหรือล้างช่องค้นหา"
                />
              ) : (
                filtered.map((r, i) => (
                  <tr
                    key={r.variantId}
                    className="border-b border-line-subtle last:border-0 hover:bg-surface-sunken"
                  >
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-fg-placeholder">
                      {i + 1}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-fg">{r.productName}</p>
                      <p className="text-xs text-fg-muted">
                        {r.label}
                        {r.sku && <span className="ml-2 font-mono">{r.sku}</span>}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <CountValue value={r.stock} className="font-semibold text-fg" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {/* No cost data = unavailable, not a zero-value stock. */}
                      <MoneyValue amount={r.stockValueThb} tone="muted" />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-fg-secondary">
                      {r.neverSold ? (
                        <span className="rounded-full border border-coral-300 bg-coral-500/10 px-2.5 py-0.5 text-xs font-semibold text-fg-error">
                          ไม่เคยขายเลย
                        </span>
                      ) : (
                        formatDaysAgo(r.lastSaleAt)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {r.neverSold ? (
                        <span className="text-xs font-semibold text-fg-warning">ไม่มีกำหนด</span>
                      ) : (
                        <span className="tabular-nums text-fg-secondary">
                          {r.daysSinceLastSale?.toLocaleString('th-TH')}{' '}
                          <span className="text-xs text-fg-placeholder">วัน</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </DataTable>
        )}

        <p className="text-xs text-fg-muted">
          มูลค่าสต๊อกคำนวณจากต้นทุนต่อหน่วย × จำนวนคงเหลือ — เครื่องหมาย — คือ
          “ยังไม่มีข้อมูลต้นทุน” ไม่ใช่มูลค่า 0 บาท
        </p>
      </div>
    </AdminShell>
  );
}
