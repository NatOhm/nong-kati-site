/**
 * Customer-sales report — shared aggregation, PII masking, and CSV writing.
 *
 * Single masking source: the JSON response
 * (/api/v1/admin/reports/customer-sales) and the server-side CSV export
 * (/api/v1/admin/reports/customer-sales/export) MUST run the exact same
 * rows through maskCustomerSalesRows() before serving — a role without
 * `customers:read:full` can never obtain raw identity data in either form.
 * (Regression coverage: tests/admin-pii-masking.test.ts asserts masked
 * emails in the JSON AND inside the downloaded CSV file itself.)
 *
 * CSV cells are additionally guarded against spreadsheet formula injection
 * (=, +, -, @, TAB, CR prefixes) because customer-controlled strings (names,
 * emails) land verbatim in a file staff will open in Excel/Sheets.
 */
import { prisma } from '@/lib/db';
import { bangkokMonthStart } from '@/lib/bangkokTime';

import { maskEmail } from '@/lib/rbac';

/** Orders that count as revenue (confirmed or fulfilled — never pending/failed). */
const REVENUE_STATUSES = ['payment_confirmed', 'code_delivered', 'completed'];

/** Aggregation output before permission-scoped shaping. */
export interface CustomerSalesRawRow {
  customerId: string;
  email: string;
  fullName: string | null;
  tier: string;
  walletBalanceThb: number;
  orders: number;
  units: number;
  spendThb: number;
  /** Ex-VAT net revenue for this customer's revenue-recognized items. */
  netRevenueExVatThb: number;
  /** Ex-VAT revenue on items that HAVE a recorded cost. */
  knownCostRevenueThb: number;
  /** Ex-VAT revenue on items whose cost is UNKNOWN (never counted as zero). */
  unknownCostRevenueThb: number;
  profitThb: number;
  profitCoveragePct: number;
}

/** API/CSV row after permission-scoped shaping (masked or full). */
export interface CustomerSalesRow {
  customerId: string;
  email: string;
  fullName?: string | null;
  tier: string;
  walletBalanceThb?: number;
  orders: number;
  units: number;
  spendThb: number;
  netRevenueExVatThb: number;
  knownCostRevenueThb: number;
  unknownCostRevenueThb: number;
  profitThb: number;
  profitCoveragePct: number;
}

/**
 * Per-customer purchase statistics over revenue-recognized orders.
 *
 * Gross profit = Σ(finalLineExVat − unitCostThb × qty). The cost is the
 * IMMUTABLE OrderItem.unitCostThb snapshot, never the variant's current
 * costThb — editing a cost today must not rewrite last month's profit.
 * Pre-release rows have unitCostThb NULL and are therefore UNKNOWN, not free:
 * their revenue is reported separately and excluded from profit and coverage.
 * Sorted by spend, descending.
 */
export async function aggregateCustomerSales(
  period: 'all' | 'month',
): Promise<CustomerSalesRawRow[]> {
  // Bangkok midnight — the cutoff follows the shop's day, not the host's.
  const since = bangkokMonthStart();

  const orders = await prisma.order.findMany({
    where: {
      status: { in: REVENUE_STATUSES },
      customerId: { not: null },
      ...(period === 'month' ? { createdAt: { gte: since } } : {}),
    },
    select: {
      items: {
        select: {
          quantity: true,
          lineTotalThb: true,
          finalLineExVat: true,
          unitCostThb: true,
        },
      },
      customer: {
        select: { id: true, email: true, fullName: true, tier: true, walletBalanceThb: true },
      },
    },
  });

  const byCustomer = new Map<string, CustomerSalesRawRow>();
  for (const o of orders) {
    const c = o.customer;
    if (!c) continue;
    let row = byCustomer.get(c.id);
    if (!row) {
      row = {
        customerId: c.id,
        email: c.email,
        fullName: c.fullName,
        tier: c.tier,
        walletBalanceThb: Number(c.walletBalanceThb),
        orders: 0,
        units: 0,
        spendThb: 0,
        netRevenueExVatThb: 0,
        knownCostRevenueThb: 0,
        unknownCostRevenueThb: 0,
        profitThb: 0,
        profitCoveragePct: 0,
      };
      byCustomer.set(c.id, row);
    }
    row.orders += 1;
    for (const item of o.items) {
      const qty = item.quantity;
      const line = Number(item.lineTotalThb);
      const exVat = Number(item.finalLineExVat ?? item.lineTotalThb);
      row.units += qty;
      row.spendThb += line;
      row.netRevenueExVatThb += exVat;
      if (item.unitCostThb != null) {
        row.knownCostRevenueThb += exVat;
        row.profitThb += exVat - Number(item.unitCostThb) * qty;
      } else {
        row.unknownCostRevenueThb += exVat;
      }
    }
  }

  return [...byCustomer.values()]
    .sort((a, b) => b.spendThb - a.spendThb)
    .map((r) => ({
      ...r,
      // Profit covers only costed items; pct relative to those items' ex-VAT
      // revenue. Items without a cost are excluded, never treated as free.
      profitCoveragePct:
        r.netRevenueExVatThb > 0
          ? Math.round((r.knownCostRevenueThb / r.netRevenueExVatThb) * 100)
          : 0,
    }));
}

