'use client';

/**
 * Admin Reports Page — 11-admin.md §13.
 * Report catalogue with export functionality.
 *
 * T06 presentation: each report is a card that states, before it is clicked,
 * whether a file can be produced today and which detail page exists. The
 * supported exports are unchanged — customer sales and slow-moving stock read
 * their existing report APIs; every other report still says it is not open for
 * export instead of offering a button that cannot work.
 */

import { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Boxes,
  CreditCard,
  Download,
  FileText,
  Package,
  RotateCcw,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';

import { AdminShell } from '@/components/layout/AdminShell';
import { ReportCard, ReportPageHeader } from '@/components/admin/ReportSurface';
import { adminFetchJson } from '@/lib/adminSession';
import { cn } from '@/utils/cn';

interface ReportEntry {
  id: string;
  name: string;
  description: string;
  icon: typeof Wallet;
  /** Existing JSON report route; presence = CSV is supported today. */
  endpoint?: string;
  /** Existing detail page for the same report. */
  href?: string;
}

const REPORTS: ReportEntry[] = [
  {
    id: 'revenue',
    name: 'รายงานรายได้',
    description: 'รายได้รวม สุทธิ VAT คืนเงิน แยกตามวัน',
    icon: Wallet,
  },
  {
    id: 'products',
    name: 'รายงานสินค้า',
    description: 'สินค้าขายดี กำไรต่อสินค้า ยอดขายแยกตามหมวด',
    icon: Package,
  },
  {
    id: 'payments',
    name: 'รายงานการชำระเงิน',
    description: 'PromptPay vs บัตรเครดิต สำเร็จ vs ล้มเหลว',
    icon: CreditCard,
  },
  {
    id: 'inventory',
    name: 'รายงานคลังสินค้า',
    description: 'ระดับสต๊อก โค้ดคงเหลือ และสินค้าค้างสต๊อก',
    icon: Boxes,
    endpoint: '/api/v1/admin/reports/slow-stock',
    href: '/management/reports/slow-stock',
  },
  {
    id: 'refunds',
    name: 'รายงานการคืนเงิน',
    description: 'จำนวน ยอดรวม สาเหตุ แยกตามช่วงเวลา',
    icon: RotateCcw,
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

  // Review: real CSV export from the live report APIs (reports:read gated).
  const handleExport = async (reportId: string) => {
    const endpoint = REPORTS.find((report) => report.id === reportId)?.endpoint;
    if (!endpoint) {
      setExportError('รายงานนี้ยังไม่เปิดให้ส่งออก');
      return;
    }
    setExporting(reportId);
    setExportError(null);
    try {
      const res = await adminFetchJson(endpoint, 'GET', undefined);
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
      a.download = `${reportId}-${new Date().toISOString().slice(0, 10)}.csv`;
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
            const supported = Boolean(report.endpoint);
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
                footer={
                  supported ? (
                    'ดึงจากรายงานจริงของร้าน — ตัวเลขเดียวกับหน้า detail'
                  ) : (
                    'ยังไม่เปิดให้ส่งออกในรอบนี้ — หน้านี้จะบอกเมื่อเปิด'
                  )
                }
              >
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => void handleExport(report.id)}
                    disabled={!supported || exporting === report.id}
                    title={supported ? 'ส่งออก CSV' : 'ยังไม่รองรับการส่งออกสำหรับรายงานนี้'}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                      supported
                        ? 'border-line bg-surface text-fg-secondary hover:border-line-brand hover:text-fg-brand'
                        : 'cursor-not-allowed border-line-subtle text-fg-placeholder',
                      exporting === report.id && 'opacity-50',
                    )}
                  >
                    <Download size={12} aria-hidden="true" />
                    {exporting === report.id ? 'กำลังส่งออก…' : 'CSV'}
                  </button>
                  <button
                    type="button"
                    disabled
                    title="ยังไม่รองรับ — ใช้ CSV แทน"
                    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-line-subtle px-3 py-1.5 text-xs text-fg-placeholder opacity-60"
                  >
                    <FileText size={12} aria-hidden="true" /> PDF
                  </button>
                  {report.href && (
                    <Link
                      href={report.href}
                      className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-fg-brand hover:underline"
                    >
                      ดูรายละเอียด <ArrowUpRight size={12} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </ReportCard>
            );
          })}
        </div>
      </div>
    </AdminShell>
  );
}
