import { cn } from '@/utils/cn';

/**
 * Responsive toolbar for T02 list surfaces.
 *
 * Filters and actions used to sit in one unwrapped `flex` row, which is fine
 * at 1440 and clips at 320 (products: the action row reached x=343 in a 320px
 * viewport). Below `sm` each group takes its own line and its members may
 * wrap, so the toolbar never widens the page; from `sm` the groups sit on one
 * line and wrap only when they genuinely do not fit.
 */
export function ListToolbar({
  children,
  label,
  className,
}: {
  children: React.ReactNode;
  /** Accessible name for the group of filters (rendered only when given). */
  label?: string;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      {...(label ? { role: 'group', 'aria-label': label } : {})}
      className={cn('flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center', className)}
    >
      {children}
    </div>
  );
}

/** A cluster of related controls inside a ListToolbar. */
export function ListToolbarGroup({
  children,
  grow = false,
  className,
}: {
  children: React.ReactNode;
  /** Take the remaining width on `sm`+ (search fields). */
  grow?: boolean;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-2',
        grow && 'w-full sm:w-auto sm:flex-1',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Page title + primary actions, wrapping instead of clipping at 320. */
export function ListHeader({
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
