'use client';

/**
 * Admin Reports Page — working report catalogue only.
 *
 * The old Revenue, Products, Payments and Refunds cards had no implemented
 * report endpoint or detail page and showed disabled actions. They are hidden
 * from this launcher; Finance remains the reporting home for period figures.
 * Customer sales and slow-moving stock keep their real JSON/CSV exports.
 */

import { useState } from 'react';
import { AlertCircle, ArrowUpRight, Boxes, Download, Users } from 'lucide-react';
import Link from 'next/link';

import { AdminShell } from '@/components/layout/AdminShell';
import { ReportCard, ReportPageHeader } from '@/components/admin/ReportSurface';
import { adminFetchJson } from '@/lib/adminSession';

interface ReportEntry {
  id: string;
  name: string;
  description: string;
  icon: typeof Users;
  /** Existing JSON report route used for CSV export. */
  endpoint: string;
  /** Existing detail page for the same report. */
  href: string;
}

const REPORTS: ReportEntry[] = [
  {
    id: 'inventory',
    name: 'รายงานคลังสินค้า',
    description: 'ระดับสต๊อก โค้ดคงเหลือ และสินค้าค้างสต๊อก',
    icon: Boxes,
    endpoint: '/api/v1/admin/reports/slow-stock',
    href: '/management/reports/slow-stock',
  },
  {
    id: 'customers',
    name: 'รายงานลูกค้า',
    description: 'ลูกค้าใหม่ vs กลับมา ยอดซื้อเฉลี่ย CLV',
    icon: Users,
    endpoint: '/api/v1/admin/reports/customer-sales',
    href: '/management/reports/customer-sales',
  },
];

export default function AdminReportsPage(): React.JSX.Element {
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExport = async (report: ReportEntry) => {
    setExporting(report.id);
    setExportError(null);
    try {
      const res = await adminFetchJson(report.endpoint, 'GET', undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        rows?: Record<string, unknown>[];
        customers?: Record<string, unknown>[];
      };
      const rows = data.rows ?? data.customers ?? [];
      if (rows.length === 0) {
        setExportError('ไม่มีข้อมูลสำหรับส่งออก');
        return;
      }
      const headers = Object.keys(rows[0]!);
      const csv = [
        headers.join(','),
        ...rows.map((r) =>
          headers
            .map((h) => {
              const v = r[h];
              const s = v === null || v === undefined ? '' : String(v);
              return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
            })
            .join(','),
        ),
      ].join('\n');
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${report.id}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('ส่งออกไม่สำเร็จ — ลองใหม่อีกครั้ง');
    } finally {
      setExporting(null);
    }
  };

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'รายงาน' }]}>
      <div className="space-y-5">
        <ReportPageHeader
          title="รายงาน"
          description="ส่งออกข้อมูลจริงจากรายงานที่เปิดใช้งาน — รายงานละหนึ่งไฟล์ CSV"
        />

        <Link
          href="/management/finance"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-subtle bg-surface px-4 py-3 text-sm transition-colors hover:bg-surface-base"
        >
          <span>
            <span className="font-semibold text-fg">สรุปการเงินตามช่วงเวลา</span>
            <span className="ml-2 text-fg-muted">
              ดูยอดขาย เงินเข้า และกำไรพร้อมที่มาของตัวเลขที่หน้าต่อไป
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-fg-brand">
            เปิดการเงิน <ArrowUpRight size={12} aria-hidden="true" />
          </span>
        </Link>

        {exportError && (
          <div
            role="alert"
            className="border-error bg-error flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm text-fg-error"
          >
            <AlertCircle size={15} aria-hidden="true" /> {exportError}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {REPORTS.map((report) => {
            const Icon = report.icon;
            return (
              <ReportCard
                key={report.id}
                className="flex h-full flex-col"
                title={
                  <span className="flex items-center gap-2">
                    <Icon size={16} className="text-fg-muted" aria-hidden="true" />
                    {report.name}
                  </span>
                }
                description={report.description}
                footer="ดึงจากรายงานจริงของร้าน — ตัวเลขเดียวกับหน้า detail"
              >
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => void handleExport(report)}
                    disabled={exporting === report.id}
                    title="ส่งออก CSV"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand disabled:opacity-50"
                  >
                    <Download size={12} aria-hidden="true" />
                    {exporting === report.id ? 'กำลังส่งออก…' : 'CSV'}
                  </button>
                  <Link
                    href={report.href}
                    className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-fg-brand hover:underline"
                  >
                    ดูรายละเอียด <ArrowUpRight size={12} aria-hidden="true" />
                  </Link>
                </div>
              </ReportCard>
            );
          })}
        </div>
      </div>
    </AdminShell>
  );
}
