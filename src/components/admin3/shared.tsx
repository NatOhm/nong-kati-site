'use client';

/**
 * Admin 3.0 shared components — Phase 01.
 *
 * One owner for the decisions every admin workspace repeats: page headers,
 * action placement, list states, confirmation, financial explanations and
 * permission notes. Presentation only: no fetch, no mutation, no permission
 * enforcement. Server-side authorization stays in ROUTE_PERMISSIONS/rbac.
 *
 * Rules carried from the V2 acceptance corrections:
 *  - a queue item shows waiting AGE and delivery DEADLINE as different facts;
 *  - an empty list says whether it is empty because nothing exists or because
 *    a filter excluded everything;
 *  - a financial number may carry a provenance note, so unverified order value
 *    is never shown as confirmed revenue;
 *  - a destructive confirmation names the record and the consequences, and
 *    offers cancel first.
 */

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Clock,
  Inbox,
  Info,
  Loader2,
  X,
  type LucideIcon,
} from 'lucide-react';

import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { cn } from '@/utils/cn';
import { type AdminRole, ROLE_PERMISSIONS, type Permission } from '@/types/auth';

// ─── Button ────────────────────────────────────────────────────────────────

export type Admin3ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface Admin3ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Admin3ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
}

/**
 * The administrator button, copied from the approved V2 prototype: a flat
 * 8 px-radius control with one hairline border. No clay shadow, no pill, no
 * hover scale — those belong to the storefront, and the shop's own customers
 * should not meet the admin look any more than the reverse.
 */
const ADMIN3_BUTTON_VARIANT: Record<Admin3ButtonVariant, string> = {
  primary: 'border-[#3b2a23] bg-[#3b2a23] text-white hover:bg-[#593c2d]',
  secondary: 'border-line-subtle bg-surface text-fg hover:bg-surface-base',
  danger: 'border-crimson-700 bg-crimson-500 text-white hover:bg-crimson-600',
  ghost: 'border-transparent bg-transparent text-fg-muted hover:bg-surface-base hover:text-fg',
};

export function Admin3Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  ...props
}: Admin3ButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fg-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-9 px-3.5' : 'h-10 px-4',
        ADMIN3_BUTTON_VARIANT[variant],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

// ─── Header + actions ──────────────────────────────────────────────────────

export interface Admin3PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Small line above the title, e.g. the workspace name. */
  eyebrow?: string;
  className?: string;
}

export function Admin3PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: Admin3PageHeaderProps): React.JSX.Element {
  return (
    <header className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-[13px] font-bold text-fg-brand">{eyebrow}</p>}
        {/* Scale copied from the approved prototype h1: 34 px, -0.55 px track. */}
        <h1 className="text-[34px] font-semibold leading-[1.25] tracking-[-0.55px] text-fg">
          {title}
        </h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Primary action group. One primary button per view; the rest are secondary. */
export function Admin3ActionBar({
  primary,
  secondary,
  className,
}: {
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  className?: string;
}): React.JSX.Element | null {
  if (!primary && !secondary) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {secondary}
      {primary}
    </div>
  );
}

// ─── Status ────────────────────────────────────────────────────────────────

export interface Admin3StatusProps {
  tone: BadgeVariant;
  label: string;
  /** Extra explanation for a status that is easy to misread. */
  title?: string;
}

export function Admin3Status({ tone, label, title }: Admin3StatusProps): React.JSX.Element {
  return (
    <span title={title} className="inline-flex">
      <Badge variant={tone} label={label} size="sm" />
    </span>
  );
}

// ─── Filter bar ────────────────────────────────────────────────────────────

export interface Admin3FilterBarProps {
  search?: {
    value: string;
    onChange: (next: string) => void;
    placeholder?: string;
    label?: string;
  };
  children?: React.ReactNode;
  onReset?: () => void;
  resetDisabled?: boolean;
  className?: string;
}

export function Admin3FilterBar({
  search,
  children,
  onReset,
  resetDisabled,
  className,
}: Admin3FilterBarProps): React.JSX.Element {
  const searchId = useId();
  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-2 rounded-[12px] border border-line-subtle bg-surface p-3',
        className,
      )}
      role="search"
    >
      {search && (
        <div className="min-w-[12rem] flex-1">
          <label htmlFor={searchId} className="mb-1 block text-xs font-medium text-fg-muted">
            {search.label ?? 'ค้นหา'}
          </label>
          <input
            id={searchId}
            type="search"
            value={search.value}
            onChange={(event) => search.onChange(event.target.value)}
            placeholder={search.placeholder ?? 'พิมพ์เพื่อค้นหา'}
            className="h-9 w-full rounded-[6px] border border-line bg-surface-elevated px-3 text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand focus:outline-none"
          />
        </div>
      )}
      {children}
      {onReset && (
        <Admin3Button variant="ghost" size="sm" onClick={onReset} disabled={resetDisabled}>
          ล้างตัวกรอง
        </Admin3Button>
      )}
    </div>
  );
}

