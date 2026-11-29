'use client';

import { cn } from '@/utils/cn';

/**
 * One activation control for every admin form (PIX-I03 §D).
 *
 * The product quick-add row, the quick-edit row and the inventory quick-add all
 * used to express "on/off" three different ways (a text pill, an eye icon, a
 * checkbox). A switch is the control screen readers and keyboards already
 * understand: `role="switch"` with `aria-checked`, Space/Enter native to a
 * `<button>`, and a visible state word beside it so the meaning is not carried
 * by colour alone.
 */
export function ActiveToggle({
  checked,
  onChange,
  label,
  text = false,
  disabled = false,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name, e.g. "เปิดขายแพ็กเกจที่ 2". */
  label: string;
  /** Show the เปิด/ปิด word next to the switch. */
  text?: boolean;
  disabled?: boolean;
  className?: string;
}): React.JSX.Element {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-peach-500 focus-visible:ring-offset-2',
          checked
            ? 'border-peach-500 bg-peach-500'
            : 'border-line-strong bg-surface-sunken',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        <span
          className={cn(
            'inline-block h-4 w-4 rounded-full bg-ink-50 shadow-sm transition-transform',
            checked ? 'translate-x-5' : 'translate-x-1',
          )}
        />
      </button>
      {text && (
        <span className={cn('text-[11px] font-medium', checked ? 'text-fg-success' : 'text-fg-muted')}>
          {checked ? 'เปิด' : 'ปิด'}
        </span>
      )}
    </span>
  );
}