/**
 * Permission-scoped shaping — THE one place identity is masked for this
 * report. Roles holding `customers:read:full` keep raw email + name +
 * wallet balance; everyone else gets masked email only (u***@domain), no
 * name, no wallet balance.
 */
export function maskCustomerSalesRows(
  rows: CustomerSalesRawRow[],
  canSeeFullPii: boolean,
): CustomerSalesRow[] {
  return rows.map((r) => ({
    customerId: r.customerId,
    email: canSeeFullPii ? r.email : maskEmail(r.email),
    ...(canSeeFullPii ? { fullName: r.fullName } : {}),
    tier: r.tier,
    ...(canSeeFullPii ? { walletBalanceThb: r.walletBalanceThb } : {}),
    orders: r.orders,
    units: r.units,
    spendThb: r.spendThb,
    netRevenueExVatThb: r.netRevenueExVatThb,
    knownCostRevenueThb: r.knownCostRevenueThb,
    unknownCostRevenueThb: r.unknownCostRevenueThb,
    profitThb: r.profitThb,
    profitCoveragePct: r.profitCoveragePct,
  }));
}

/**
 * True when a string would be interpreted as a formula by Excel/Sheets
 * (OWASP CSV injection). Customer emails/names must never start with these.
 */
export function isFormulaInjection(value: string): boolean {
  return /^[=+\-@\t\r]/.test(value);
}

/** One CSV cell: formula-neutralized + quote-escaped + always quoted. */
function csvCell(value: string | number): string {
  const raw = typeof value === 'number' ? String(value) : value;
  const guarded = isFormulaInjection(raw) ? `'${raw}` : raw;
  return `"${guarded.replaceAll('"', '""')}"`;
}

/**
 * Serialize shaped rows to a UTF-8-BOM CSV (BOM so Excel reads the Thai
 * headers correctly). Rows must already be shaped by maskCustomerSalesRows —
 * this function writes what it is given, nothing more.
 */
export function toCustomerSalesCsv(rows: CustomerSalesRow[]): string {
  const header = [
    'อีเมล',
    'ชื่อ',
    'ระดับ',
    'ออเดอร์',
    'ชิ้น',
    'ยอดซื้อ (บาท)',
    'รายได้สุทธิก่อน VAT (บาท)',
    'รายได้ที่ทราบต้นทุน (บาท)',
    'รายได้ที่ยังไม่ทราบต้นทุน (บาท)',
    'กำไรขั้นต้น (บาท)',
    'กำไรครอบคลุมข้อมูลต้นทุน (%)',
    'วอลเล็ต (บาท)',
  ];
  const lines = rows.map((r) =>
    [
      r.email,
      r.fullName ?? '',
      r.tier,
      r.orders,
      r.units,
      r.spendThb.toFixed(2),
      r.netRevenueExVatThb.toFixed(2),
      r.knownCostRevenueThb.toFixed(2),
      r.unknownCostRevenueThb.toFixed(2),
      r.profitThb.toFixed(2),
      r.profitCoveragePct,
      (r.walletBalanceThb ?? 0).toFixed(2),
    ]
      .map(csvCell)
      .join(','),
  );
  return '\uFEFF' + [header.map(csvCell).join(','), ...lines].join('\n');
}