export interface Admin3DateRangeProps {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  label?: string;
  hint?: string;
}

/** Two date inputs. Dates are shop-local (Asia/Bangkok); no timezone guessing. */
export function Admin3DateRange({
  from,
  to,
  onChange,
  label = 'ช่วงวันที่',
  hint,
}: Admin3DateRangeProps): React.JSX.Element {
  const fromId = useId();
  const toId = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xs font-medium text-fg-muted">{label}</legend>
      <div className="flex items-center gap-1.5">
        <label htmlFor={fromId} className="sr-only">
          จากวันที่
        </label>
        <input
          id={fromId}
          type="date"
          value={from}
          onChange={(event) => onChange({ from: event.target.value, to })}
          className="h-9 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
        />
        <span aria-hidden="true" className="text-fg-placeholder">
          –
        </span>
        <label htmlFor={toId} className="sr-only">
          ถึงวันที่
        </label>
        <input
          id={toId}
          type="date"
          value={to}
          onChange={(event) => onChange({ from, to: event.target.value })}
          className="h-9 rounded-[6px] border border-line bg-surface-elevated px-2 text-sm text-fg"
        />
      </div>
      {hint && <p className="mt-1 text-xs text-fg-placeholder">{hint}</p>}
    </fieldset>
  );
}

// ─── Table + states ────────────────────────────────────────────────────────

