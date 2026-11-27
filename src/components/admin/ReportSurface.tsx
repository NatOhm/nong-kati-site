'use client';

import { cn } from '@/utils/cn';
import { formatThb } from '@/lib/pricing';

/**
 * T06 report & analytics presentation primitives.
 *
 * Dashboard, Analytics, the report catalogue, the two detail reports and the
 * Audit Log each rebuilt the same five decisions: where the reporting period
 * sits relative to the title, how a money figure is aligned and formatted, what
 * an *unavailable* figure looks like (it was printed as ฿0.00 next to a real
 * zero), how a chart is contained on a narrow screen, and which card owns a
 * table and its export. The copies drifted — the monthly summary wrapped its
 * currency values at 768, profit without cost data read as a true zero, and
 * two money columns used `font-mono` while the rest used tabular numerals.
 *
 * Presentation only: nothing here fetches, exports or decides permissions, and
 * no formatter rounds, rescales or re-derives a metric. The pages keep their
 * endpoints, their periods and their export boundaries.
 */

export function ReportPageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-fg">{title}</h1>
        {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * The reporting-period control. It sits on its own line under the title, so the
 * period is read before the filters that narrow it.
 */
export function ReportControls({
  children,
  label,
  className,
}: {
  children: React.ReactNode;
  label: string;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center', className)}
    >
      {children}
    </div>
  );
}

export interface PeriodOption<T extends string> {
  value: T;
  label: string;
}

/** Segmented reporting period; the selected segment is announced, not only coloured. */
export function PeriodTabs<T extends string>({
  value,
  options,
  onChange,
  label = 'ช่วงเวลารายงาน',
  disabled = false,
}: {
  value: T;
  options: readonly PeriodOption<T>[];
  onChange: (next: T) => void;
  label?: string;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 rounded-full border border-line-subtle bg-surface p-1"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors',
              active
                ? 'bg-peach-500 text-fg'
                : 'text-fg-muted hover:text-fg disabled:opacity-50',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const GRID: Record<number, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  // 4-up at ≥480px; two columns at 320 so a full currency string still fits.
  3: 'grid-cols-2 md:grid-cols-3',
  // 4-up waits for 1024: inside a card at 768 four tiles were ~69px of content
  // and a ฿1,234.56 was ellipsised. Two columns always fit the value.
  4: 'grid-cols-2 lg:grid-cols-4',
  // The monthly summary: 3-up at 768 (5-up wrapped ฿1,234.56 there), 5-up at 1280.
  5: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5',
};

export function MetricGrid({
  columns = 4,
  children,
  className,
}: {
  columns?: 2 | 3 | 4 | 5;
  children: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return <div className={cn('grid gap-3', GRID[columns] ?? GRID[4], className)}>{children}</div>;
}

type ValueTone = 'neutral' | 'muted' | 'brand' | 'positive' | 'negative' | 'warning';

const VALUE_TONE: Record<ValueTone, string> = {
  neutral: 'text-fg',
  muted: 'text-fg-muted',
  brand: 'text-fg-brand',
  positive: 'text-fg-success',
  negative: 'text-fg-error',
  warning: 'text-fg-warning',
};

/**
 * One figure in a report header. `value` is opaque to this component so a page
 * can render money, counts or percentages without the tile guessing a format.
 */
export function MetricTile({
  label,
  value,
  hint,
  tone = 'neutral',
  icon,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: ValueTone;
  icon?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="min-w-0 rounded-xl border border-line-subtle bg-surface p-4">
      <div className="flex items-center gap-1.5 text-xs text-fg-muted">
        {icon}
        <span className="min-w-0 truncate">{label}</span>
      </div>
      <div
        className={cn(
          'mt-1 whitespace-nowrap text-lg font-bold tabular-nums sm:text-xl',
          VALUE_TONE[tone],
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-xs text-fg-muted">{hint}</div>}
    </div>
  );
}

/**
 * Money, one owner. `null`/`undefined` means the figure is not available (no
 * cost data, masked field) and renders an em dash with an explanation — it must
 * never be shown as ฿0.00, which claims a measured zero.
 */
export function MoneyValue({
  amount,
  tone = 'neutral',
  className,
}: {
  amount: number | null | undefined;
  tone?: 'neutral' | 'muted' | 'positive' | 'negative' | 'brand';
  className?: string;
}): React.JSX.Element {
  if (amount === null || amount === undefined) {
    // aria-label rather than a nested `.sr-only`: sr-only is absolutely
    // positioned, and inside a horizontally scrolled table its static position
    // widened the whole document (measured 981px at a 768px viewport).
    return (
      <span
        className={cn('inline-block tabular-nums text-fg-placeholder', className)}
        title="ไม่มีข้อมูล"
        aria-label="ไม่มีข้อมูล"
      >
        —
      </span>
    );
  }
  return (
    <span
      className={cn('tabular-nums whitespace-nowrap', VALUE_TONE[tone], className)}
    >
      {formatThb(amount)}
    </span>
  );
}

export function CountValue({
  value,
  suffix,
  className,
}: {
  value: number | null | undefined;
  suffix?: string;
  className?: string;
}): React.JSX.Element {
  if (value === null || value === undefined) {
    return (
      <span
        className={cn('inline-block tabular-nums text-fg-placeholder', className)}
        title="ไม่มีข้อมูล"
        aria-label="ไม่มีข้อมูล"
      >
        —
      </span>
    );
  }
  return (
    <span className={cn('tabular-nums whitespace-nowrap', className)}>
      {value.toLocaleString('th-TH')}
      {suffix && <span className="ml-1 text-xs font-medium text-fg-muted">{suffix}</span>}
    </span>
  );
}

/** A report section: heading, scope sentence, actions, body. */
export function ReportCard({
  title,
  description,
  actions,
  children,
  footer,
  className,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <section
      className={cn('rounded-xl border border-line-subtle bg-surface p-4 sm:p-5', className)}
    >
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-fg-secondary">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
      {footer && <div className="mt-3 text-xs text-fg-muted">{footer}</div>}
    </section>
  );
}

/** A labelled row of a financial breakdown; the figure is right-aligned and never wraps. */
export function BreakdownRow({
  label,
  value,
  tone = 'neutral',
  strong = false,
  divided = false,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: 'neutral' | 'muted' | 'positive' | 'negative' | 'brand';
  strong?: boolean;
  divided?: boolean;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-4 text-sm',
        divided && 'border-t border-line-subtle pt-3',
        strong && 'font-semibold',
      )}
    >
      <span className={strong ? 'text-fg-secondary' : 'text-fg-muted'}>{label}</span>
      <span className={cn('shrink-0 text-right', VALUE_TONE[tone])}>
        {value}
      </span>
    </div>
  );
}

/**
 * Chart containment. The frame owns the card, the heading and the scroll
 * boundary, so a chart can never widen the page (the 390/320 check).
 */
export function ChartFrame({
  title,
  description,
  action,
  footnote,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  footnote?: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <section className="min-w-0 rounded-xl border border-line-subtle bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-fg-secondary">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className="overflow-x-auto">{children}</div>
      {footnote && <p className="mt-2 text-xs text-fg-muted">{footnote}</p>}
    </section>
  );
}

export interface BarPoint {
  label: string;
  value: number;
  /** Tooltip detail; defaults to the formatted value. */
  caption?: string;
  emphasis?: boolean;
}

/**
 * Vertical bars with a date axis. Zero is a real, measured zero here (a day
 * with no sales), so it keeps a baseline tick while `null` would be absent —
 * callers pass only measured points.
 */
export function BarChart({
  points,
  ariaLabel,
  format = 'money',
  height = 120,
}: {
  points: BarPoint[];
  ariaLabel: string;
  format?: 'money' | 'count';
  height?: number;
}): React.JSX.Element {
  const max = Math.max(0, ...points.map((p) => p.value));
  const fmt = (n: number): string =>
    format === 'money' ? formatThb(n) : n.toLocaleString('th-TH');
  return (
    <div className="min-w-0">
      <div className="flex items-end gap-1.5" style={{ height }} role="img" aria-label={ariaLabel}>
        {points.map((point, index) => {
          const pct = max > 0 ? (point.value / max) * 100 : 0;
          return (
            <div
              key={`${point.label}-${index}`}
              className="group relative flex h-full flex-1 items-end"
              title={`${point.label}: ${point.caption ?? fmt(point.value)}`}
            >
              <div
                className={cn(
                  'w-full rounded-t-sm transition-colors group-hover:opacity-80',
                  point.emphasis ? 'bg-peach-500' : 'bg-line-strong',
                )}
                style={{ height: `${pct}%`, minHeight: point.value > 0 ? 3 : 0 }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between gap-1 text-[10px] tabular-nums text-fg-placeholder">
        {points.map((point, index) => (
          <span key={`${point.label}-axis-${index}`} className="min-w-0 truncate">
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface BarListRow {
  key: string;
  label: React.ReactNode;
  value: number;
  caption?: React.ReactNode;
}

/** Ranked horizontal bars for a distribution (payment methods, top products). */
export function BarList({
  rows,
  format = 'count',
  ariaLabel,
}: {
  rows: BarListRow[];
  format?: 'money' | 'count';
  ariaLabel: string;
}): React.JSX.Element {
  const max = Math.max(0, ...rows.map((r) => r.value));
  const fmt = (n: number): string =>
    format === 'money' ? formatThb(n) : n.toLocaleString('th-TH');
  if (rows.length === 0) {
    return <p className="text-sm text-fg-placeholder">ยังไม่มีข้อมูลในช่วงเวลานี้</p>;
  }
  return (
    <div className="space-y-3" role="group" aria-label={ariaLabel}>
      {rows.map((row) => {
        const pct = max > 0 ? (row.value / max) * 100 : 0;
        return (
          <div key={row.key} className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-xs text-fg-secondary">{row.label}</span>
              <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                {row.caption ?? fmt(row.value)}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
              <div
                className="h-full rounded-full bg-peach-500"
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A table cell that holds money: right-aligned, tabular, never wrapped. */
export function MoneyCell({
  amount,
  tone = 'neutral',
  strong = false,
}: {
  amount: number | null | undefined;
  tone?: 'neutral' | 'muted' | 'positive' | 'negative';
  strong?: boolean;
}): React.JSX.Element {
  return (
    <td className="whitespace-nowrap px-4 py-3 text-right">
      <MoneyValue amount={amount} tone={tone} {...(strong ? { className: 'font-semibold' } : {})} />
    </td>
  );
}
