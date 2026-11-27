'use client';

import { CheckCircle2, ImagePlus, Loader2, Save, Trash2 } from 'lucide-react';
import { useId, useRef } from 'react';

import { Toggle } from '@/components/ui/Toggle';
import { CardState } from '@/components/admin/DataTable';
import { StatusBanner } from '@/components/admin/OperationalSurface';
import { cn } from '@/utils/cn';

/**
 * T04 visual-editor primitives.
 *
 * The eight visual editors (theme, announcement, carousel, promotional banner,
 * trust badges, FAQ, OG card, product frames) each rebuilt the same six things:
 * a page header with a save button, a titled configuration card, an image slot
 * with upload/replace/remove, a preview box that never says whether it shows
 * the live site or the unsaved draft, a master enable switch, and their own
 * loading/empty/error/saved wording. This file owns those decisions.
 *
 * Presentation and file-picking only: no component here fetches, saves or
 * decides permissions, and none of them changes a save boundary. A page keeps
 * its own endpoint, its own body shape and its own saver registration.
 */

export interface EditorPageProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Save button (or per-item actions) on the right at `sm`+, below at 320. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** Wider editors (product frames) opt out of the 2xl reading column. */
  wide?: boolean;
}

export function EditorPage({
  title,
  description,
  actions,
  children,
  wide = false,
}: EditorPageProps): React.JSX.Element {
  return (
    <div className={cn('space-y-6', wide ? 'mx-auto max-w-4xl' : 'mx-auto max-w-2xl')}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-fg">{title}</h1>
          {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export interface EditorSectionProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Small chip on the right of the heading (scope, count, mode). */
  badge?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/** One structured configuration block: heading, scope line, fields. */
export function EditorSection({
  title,
  description,
  badge,
  children,
  className,
}: EditorSectionProps): React.JSX.Element {
  return (
    <section
      className={cn('space-y-3 rounded-xl border border-line-subtle bg-surface p-4', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

export interface EditorFieldProps {
  label: React.ReactNode;
  hint?: React.ReactNode;
  /** Rendered above the control when the label must not wrap the input. */
  htmlFor?: string;
  /** Right-aligned counter, e.g. 12/80. */
  counter?: React.ReactNode;
  children: React.ReactNode;
}

export function EditorField({
  label,
  hint,
  htmlFor,
  counter,
  children,
}: EditorFieldProps): React.JSX.Element {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium text-fg-secondary" htmlFor={htmlFor}>
          {label}
        </label>
        {counter && (
          <span className="text-xs tabular-nums text-fg-placeholder" aria-hidden="true">
            {counter}
          </span>
        )}
      </div>
      {children}
      {hint && <p className="mt-1 text-xs text-fg-placeholder">{hint}</p>}
    </div>
  );
}

export type EditorSavePhase = 'idle' | 'saving' | 'saved';

const SAVE_LABEL: Record<EditorSavePhase, string> = {
  idle: '',
  saving: 'กำลังบันทึก…',
  saved: 'บันทึกแล้ว!',
};

/** Save button whose wording is the save state (idle → saving → saved). */
export function EditorSaveButton({
  onSave,
  phase,
  disabled = false,
  label,
  className,
}: {
  onSave: () => void;
  phase: EditorSavePhase;
  disabled?: boolean;
  /** Idle label, e.g. "บันทึกธีม". */
  label: string;
  className?: string;
}): React.JSX.Element {
  const blocked = disabled || phase === 'saving';
  return (
    <button
      type="button"
      onClick={onSave}
      disabled={blocked}
      className={cn(
        'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
        blocked
          ? 'cursor-not-allowed bg-surface text-fg-placeholder'
          : 'bg-peach-500 text-fg hover:bg-peach-400',
        className,
      )}
    >
      {phase === 'saving' ? (
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
      ) : phase === 'saved' ? (
        <CheckCircle2 size={16} aria-hidden="true" />
      ) : (
        <Save size={16} aria-hidden="true" />
      )}
      {phase === 'idle' ? label : SAVE_LABEL[phase]}
    </button>
  );
}

/**
 * The editor's failure/success message. `saved` is a status line, a failed
 * write is an alert with retry — the distinction the pages used to lose by
 * rendering both in one unlabelled div.
 */
export function EditorFeedback({
  error,
  onRetry,
  note,
}: {
  error?: string | null;
  onRetry?: () => void;
  /** e.g. "บันทึกเฉพาะส่วนนี้ — ส่วนอื่นไม่ถูกเขียน" */
  note?: React.ReactNode;
}): React.JSX.Element | null {
  if (error) {
    return (
      <StatusBanner tone="error" title={error} {...(onRetry ? { onRetry } : {})} />
    );
  }
  if (!note) return null;
  return <StatusBanner tone="info" title={note} />;
}

/** Loading / empty / failure for a whole editor body, in one visual language. */
export function EditorState({
  kind,
  title,
  detail,
  onRetry,
  action,
}: {
  kind: 'loading' | 'empty' | 'error';
  title?: string;
  detail?: React.ReactNode;
  onRetry?: () => void;
  action?: React.ReactNode;
}): React.JSX.Element {
  return (
    <CardState
      kind={kind}
      {...(title !== undefined ? { title } : {})}
      {...(detail !== undefined ? { detail } : {})}
      {...(onRetry ? { onRetry } : {})}
      {...(action !== undefined ? { action } : {})}
    />
  );
}

export interface ImageFieldProps {
  /** Accessible name for the picker group, e.g. "รูปมาสคอต". */
  label: string;
  value: string | null;
  alt: string;
  /** Shown when nothing is uploaded — "ใช้การ์ดที่ระบบวาด" etc. */
  emptyLabel: string;
  onFile: (file: File) => void;
  onRemove?: () => void;
  removeLabel?: string;
  uploadLabel?: string;
  replaceLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  accept?: string;
  /** Tailwind aspect utility for the thumbnail; defaults to a 16:9 card. */
  aspectClassName?: string;
  thumbnailClassName?: string;
}

/**
 * Image selection + upload presentation. The parent owns the upload and the
 * save boundary; this only opens the picker, shows what is currently used and
 * offers removal when the page supports falling back to a default.
 */
export function ImageField({
  label,
  value,
  alt,
  emptyLabel,
  onFile,
  onRemove,
  removeLabel = 'ใช้ค่าเริ่มต้น',
  uploadLabel = 'อัปโหลดรูป',
  replaceLabel = 'เปลี่ยนรูป',
  busy = false,
  disabled = false,
  accept = 'image/png,image/jpeg,image/webp',
  aspectClassName = 'aspect-[1200/630]',
  thumbnailClassName = 'w-40',
}: ImageFieldProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  return (
    <div className="flex flex-wrap items-center gap-3" role="group" aria-label={label}>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin upload, served immutable
        <img
          src={value}
          alt={alt}
          className={cn(
            'rounded-lg border border-line-subtle object-cover',
            aspectClassName,
            thumbnailClassName,
          )}
        />
      ) : (
        <div
          className={cn(
            'flex items-center justify-center rounded-lg border border-dashed border-line px-3 text-center text-xs text-fg-placeholder',
            aspectClassName,
            thumbnailClassName,
          )}
        >
          {emptyLabel}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy || disabled}
          className="flex items-center gap-2 rounded-lg border border-line-subtle bg-surface px-3 py-2 text-sm font-semibold text-fg transition-colors hover:bg-surface-sunken disabled:opacity-50"
        >
          {busy ? (
            <Loader2 size={15} className="animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus size={15} aria-hidden="true" />
          )}
          {busy ? 'กำลังอัปโหลด…' : value ? replaceLabel : uploadLabel}
        </button>
        {value && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            disabled={busy || disabled}
            className="flex items-center gap-2 rounded-lg border border-coral-300 px-3 py-2 text-sm font-semibold text-fg-error transition-colors hover:bg-coral-500/10 disabled:opacity-50"
          >
            <Trash2 size={15} aria-hidden="true" />
            {removeLabel}
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </div>
  );
}

export type PreviewBadge = 'live' | 'edited' | 'preview';

const BADGE: Record<PreviewBadge, { label: string; className: string }> = {
  live: {
    label: 'ใช้งานจริง',
    className: 'border-jade-500/40 bg-jade-500/10 text-fg-success',
  },
  edited: {
    label: 'ยังไม่บันทึก',
    className: 'border-amber-500/40 bg-amber-500/10 text-fg-warning',
  },
  preview: {
    label: 'ตัวอย่าง',
    className: 'border-line bg-surface-sunken text-fg-muted',
  },
};

/** The badge alone, for lists where each row is its own preview. */
export function PreviewChip({ badge }: { badge: PreviewBadge }): React.JSX.Element {
  const b = BADGE[badge];
  return (
    <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-semibold', b.className)}>
      {b.label}
    </span>
  );
}

/**
 * A preview surface that says which state it is showing:
 * `live` = what the storefront renders now, `edited` = the unsaved draft,
 * `preview` = a static sample (e.g. both themes side by side).
 */
export function PreviewFrame({
  label,
  badge,
  note,
  children,
  className,
}: {
  label: React.ReactNode;
  badge: PreviewBadge;
  note?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  const b = BADGE[badge];
  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-fg">{label}</p>
        <span
          className={cn(
            'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
            b.className,
          )}
        >
          {b.label}
        </span>
      </div>
      <div className="overflow-hidden rounded-xl border border-line-subtle bg-surface p-4">
        {children}
      </div>
      {note && <p className="text-xs text-fg-placeholder">{note}</p>}
    </div>
  );
}

/** Master enable switch with the scope sentence that goes with it. */
export function EnableField({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  switchLabel,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Accessible name when the visible label is not specific enough. */
  switchLabel?: string;
}): React.JSX.Element {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-line-subtle bg-surface px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{label}</p>
        {description && <p className="mt-0.5 text-xs text-fg-muted">{description}</p>}
      </div>
      <Toggle
        checked={checked}
        onChange={onChange}
        label={switchLabel ?? (typeof label === 'string' ? label : 'เปิดใช้งาน')}
        disabled={disabled}
      />
    </div>
  );
}