export interface Admin3Column<T> {
  key: string;
  label: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  /** Screen-reader-only header when the label is an icon. */
  srLabel?: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export interface Admin3DataTableProps<T> {
  columns: Admin3Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: React.ReactNode;
  /** True when a filter/search is active — changes the empty-state wording. */
  filtered?: boolean;
  className?: string;
}

export function Admin3DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  loading = false,
  error = null,
  onRetry,
  empty,
  filtered = false,
  className,
}: Admin3DataTableProps<T>): React.JSX.Element {
  if (loading) return <Admin3LoadingState label={`กำลังโหลด${caption}`} />;
  if (error) {
    return (
      <Admin3ErrorState
        title={`โหลด${caption}ไม่สำเร็จ`}
        message={error}
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }
  if (rows.length === 0) {
    return <>{empty ?? <Admin3EmptyState filtered={filtered} subject={caption} />}</>;
  }

  return (
    <div className={cn('overflow-x-auto rounded-[12px] border border-line-subtle', className)}>
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-surface-sunken text-left text-xs uppercase tracking-[0.04em] text-fg-muted">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'whitespace-nowrap px-3 py-2 font-semibold',
                  column.align === 'right' && 'text-right',
                  column.align === 'center' && 'text-center',
                  column.className,
                )}
              >
                {column.srLabel ? <span className="sr-only">{column.srLabel}</span> : null}
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-t border-line-subtle hover:bg-surface">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    'px-3 py-2 align-middle text-fg-secondary',
                    column.align === 'right' && 'text-right',
                    column.align === 'center' && 'text-center',
                    column.className,
                  )}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface Admin3EmptyStateProps {
  subject?: string;
  /** True when records may exist but a filter removed them all. */
  filtered?: boolean;
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

export function Admin3EmptyState({
  subject = 'รายการ',
  filtered = false,
  title,
  description,
  action,
}: Admin3EmptyStateProps): React.JSX.Element {
  // The filtered case must not read as "the shop has no orders" — that is the
  // failure the V2 study hit. The two states say different things.
  const heading =
    title ?? (filtered ? `ไม่พบ${subject}ที่ตรงกับตัวกรอง` : `ยังไม่มี${subject}`);
  const body =
    description ??
    (filtered
      ? 'ข้อมูลอาจมีอยู่ แต่ถูกตัวกรองหรือคำค้นซ่อนไว้ ลองล้างตัวกรองแล้วดูใหม่'
      : 'เมื่อมีข้อมูล ระบบจะแสดงที่นี่');
  return (
    <div className="rounded-[12px] border border-dashed border-line bg-surface p-8 text-center">
      <Inbox className="mx-auto mb-3 text-fg-placeholder" size={28} strokeWidth={1.5} aria-hidden="true" />
      <p className="font-medium text-fg">{heading}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-fg-muted">{body}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}

export function Admin3LoadingState({
  label = 'กำลังโหลดข้อมูล',
  rows = 4,
}: {
  label?: string;
  rows?: number;
}): React.JSX.Element {
  return (
    <div role="status" aria-live="polite" className="rounded-[12px] border border-line-subtle bg-surface p-4">
      <span className="sr-only">{label}</span>
      <div className="mb-3 flex items-center gap-2 text-sm text-fg-muted">
        <Loader2 className="animate-spin" size={16} aria-hidden="true" />
        {label}
      </div>
      <div className="space-y-2" aria-hidden="true">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="h-8 animate-pulse rounded bg-surface-sunken" />
        ))}
      </div>
    </div>
  );
}

