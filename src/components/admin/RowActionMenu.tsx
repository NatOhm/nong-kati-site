'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { MoreHorizontal } from 'lucide-react';

import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { cn } from '@/utils/cn';

/**
 * A per-row "More" menu (PIX-I04 §C).
 *
 * The tables used to put every operation in the row as an icon: edit, hide,
 * reveal, restock, delete. Six unlabeled targets in 170 px is how a destructive
 * delete ends up one mis-tap from a routine price edit. Secondary and
 * destructive operations move here, grouped and separated, while the everyday
 * actions stay visible.
 *
 * Portaled through `AnchoredPopover` because the table's own `overflow-x-auto`
 * would clip an absolutely positioned panel (the same bug the navbar had).
 * Keyboard: the trigger opens on Enter/Space natively, ArrowDown/ArrowUp and
 * Home/End move between items, Escape closes and returns focus to the trigger.
 * Items are filtered by the caller against the same permissions the server
 * enforces — never render an action that would 403.
 */

export interface RowAction {
  /** Stable identity for React and for tests. */
  key: string;
  label: string;
  icon?: ReactNode;
  /** Action to run. Mutually exclusive with `href`. */
  onSelect?: () => void;
  /** Navigate instead of acting (rendered as a real link). */
  href?: string;
  /** Destructive styling (delete / permanent). */
  danger?: boolean;
  disabled?: boolean;
  /** Second line under the label — e.g. why it is unavailable. */
  hint?: string;
  /** Draw a separator above this item. */
  dividerBefore?: boolean;
}

const itemClass = (danger: boolean | undefined, disabled: boolean | undefined): string =>
  cn(
    'flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-peach-500',
    danger
      ? 'text-fg-error hover:bg-error'
      : 'text-fg-secondary hover:bg-surface-sunken hover:text-fg',
    disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
  );

export function RowActionMenu({
  label,
  items,
  align = 'end',
  className,
}: {
  /** Accessible name, e.g. "ตัวเลือกของ Netflix 30 วัน". */
  label: string;
  items: RowAction[];
  align?: 'start' | 'end';
  className?: string;
}): React.JSX.Element | null {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  /** AnchoredPopover's own close (outside click / Escape) — keep focus sane. */
  const dismiss = useCallback(() => {
    const panel = panelRef.current;
    const active = document.activeElement;
    const focusWasInside = !!panel && !!active && panel.contains(active);
    const focusWasLost = !active || active === document.body;
    setOpen(false);
    if (focusWasInside || focusWasLost) triggerRef.current?.focus();
  }, []);

  // Focus the first item once the portal exists.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const first = panelRef.current?.querySelector<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"])',
      );
      first?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  function onPanelKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = [...panel.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(
      (el) => el.getAttribute('aria-disabled') !== 'true',
    );
    if (focusables.length === 0) return;
    const index = focusables.indexOf(document.activeElement as HTMLElement);
    const move = (next: number): void => {
      event.preventDefault();
      focusables[(next + focusables.length) % focusables.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(focusables.length - 1);
        break;
      case 'Tab':
        // A menu is not a form: leaving it closes it instead of trapping focus.
        setOpen(false);
        break;
      default:
        break;
    }
  }

  if (items.length === 0) return null;

  return (
    <span className={cn('inline-flex', className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title="ตัวเลือกเพิ่มเติม"
        className={cn(
          'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line-subtle text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand',
          open && 'border-line-brand text-fg-brand',
        )}
      >
        <MoreHorizontal size={16} />
      </button>

      <AnchoredPopover
        open={open}
        onClose={dismiss}
        anchorRef={triggerRef}
        align={align}
        role="menu"
        ariaLabel={label}
        className="min-w-[13rem] max-w-[calc(100vw-1rem)] rounded-xl border border-line-subtle bg-surface-elevated p-1.5 shadow-clay-lg"
      >
        <div ref={panelRef} onKeyDown={onPanelKeyDown}>
          {items.map((item) => {
            const content = (
              <>
                {item.icon && <span className="mt-0.5 shrink-0">{item.icon}</span>}
                <span className="min-w-0">
                  <span className="block leading-snug">{item.label}</span>
                  {item.hint && (
                    <span className="mt-0.5 block text-[11px] leading-snug text-fg-placeholder">
                      {item.hint}
                    </span>
                  )}
                </span>
              </>
            );

            return (
              <div key={item.key}>
                {item.dividerBefore && (
                  <div className="my-1 border-t border-line-subtle" aria-hidden="true" />
                )}
                {item.href ? (
                  <Link
                    href={item.href}
                    role="menuitem"
                    className={itemClass(item.danger, item.disabled)}
                    onClick={() => close(false)}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    aria-disabled={item.disabled}
                    onClick={() => {
                      if (item.disabled) return;
                      close(true);
                      item.onSelect?.();
                    }}
                    className={itemClass(item.danger, item.disabled)}
                  >
                    {content}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </AnchoredPopover>
    </span>
  );
}
