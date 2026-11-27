'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * Shared T02 list-surface primitives.
 *
 * Every admin list page had grown its own copy of the same six decisions:
 * how wide the columns are, which side each header aligns to, where the
 * horizontal scroll lives, how a loading row differs from "no results", what
 * an error row offers, and whether the page can be read compactly. The copies
 * drifted — orders showed a spinner *as* the empty state, customers rendered
 * "no customers" before any search had run, and the products action row
 * clipped at 320px — so the decisions now have one owner.
 *
 * These are presentation only: no data, no permissions, no mutations.
 */

export type TableDensity = 'comfortable' | 'compact';
export type TableAlign = 'left' | 'center' | 'right';

const DENSITY_KEY = 'nk_admin_table_density';

/**
 * Row density is a stored preference, like the collapsed rail: the admin shell
 * is page-mounted, so React state alone would reset on every navigation.
 */
export function useTableDensity(): { density: TableDensity; toggle: () => void } {
  const [density, setDensity] = useState<TableDensity>('comfortable');

  useEffect(() => {
    try {
      if (window.localStorage.getItem(DENSITY_KEY) === 'compact') setDensity('compact');
    } catch {
      /* storage unavailable — stay comfortable */
    }
  }, []);

  const toggle = useCallback(() => {
    setDensity((prev) => {
      const next: TableDensity = prev === 'compact' ? 'comfortable' : 'compact';
      try {
        window.localStorage.setItem(DENSITY_KEY, next);
      } catch {
        /* storage unavailable — the choice still applies for this mount */
      }
      return next;
    });
  }, []);

  return { density, toggle };
}

export interface DataTableColumn {
  /** Stable identity for the column (not rendered). */
  key: string;
  label: React.ReactNode;
  align?: TableAlign;
  /** `ch`-free, intentional width: px number or any CSS width string. */
  width?: number | string;
}

const ALIGN: Record<TableAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export interface DataTableProps {
  columns: DataTableColumn[];
  /** `<tbody>` with rows, or TableRowState rows. */
  children: React.ReactNode;
  /** Keep a readable floor on narrow screens; the wrapper scrolls, the page never does. */
  minWidth?: number;
  /** Accessible name — the page's visible heading already names the surface. */
  label?: string;
  density?: TableDensity;
  className?: string;
}

export function DataTable({
  columns,
  children,
  minWidth,
  label,
  density = 'comfortable',
  className,
}: DataTableProps): React.JSX.Element {
  return (
    <div
      // The scroll container: a wide table scrolls inside its own card, which
      // is what keeps the page itself free of horizontal overflow at 320px.
      className={cn(
        'w-full overflow-x-auto rounded-xl border border-line-subtle bg-surface',
        className,
      )}
      data-table-density={density}
    >
      <table
        className="w-full text-sm"
        {...(label ? { 'aria-label': label } : {})}
        style={minWidth ? { minWidth } : undefined}
      >
        <colgroup>
          {columns.map((column) => (
            <col
              key={column.key}
              style={
                column.width === undefined
                  ? undefined
                  : { width: typeof column.width === 'number' ? `${column.width}px` : column.width }
              }
            />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-line-subtle bg-surface">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn('px-4 py-3 font-medium text-fg-muted', ALIGN[column.align ?? 'left'])}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
}

export type TableStateKind = 'loading' | 'empty' | 'not-loaded' | 'error';

export interface TableRowStateProps {
  colSpan: number;
  kind: TableStateKind;
  title?: React.ReactNode;
  detail?: React.ReactNode;
  /** Only `error` renders this; a retry is pointless for the other states. */
  onRetry?: () => void;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

const DEFAULT_TITLE: Record<TableStateKind, string> = {
  loading: 'กำลังโหลด…',
  empty: 'ไม่พบข้อมูล',
  'not-loaded': 'ยังไม่ได้โหลดข้อมูล',
  error: 'โหลดข้อมูลไม่สำเร็จ',
};

/**
 * One row that owns a state, so "loading", "nothing matched", "nothing has
 * been asked for yet" and "the read failed" can never render as each other.
 * The distinction matters: before this, a failed customers read and an empty
 * customers list were the same sentence.
 */
export function TableRowState({
  colSpan,
  kind,
  title,
  detail,
  onRetry,
  icon,
  action,
}: TableRowStateProps): React.JSX.Element {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center">
        {kind === 'loading' ? (
          <span className="inline-flex items-center gap-2 text-sm text-fg-placeholder">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            {title ?? DEFAULT_TITLE.loading}
          </span>
        ) : (
          <div className="mx-auto flex max-w-md flex-col items-center gap-2">
            {icon}
            <p className={cn('text-sm', kind === 'error' ? 'text-fg-error' : 'text-fg-secondary')}>
              {title ?? DEFAULT_TITLE[kind]}
            </p>
            {detail && <p className="text-xs text-fg-muted">{detail}</p>}
            {kind === 'error' && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-elevated"
              >
                <RefreshCw size={12} aria-hidden="true" /> ลองอีกครั้ง
              </button>
            )}
            {action}
          </div>
        )}
      </td>
    </tr>
  );
}

/** Same states, outside a table (card lists such as Tags). */
export function CardState({
  kind,
  title,
  detail,
  onRetry,
  icon,
  action,
}: Omit<TableRowStateProps, 'colSpan'>): React.JSX.Element {
  return (
    <div className="rounded-xl border border-line-subtle bg-surface px-4 py-12 text-center">
      {kind === 'loading' ? (
        <span className="inline-flex items-center gap-2 text-sm text-fg-placeholder">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          {title ?? DEFAULT_TITLE.loading}
        </span>
      ) : (
        <div className="mx-auto flex max-w-md flex-col items-center gap-2">
          {icon}
          <p className={cn('text-sm', kind === 'error' ? 'text-fg-error' : 'text-fg-secondary')}>
            {title ?? DEFAULT_TITLE[kind]}
          </p>
          {detail && <p className="text-xs text-fg-muted">{detail}</p>}
          {kind === 'error' && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-elevated"
            >
              <RefreshCw size={12} aria-hidden="true" /> ลองอีกครั้ง
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

/** Compact / comfortable switch shared by the list toolbars. */
export function RowDensityToggle({
  density,
  onToggle,
}: {
  density: TableDensity;
  onToggle: () => void;
}): React.JSX.Element {
  const compact = density === 'compact';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={compact}
      title={compact ? 'สลับเป็นแถวแบบสบายตา' : 'สลับเป็นแถวแบบกระชับ'}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-medium text-fg-secondary transition-colors hover:bg-surface-elevated"
    >
      <span aria-hidden="true" className="flex flex-col gap-[3px]">
        <span
          className={cn(
            'h-[2px] w-3.5 rounded-full bg-current',
            compact ? 'opacity-100' : 'opacity-50',
          )}
        />
        <span className="h-[2px] w-3.5 rounded-full bg-current opacity-50" />
        <span
          className={cn(
            'h-[2px] w-3.5 rounded-full bg-current',
            compact ? 'opacity-50' : 'opacity-100',
          )}
        />
      </span>
      {compact ? 'กระชับ' : 'สบายตา'}
    </button>
  );
}
