'use client';

import { Moon, Sun } from 'lucide-react';

import { useTheme } from '@/providers/ThemeProvider';
import { cn } from '@/utils/cn';

/** Light/dark toggle — icon swaps with a spring pop so the change feels intentional. */
export function ThemeToggle({ className }: { className?: string } = {}): React.JSX.Element {
  const { theme, toggle } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
      title={isDark ? 'โหมดสว่าง' : 'โหมดมืด'}
      className={cn(
        'clay-btn transition-smart flex h-11 w-11 items-center justify-center rounded-full bg-surface-elevated text-fg-secondary shadow-clay-xs duration-interactive ease-ease-out hover:-translate-y-0.5 hover:text-fg-brand hover:shadow-clay active:translate-y-0 active:scale-95 active:shadow-clay-press',
        className,
      )}
    >
      <span
        key={theme}
        className="inline-flex animate-seed-pop"
        style={{ animationDuration: '350ms' }}
      >
        {isDark ? (
          <Sun size={20} strokeWidth={1.75} className="text-topaz-400" aria-hidden="true" />
        ) : (
          <Moon size={20} strokeWidth={1.75} aria-hidden="true" />
        )}
      </span>
    </button>
  );
}
