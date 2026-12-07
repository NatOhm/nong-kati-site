/**
 * Shared Bangkok-time reporting ranges.
 *
 * Every admin financial surface (dashboard, analytics, reports) resolves its
 * window through THIS module, so "30 วันล่าสุด" means the same instants
 * everywhere. Thailand is UTC+7 year-round, so a fixed offset is exact — the
 * same reasoning as lib/bangkokTime.ts, whose day helpers this builds on.
 *
 * Ranges are half-open: `from` inclusive, `to` exclusive. That makes month and
 * year windows exact without a 23:59:59.999 fudge, and keeps "today" and
 * "yesterday" from overlapping at midnight.
 */

export type RangePreset =
  | 'today'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'prev_month'
  | 'year'
  | 'all'
  | 'custom';

export const RANGE_PRESETS: RangePreset[] = [
  'today',
  '7d',
  '30d',
  '90d',
  'month',
  'prev_month',
  'year',
  'all',
  'custom',
];

export interface ResolvedRange {
  preset: RangePreset;
  /** Inclusive start instant; null only for all-time. */
  from: Date | null;
  /** Exclusive end instant; null only for all-time. */
  to: Date | null;
  /** Thai label for the admin UI. */
  labelTh: string;
  /** YYYY-MM-DD (Bangkok) bounds for display/inputs. */
  fromDay: string | null;
  toDay: string | null;
  /** Chart bucket size: day for short ranges, month for year/all. */
  bucket: 'day' | 'month';
}

const OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

/** Bangkok calendar fields for an instant. */
export function bangkokParts(d: Date): { year: number; month: number; day: number } {
  const t = new Date(d.getTime() + OFFSET_MS);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth(), day: t.getUTCDate() };
}

/** Bangkok midnight for a calendar date. */
export function bangkokMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day) - OFFSET_MS);
}

/** YYYY-MM-DD in Bangkok time (for <input type="date"> values). */
export function bangkokDayString(d: Date): string {
  const p = bangkokParts(d);
  return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Parse YYYY-MM-DD as Bangkok midnight; null when malformed. */
export function parseBangkokDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const date = bangkokMidnight(year, month, day);
  // Reject rolled-over dates such as 2026-02-31.
  const p = bangkokParts(date);
  if (p.year !== year || p.month !== month || p.day !== day) return null;
  return date;
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

/**
 * Resolve a preset (or custom from/to) to an exact half-open range.
 * Invalid/custom-without-dates falls back to `today` rather than silently
 * widening to all-time — a report must never show more data than asked for.
 */
export function resolveRange(
  presetInput: string | null | undefined,
  fromInput?: string | null,
  toInput?: string | null,
  now: Date = new Date(),
): ResolvedRange {
  const preset = (RANGE_PRESETS as string[]).includes(presetInput ?? '')
    ? (presetInput as RangePreset)
    : 'today';

  const todayStart = bangkokDayStart(0, now);
  const p = bangkokParts(now);
  const monthStart = bangkokMidnight(p.year, p.month, 1);
  const prevMonthStart = bangkokMidnight(p.year, p.month - 1, 1);
  const yearStart = bangkokMidnight(p.year, 0, 1);

  const make = (
    from: Date | null,
    to: Date | null,
    labelTh: string,
    bucket: 'day' | 'month' = 'day',
  ): ResolvedRange => ({
    preset,
    from,
    to,
    labelTh,
    fromDay: from ? bangkokDayString(from) : null,
    toDay: to ? bangkokDayString(addDays(to, -1)) : null,
    bucket,
  });

  switch (preset) {
    case 'today':
      return make(todayStart, addDays(todayStart, 1), 'วันนี้');
    case '7d':
      return make(bangkokDayStart(6, now), addDays(todayStart, 1), '7 วันล่าสุด');
    case '30d':
      return make(bangkokDayStart(29, now), addDays(todayStart, 1), '30 วันล่าสุด');
    case '90d':
      return make(bangkokDayStart(89, now), addDays(todayStart, 1), '90 วันล่าสุด');
    case 'month':
      return make(monthStart, bangkokMidnight(p.year, p.month + 1, 1), 'เดือนนี้');
    case 'prev_month':
      return make(
        prevMonthStart,
        monthStart,
        `เดือนก่อน (${new Date(Date.UTC(p.year, p.month - 1, 1)).toLocaleDateString('th-TH', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })})`,
      );
    case 'year':
      return make(yearStart, bangkokMidnight(p.year + 1, 0, 1), 'ปีนี้', 'month');
    case 'all':
      return make(null, null, 'ทั้งหมด', 'month');
    case 'custom': {
      const from = parseBangkokDay(fromInput);
      const toDay = parseBangkokDay(toInput);
      if (!from || !toDay) return make(todayStart, addDays(todayStart, 1), 'วันนี้');
      // `to` is inclusive in the UI, exclusive internally.
      const toExclusive = addDays(toDay, 1);
      if (toExclusive.getTime() <= from.getTime()) {
        return make(from, addDays(from, 1), 'กำหนดเอง');
      }
      return make(
        from,
        toExclusive,
        `${bangkokDayString(from)} – ${bangkokDayString(toDay)}`,
        from.getTime() + 90 * DAY_MS < toExclusive.getTime() ? 'month' : 'day',
      );
    }
  }
}

/** Prisma `createdAt` filter for a range ({} for all-time). */
export function createdAtFilter(range: ResolvedRange): { gte?: Date; lt?: Date } {
  if (!range.from && !range.to) return {};
  return {
    ...(range.from ? { gte: range.from } : {}),
    ...(range.to ? { lt: range.to } : {}),
  };
}

/** Midnight of the current Bangkok day, `offsetDays` days earlier. */
export function bangkokDayStart(offsetDays = 0, now: Date = new Date()): Date {
  const p = bangkokParts(now);
  const start = bangkokMidnight(p.year, p.month, p.day);
  return addDays(start, -offsetDays);
}
