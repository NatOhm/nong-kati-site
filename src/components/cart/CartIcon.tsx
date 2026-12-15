'use client';

import { ShoppingCart } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface CartIconProps {
  count: number;
  onClick?: () => void;
  className?: string;
}

/**
 * 05-components.md §4.1 — Cart Icon with badge.
 * Badge hidden when count === 0.
 */
export function CartIcon({ count, onClick, className }: CartIconProps): React.JSX.Element {
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative inline-flex h-11 w-11 items-center justify-center rounded-md text-fg-secondary transition-colors hover:bg-clay-200 hover:text-fg-brand',
        className,
      )}
      aria-label={count > 0 ? `ตะกร้าสินค้า (${count} รายการ)` : 'ตะกร้าสินค้า'}
    >
      <ShoppingCart size={20} strokeWidth={1.75} />
      {/* Empty cart = no badge at all (the count is announced by the label
          instead); a filled cart gets the live quantity, capped so a 3-digit
          count can never widen the pill past the icon. */}
      {count > 0 && (
        <span className="absolute right-0 top-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-peach-500 px-1 text-[10px] font-bold leading-none text-white shadow-clay-xs ring-2 ring-white/85 dark:ring-[#33251d]">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}
