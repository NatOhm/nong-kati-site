'use client';

import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

import { cn } from '@/utils/cn';

/**
 * T05 operational-workspace primitives.
 *
 * Order detail, reconciliation and support tickets all show the same three
 * things around their work: a page header with live counters, a banner that
 * reports what an operation did, and a summary figure. Before this file each
 * page invented its own — the orders page's success banner was a literal
 * `text-jade-700` (unreadable in dark), reconciliation's error banner had no
 * role, and every page used different radius/padding for the same tile.
 *
 * Presentation only: these components never fetch, mutate or decide
 * permissions.
 */

export type FeedbackTone = 'success' | 'error' | 'warning' | 'info';

const TONE: Record<
  FeedbackTone,
  { box: string; text: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    box: 'border-jade-500/40 bg-jade-500/10',
    text: 'text-fg-success',
    Icon: CheckCircle2,
  },
  error: {
    box: 'border-coral-300 bg-coral-500/10 text-fg-error',
    text: 'text-fg-error',
    Icon: AlertTriangle,
  },
  warning: {
    box: 'border-amber-500/40 bg-amber-500/10',
    text: 'text-fg-warning',
    Icon: AlertTriangle,
  },
  info: {
    box: 'border-line-subtle bg-surface',
    text: 'text-fg-secondary',
    Icon: Info,
  },
};

export interface StatusBannerProps {
  tone: FeedbackTone;
  title: React.ReactNode;
  detail?: React.ReactNode;
  /** Retry is offered for failed reads/actions — never for a success. */
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
}

/**
 * One operational message. `error` is role="alert" (it interrupts), everything
 * else is role="status" (it waits its turn); both are in the accessibility
 * tree, which the previous per-page `<div>`s were not.
 */
export function StatusBanner({
  tone,
  title,
  detail,
  onRetry,
  retryLabel = 'ลองอีกครั้ง',
  onDismiss,
}: StatusBannerProps): React.JSX.Element {
  const { box, text, Icon } = TONE[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', box)}
    >
      <Icon size={16} className={cn('mt-0.5 shrink-0', text)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={cn('font-medium', text)}>{title}</p>
        {detail && <p className="mt-0.5 text-xs text-fg-secondary">{detail}</p>}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 text-xs font-semibold text-fg underline underline-offset-2"
          >
            {retryLabel}
          </button>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          aria-label="ปิดข้อความ"
          onClick={onDismiss}
          className="shrink-0 text-fg-placeholder hover:text-fg-secondary"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export interface SummaryTileProps {
  label: React.ReactNode;
  value: React.ReactNode;
  /** e.g. "ต้องดำเนินการ" — never used to colour the number red by itself. */
  hint?: React.ReactNode;
  tone?: 'neutral' | 'attention';
}

/** One figure in an operational queue header (payments open, dead letters…). */
export function SummaryTile({
  label,
  value,
  hint,
  tone = 'neutral',
}: SummaryTileProps): React.JSX.Element {
  return (
    <div className="rounded-xl border border-line-subtle bg-surface p-4">
      <div className="text-xs text-fg-muted">{label}</div>
      <div
        className={cn(
          'mt-1 text-2xl font-bold tabular-nums',
          tone === 'attention' ? 'text-fg-warning' : 'text-fg',
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-xs text-fg-muted">{hint}</div>}
    </div>
  );
}

export interface ConversationMessageProps {
  side: 'customer' | 'staff';
  /** "ลูกค้า · 27 พ.ย. 2569 11:20" — rendered small, above the body. */
  meta: React.ReactNode;
  children: React.ReactNode;
}

/**
 * A support-ticket conversation entry. Customer messages sit left on the
 * sunken surface, staff answers right on the brand-tinted one, so the thread
 * reads as a thread instead of two stacked boxes.
 */
export function ConversationMessage({
  side,
  meta,
  children,
}: ConversationMessageProps): React.JSX.Element {
  const staff = side === 'staff';
  return (
    <div className={cn('flex flex-col gap-1', staff ? 'items-end' : 'items-start')}>
      <p className="px-1 text-[11px] text-fg-muted">{meta}</p>
      <div
        className={cn(
          'max-w-[92%] whitespace-pre-wrap break-words rounded-xl border px-4 py-3 text-sm text-fg',
          staff
            ? 'border-jade-500/40 bg-jade-500/10'
            : 'border-line-subtle bg-surface-sunken',
        )}
      >
        {children}
      </div>
    </div>
  );
}
