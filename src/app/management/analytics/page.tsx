'use client';

/**
 * Admin Analytics Dashboard — 11-admin.md §4-5, §9.
 * Live data from /api/v1/admin/dashboard (review 2026-09-26: the previous
 * page rendered synchronous mock figures — fabricated numbers that looked
 * authoritative). Explicit loading/error states; never falls back to sample
 * data on failure.
 *
 * T06 presentation: the same payload through the shared report primitives —
 * one money formatter (tabular, never wrapped), a 7-day revenue chart that is
 * contained on a 320px screen, and breakdown rows whose figures align with the
 * tiles above them. No metric was added, removed or re-derived.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, DollarSign, RefreshCw, ShoppingBag, TrendingUp, Users } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { StatusBanner } from '@/components/admin/OperationalSurface';
import {
  BarChart,
  BarList,
  BreakdownRow,
  ChartFrame,
  CountValue,
  MetricGrid,
  MetricTile,
  MoneyValue,
  ReportCard,
  ReportPageHeader,
} from '@/components/admin/ReportSurface';
import { adminJson } from '@/lib/adminSession';
import { formatThb } from '@/lib/pricing';
import { paymentMethodLabel } from '@/lib/paymentMethods';

type DashboardResponse = {
  sales: {
    monthOrders: number;
    monthRevenue: number;
    todayOrders: number;
    todayRevenue: number;
    pendingManualFulfilment: number;
    lowStockAlerts: number;
  };
  revenue: {
    grossRevenue: number;
    netRevenue: number;
    vatCollected: number;
    refundAmount: number;
    discountAmount: number;
    averageOrderValue: number;
    revenueByDay: { date: string; revenue: number; isToday: boolean }[];
    revenueByPaymentMethod: { method: string; count: number; total: number }[];
  };
  products: {
    topProducts: { productId: string; name: string; totalSold: number; totalRevenue: number }[];
  };
  customers: {
    totalCustomers: number;
    newCustomersThisMonth: number;
    averageOrdersPerCustomer: number;
    averageCustomerLifetimeValue: number;
    returningCustomerRate: number;
  };
};

export default function AdminAnalyticsPage(): React.JSX.Element {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminJson<DashboardResponse>('/api/v1/admin/dashboard', {
        cache: 'no-store',
      });
      setData(res);
    } catch {
      setError('โหลดข้อมูล analytics ไม่สำเร็จ — กดลองใหม่อีกครั้ง');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AdminShell staffRole="super_admin" breadcrumbs={[{ label: 'Analytics' }]}>
      <div className="space-y-5">
        <ReportPageHeader
          title="Analytics"
          description="ยอดขาย ลูกค้า และช่องทางชำระเงิน — ตัวเลขเดียวกันกับแดชบอร์ด"
          actions={
            <>
              <Link
                href="/management/finance"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-subtle bg-surface px-4 text-sm font-semibold text-fg-secondary transition-colors hover:text-fg-brand"
              >
                เปิดการเงิน <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-line-brand px-4 text-sm font-semibold text-fg-brand transition-colors hover:bg-peach-500/10 disabled:opacity-50"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
                รีเฟรช
              </button>
            </>
          }
        />

        {error && <StatusBanner tone="error" title={error} onRetry={() => void load()} />}

        {loading && !data && (
          <div className="space-y-4">
            <MetricGrid columns={4}>
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-[92px] animate-pulse rounded-xl border border-line-subtle bg-surface"
                />
              ))}
            </MetricGrid>
            <div className="h-40 animate-pulse rounded-xl border border-line-subtle bg-surface" />
          </div>
        )}

        {data && (
          <>
            {/* Sales overview */}
            <MetricGrid columns={4}>
              <MetricTile
                label="คำสั่งซื้อเดือนนี้"
                value={<CountValue value={data.sales.monthOrders} />}
                icon={<ShoppingBag size={13} aria-hidden="true" />}
                hint={`วันนี้ ${data.sales.todayOrders.toLocaleString('th-TH')} รายการ`}
              />
              <MetricTile
                label="รายได้รวมเดือนนี้ (ก่อน VAT)"
                tone="positive"
                value={<MoneyValue amount={data.sales.monthRevenue} tone="positive" />}
                icon={<DollarSign size={13} aria-hidden="true" />}
                hint={`วันนี้ ${formatThb(data.sales.todayRevenue)}`}
              />
              <MetricTile
                label="มูลค่าเฉลี่ยต่อออเดอร์"
                tone="brand"
                value={<MoneyValue amount={data.revenue.averageOrderValue} tone="brand" />}
                icon={<TrendingUp size={13} aria-hidden="true" />}
              />
              <MetricTile
                label="ลูกค้าทั้งหมด"
                value={<CountValue value={data.customers.totalCustomers} />}
                icon={<Users size={13} aria-hidden="true" />}
                hint={`ใหม่เดือนนี้ +${data.customers.newCustomersThisMonth.toLocaleString('th-TH')}`}
              />
            </MetricGrid>

            {/* 7-day revenue chart */}
            <ChartFrame
              title="รายได้ 7 วันล่าสุด"
              description="แท่งสีส้มคือวันนี้ — แกนเป็นวันที่ของเขตเวลาไทย"
              footnote="วันที่ไม่มีออเดอร์คือ 0 บาท (วัดแล้ว) ไม่ใช่ข้อมูลที่ขาดหาย"
            >
              <BarChart
                points={data.revenue.revenueByDay.map((d) => ({
                  label: d.date.slice(5),
                  value: d.revenue,
                  emphasis: d.isToday,
                }))}
                ariaLabel="รายได้ 7 วันล่าสุด"
              />
            </ChartFrame>

            <div className="grid gap-4 md:grid-cols-2">
              <ReportCard
                title="รายได้"
                description="เดือนปัจจุบัน · รวมก่อน VAT ถึงสุทธิ — รายได้สุทธิคือก่อน VAT หลังหักส่วนลดและคืนเงิน; เงินเติมกระเป๋าไม่นับเป็นรายได้"
              >
                <div className="space-y-3">
                  <BreakdownRow
                    label="รายได้รวม (ก่อน VAT)"
                    value={<MoneyValue amount={data.revenue.grossRevenue} />}
                  />
                  <BreakdownRow label="VAT ที่จัดเก็บ" value={<MoneyValue amount={data.revenue.vatCollected} />} />
                  <BreakdownRow
                    label="ส่วนลด"
                    tone="negative"
                    value={
                      <>
                        <span aria-hidden="true">-</span>
                        <MoneyValue amount={data.revenue.discountAmount} tone="negative" />
                      </>
                    }
                  />
                  <BreakdownRow
                    label="คืนเงิน"
                    tone="negative"
                    value={
                      <>
                        <span aria-hidden="true">-</span>
                        <MoneyValue amount={data.revenue.refundAmount} tone="negative" />
                      </>
                    }
                  />
                  <BreakdownRow
                    label="รายได้สุทธิ (ก่อน VAT)"
                    strong
                    divided
                    tone="positive"
                    value={<MoneyValue amount={data.revenue.netRevenue} tone="positive" />}
                  />
                </div>
              </ReportCard>

              <ReportCard title="ชำระเงินผ่าน" description="จำนวนออเดอร์และยอดรวมต่อช่องทาง">
                <BarList
                  ariaLabel="สัดส่วนช่องทางชำระเงิน"
                  format="money"
                  rows={data.revenue.revenueByPaymentMethod.map((method) => ({
                    key: method.method,
                    label: paymentMethodLabel(method.method),
                    value: method.total,
                    caption: `${method.count.toLocaleString('th-TH')} รายการ · ${formatThb(method.total)}`,
                  }))}
                />
              </ReportCard>
            </div>

            <ReportCard title="ลูกค้า" description="ช่วงเวลาเดียวกับตัวเลขด้านบน">
              <MetricGrid columns={4}>
                <MetricTile
                  label="ลูกค้าใหม่เดือนนี้"
                  value={<CountValue value={data.customers.newCustomersThisMonth} />}
                />
                <MetricTile
                  label="อัตราลูกค้ากลับมา"
                  value={<CountValue value={data.customers.returningCustomerRate} suffix="%" />}
                />
                <MetricTile
                  label="คำสั่งซื้อเฉลี่ย/ลูกค้า"
                  value={<CountValue value={data.customers.averageOrdersPerCustomer} />}
                />
                <MetricTile
                  label="มูลค่าเฉลี่ย/ลูกค้า"
                  value={<MoneyValue amount={data.customers.averageCustomerLifetimeValue} />}
                />
              </MetricGrid>
            </ReportCard>

            <ReportCard title="สินค้ายอดนิยม" description="เรียงตามยอดขาย">
              <BarList
                ariaLabel="ยอดขายสินค้ายอดนิยม"
                format="money"
                rows={data.products.topProducts.map((product) => ({
                  key: product.productId,
                  label: product.name,
                  value: product.totalRevenue,
                  caption: `${product.totalSold.toLocaleString('th-TH')} ชิ้น · ${formatThb(product.totalRevenue)}`,
                }))}
              />
            </ReportCard>
          </>
        )}
      </div>
    </AdminShell>
  );
}