export interface Admin3ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function Admin3ErrorState({
  title = 'เกิดข้อผิดพลาด',
  message,
  onRetry,
}: Admin3ErrorStateProps): React.JSX.Element {
  return (
    <div role="alert" className="rounded-[12px] border border-line-error bg-surface p-6">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 shrink-0 text-fg-error" size={20} aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium text-fg">{title}</p>
          <p className="mt-1 text-sm text-fg-muted">{message}</p>
          {onRetry && (
            <Admin3Button size="sm" className="mt-3" onClick={onRetry}>
              ลองอีกครั้ง
            </Admin3Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Operationally urgent rows ─────────────────────────────────────────────

const MS_MINUTE = 60_000;
const MS_HOUR = 60 * MS_MINUTE;

function formatAge(ms: number): string {
  if (ms < MS_MINUTE) return 'น้อยกว่า 1 นาที';
  if (ms < MS_HOUR) return `${Math.floor(ms / MS_MINUTE)} นาที`;
  const hours = Math.floor(ms / MS_HOUR);
  if (hours < 24) return `${hours} ชม.`;
  return `${Math.floor(hours / 24)} วัน`;
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface Admin3QueueItemProps {
  title: string;
  meta?: string;
  href?: string;
  /** When the item started waiting. Age is derived from this, not passed in. */
  waitingSince?: string;
  /** A known deadline promised to the customer or the operator. */
  dueAt?: string;
  tone?: 'neutral' | 'warning' | 'danger';
  /** Optional right-hand slot, e.g. an action link. */
  trailing?: React.ReactNode;
}

/**
 * An operational queue row that keeps two different facts apart:
 *  - AGE: how long this has been waiting (derived from `waitingSince`);
 *  - DEADLINE: a promise with a clock on it (`dueAt`).
 * A row with no deadline says so instead of implying one.
 */
export function Admin3QueueItem({
  title,
  meta,
  href,
  waitingSince,
  dueAt,
  tone = 'neutral',
  trailing,
}: Admin3QueueItemProps): React.JSX.Element {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const waited = waitingSince && now ? now - new Date(waitingSince).getTime() : null;
  const overdue = dueAt ? new Date(dueAt).getTime() < (now ?? Number.POSITIVE_INFINITY) : false;

  return (
    <li
      className={cn(
        'flex items-start justify-between gap-3 border-l-2 bg-surface px-3 py-2',
        tone === 'danger' && 'border-l-crimson-500',
        tone === 'warning' && 'border-l-topaz-400',
        tone === 'neutral' && 'border-l-line-subtle',
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-fg">
          {href ? (
            <a href={href} className="hover:text-fg-brand hover:underline">
              {title}
            </a>
          ) : (
            title
          )}
        </p>
        {meta && <p className="mt-0.5 text-xs text-fg-muted">{meta}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-placeholder">
          <span className="inline-flex items-center gap-1">
            <Clock size={12} aria-hidden="true" />
            {waited === null ? 'รออยู่' : `รอมา ${formatAge(Math.max(0, waited))}`}
          </span>
          <span className={cn(overdue && 'font-semibold text-fg-error')}>
            {dueAt ? `กำหนดส่ง ${formatClock(dueAt)}` : 'ไม่มีกำหนดส่ง'}
          </span>
        </div>
      </div>
      {trailing && <div className="shrink-0">{trailing}</div>}
    </li>
  );
}

// ─── Operational queue card ────────────────────────────────────────────────

const QUEUE_MARK_TONE = {
  neutral: 'bg-surface-sunken text-fg-muted',
  warning: 'bg-[#f7e7cb] text-[#784411]',
  danger: 'bg-[#f7e2db] text-[#892f22]',
  info: 'bg-[#e9edf5] text-[#3d5379]',
  success: 'bg-[#e5efe8] text-[#265845]',
} as const;

export interface Admin3QueueCardProps {
  icon: LucideIcon;
  label: string;
  count: number;
  href: string;
  /** Age of the oldest item, already formatted. Null = not measurable. */
  oldestLabel?: string | null;
  /** What the age is measured from; shown so the number is not a guess. */
  ageBasis?: string | null;
  /** Why the queue is empty. Printed instead of a zero-only row. */
  emptyReason?: string;
  tone?: keyof typeof QUEUE_MARK_TONE;
}

/**
 * One row of "งานที่ต้องจัดการ": the queue's own count, the oldest wait, and
 * the destination that applies the same rule. A zero row still says why it is
 * zero, so an empty queue never looks like a failed load.
 */
export function Admin3QueueCard({
  icon: Icon,
  label,
  count,
  href,
  oldestLabel,
  ageBasis,
  emptyReason,
  tone = 'neutral',
}: Admin3QueueCardProps): React.JSX.Element {
  const meta =
    count === 0
      ? (emptyReason ?? 'ไม่มีงานค้างในคิวนี้')
      : [
          // `oldestLabel` carries its own verb ("เปิดรายการมา 3 ชม.") because
          // only the caller knows which clock the queue measures.
          oldestLabel ? `เก่าสุด · ${oldestLabel}` : null,
          ageBasis ?? null,
        ]
          .filter(Boolean)
          .join(' · ');

  return (
    <li>
      <Link
        href={href}
        className="flex min-h-[61px] items-center gap-3 border-b border-line-subtle px-4 py-3 last:border-b-0 hover:bg-surface-base"
      >
        <span className={cn('grid shrink-0 place-items-center rounded-[6px] p-2', QUEUE_MARK_TONE[tone])}>
          <Icon size={18} strokeWidth={1.65} aria-hidden={true} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-fg">{label}</span>
          <span className="mt-0.5 block text-xs text-fg-muted">{meta}</span>
        </span>
        <span className="shrink-0 tabular-nums text-[19px] font-bold text-fg">{count}</span>
        <ChevronRight
          size={18}
          strokeWidth={1.65}
          aria-hidden="true"
          className="shrink-0 text-fg-placeholder"
        />
      </Link>
    </li>
  );
}

// ─── Financial metric with provenance ──────────────────────────────────────

export interface Admin3MetricProps {
  label: string;
  value: string;
  /** Plain-language definition, shown on demand. */
  explanation: string;
  /** What the number is built from. Required honesty for money figures. */
  provenance?: 'confirmed' | 'pending' | 'estimated' | 'manual';
  /** Extra caveat, e.g. "ยังไม่รวมคำสั่งซื้อที่รอตรวจสลิป". */
  caveat?: string;
  className?: string;
}

const PROVENANCE_LABEL: Record<NonNullable<Admin3MetricProps['provenance']>, string> = {
  confirmed: 'ยืนยันการชำระแล้ว',
  pending: 'ยังไม่ยืนยันการชำระ',
  estimated: 'ประมาณการ',
  manual: 'บันทึกด้วยมือ',
};

/**
 * A money metric. The value never stands alone: the definition is one click
 * away, and the provenance is printed when it is anything but confirmed.
 * Unverified order value must not read as revenue.
 */
export function Admin3Metric({
  label,
  value,
  explanation,
  provenance,
  caveat,
  className,
}: Admin3MetricProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={cn('rounded-[12px] border border-line-subtle bg-surface p-4', className)}>
      <p className="text-xs text-fg-muted">{label}</p>
      {/* Prototype metric value: 29 px, tabular figures. */}
      <p className="mt-[3px] text-[29px] font-bold leading-tight tracking-[-0.65px] tabular-nums text-fg">
        {value}
      </p>
      {provenance && provenance !== 'confirmed' && (
        <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-fg-warning">
          <Info size={12} aria-hidden="true" />
          {PROVENANCE_LABEL[provenance]}
        </p>
      )}
      {caveat && <p className="mt-1 text-xs text-fg-muted">{caveat}</p>}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={panelId}
        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-fg-brand hover:underline"
      >
        วิธีคิดตัวเลขนี้
        <ChevronDown
          size={12}
          aria-hidden="true"
          className={cn('transition-transform', open && 'rotate-180')}
        />
      </button>
      <div id={panelId} hidden={!open} className="mt-2 border-t border-line-subtle pt-2 text-xs text-fg-muted">
        {explanation}
      </div>
    </div>
  );
}

// ─── Confirmation ──────────────────────────────────────────────────────────

export interface Admin3ConfirmDialogProps {
  open: boolean;
  title: string;
  /** The exact record this will change. Shown as label/value pairs. */
  target: { label: string; value: string }[];
  /** What will happen, in order. No optimistic wording. */
  consequences: string[];
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  /** Server or validation error to show inside the dialog, e.g. rejection. */
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Destructive-action dialog: names the target, lists the consequences, and
 * puts cancel first in the DOM so Enter does not trigger an irreversible act.
 * No financial operation is wired by this component — it only asks.
 */
export function Admin3ConfirmDialog({
  open,
  title,
  target,
  consequences,
  confirmLabel,
  cancelLabel = 'ยกเลิก',
  tone = 'danger',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: Admin3ConfirmDialogProps): React.JSX.Element | null {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => panelRef.current?.focus());

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const stops = [...panel.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input')];
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [open, onCancel]);

  if (!open) return null;

  // V2 chrome: a dimmed, unblurred backdrop; a plain bordered panel; and a
  // footer separated by its own rule. The destructive colour stays on the
  // confirm button only, so a heavy red surface never becomes the background
  // of a mis-click.
  return (
    // Above the shared Drawer (z-90): a confirmation opened from inside a
    // drawer must be clickable, or the action silently cannot be completed.
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#30251f]/55 p-4">
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="max-h-[calc(100dvh-28px)] w-full max-w-[555px] overflow-auto rounded-[14px] border border-line-subtle bg-surface-elevated shadow-clay-lg outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-3.5">
          <h2 id={titleId} className="text-lg font-semibold text-fg">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[6px] p-1 text-fg-placeholder hover:bg-surface hover:text-fg"
            aria-label="ปิดหน้าต่างยืนยัน"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div id={descId} className="space-y-4 px-5 py-4 text-sm">
          <dl className="divide-y divide-line-subtle border-y border-line-subtle">
            {target.map((row) => (
              <div
                key={row.label}
                className="grid grid-cols-[minmax(100px,0.8fr)_minmax(0,1.45fr)] gap-3 py-2"
              >
                <dt className="text-fg-muted">{row.label}</dt>
                <dd className="break-words font-semibold text-fg">{row.value}</dd>
              </div>
            ))}
          </dl>
          {error && (
            <p
              role="alert"
              className="rounded-[8px] border border-[#e8c4bb] bg-[#f7e2db] px-3 py-2 text-xs font-medium text-[#892f22]"
            >
              {error}
            </p>
          )}
          <div>
            <p className="mb-1 font-medium text-fg">ผลที่จะเกิดขึ้น</p>
            <ul className="list-disc space-y-1 pl-5 text-fg-secondary">
              {consequences.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle bg-surface px-5 py-3.5">
          <Admin3Button onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Admin3Button>
          <Admin3Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={busy}
          >
            {confirmLabel}
          </Admin3Button>
        </div>
      </div>
    </div>
  );
}

// ─── Forms ─────────────────────────────────────────────────────────────────

export function Admin3FormGrid({
  children,
  columns = 2,
  className,
}: {
  children: React.ReactNode;
  columns?: 1 | 2 | 3;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'grid gap-4',
        columns === 1 && 'grid-cols-1',
        columns === 2 && 'grid-cols-1 md:grid-cols-2',
        columns === 3 && 'grid-cols-1 md:grid-cols-3',
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface Admin3FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function Admin3Field({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  children,
  className,
}: Admin3FieldProps): React.JSX.Element {
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;
  return (
    <div className={cn('min-w-0', className)} data-invalid={Boolean(error)}>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-fg">
        {label}
        {required && (
          <span className="ml-0.5 text-fg-error" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p id={hintId} className="mt-1 text-xs text-fg-placeholder">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs font-medium text-fg-error">
          {error}
        </p>
      )}
    </div>
  );
}

// ─── Permissions ───────────────────────────────────────────────────────────

/** Roles that hold `permission`, for the "who may do this" note. */
export function rolesForPermission(permission: Permission): AdminRole[] {
  return (Object.keys(ROLE_PERMISSIONS) as AdminRole[]).filter((role) =>
    ROLE_PERMISSIONS[role].includes(permission),
  );
}

const ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  catalogue_manager: 'Catalogue Manager',
  order_manager: 'Order Manager',
  finance_viewer: 'Finance Viewer',
  support_agent: 'Support Agent',
  marketing_manager: 'Marketing Manager',
};

/**
 * "Who can do this" note. Deliberately reads the permission registry, so it
 * cannot drift from the server check and cannot invent a role.
 */
export function Admin3PermissionNote({
  permission,
  action,
  className,
}: {
  permission: Permission;
  action?: string;
  className?: string;
}): React.JSX.Element {
  const roles = rolesForPermission(permission);
  return (
    <p className={cn('text-xs text-fg-muted', className)}>
      {action ? `${action}: ` : 'ต้องมีสิทธิ์นี้: '}
      <span className="font-medium text-fg-secondary">{roles.map((r) => ROLE_LABEL[r]).join(', ')}</span>
    </p>
  );
}

/**
 * Presentational gate. `allowed` must come from the role/permission registry,
 * never from "the menu did not show it". A denied action shows the note, not a
 * dead button with no reason.
 */
export function Admin3Gate({
  allowed,
  permission,
  action,
  children,
}: {
  allowed: boolean;
  permission: Permission;
  action?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  if (allowed) return <>{children}</>;
  return <Admin3PermissionNote permission={permission} {...(action ? { action } : {})} />;
}
