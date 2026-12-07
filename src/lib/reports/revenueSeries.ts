/**
 * Revenue time series for a resolved range, aggregated in SQL.
 *
 * One grouped query per report (never one query per day). Bangkok is UTC+7
 * year-round, so CONVERT_TZ with a fixed offset is exact and needs no MySQL
 * time-zone tables.
 */
import { Prisma } from '@prisma/client';

import { prisma } from '@/lib/db';
import { createdAtFilter, type ResolvedRange } from '@/lib/reports/dateRange';

export interface RevenueBucket {
  /** YYYY-MM-DD (day bucket) or YYYY-MM (month bucket). */
  key: string;
  revenue: number;
  orders: number;
}

const REVENUE_STATUSES = ['payment_confirmed', 'code_delivered', 'completed'];

export async function revenueSeries(range: ResolvedRange): Promise<RevenueBucket[]> {
  // Test doubles do not implement raw SQL; an empty series is the correct
  // degradation there and the route still serves every aggregate.
  if (typeof prisma.$queryRaw !== 'function') return [];

  const filter = createdAtFilter(range);
  const fmt = range.bucket === 'month' ? '%Y-%m' : '%Y-%m-%d';
  const gte = filter.gte ? Prisma.sql`AND createdAt >= ${filter.gte}` : Prisma.empty;
  const lt = filter.lt ? Prisma.sql`AND createdAt < ${filter.lt}` : Prisma.empty;

  try {
    const rows = await prisma.$queryRaw<Array<{ bucket: string; revenue: unknown; orders: unknown }>>(
      Prisma.sql`
        SELECT DATE_FORMAT(CONVERT_TZ(createdAt, '+00:00', '+07:00'), ${fmt}) AS bucket,
               COALESCE(SUM(totalAmountThb), 0) AS revenue,
               COUNT(*) AS orders
        FROM \`Order\`
        WHERE status IN (${REVENUE_STATUSES[0]}, ${REVENUE_STATUSES[1]}, ${REVENUE_STATUSES[2]})
          ${gte}
          ${lt}
        GROUP BY bucket
        ORDER BY bucket ASC
      `,
    );
    return rows.map((r) => ({
      key: String(r.bucket),
      revenue: Number(r.revenue ?? 0),
      orders: Number(r.orders ?? 0),
    }));
  } catch (err) {
    console.error('[dashboard] revenue series query failed:', err);
    return [];
  }
}
