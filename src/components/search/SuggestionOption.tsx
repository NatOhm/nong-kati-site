'use client';

import { ProductArt } from '@/components/product/ProductArt';
import type { SearchSuggestion } from '@/hooks/useSearchSuggestions';
import { cn } from '@/utils/cn';
import { formatThb } from '@/utils/format';

export interface SuggestionOptionProps {
  suggestion: SearchSuggestion;
  id: string;
  active: boolean;
  onSelect: (suggestion: SearchSuggestion) => void;
}

/**
 * One row in a search suggestion dropdown: artwork, name, category, starting
 * price and an availability indicator. Shared by the navbar search, the
 * catalogue search box and the mobile search sheet so all three read the same.
 */
export function SuggestionOption({
  suggestion: s,
  id,
  active,
  onSelect,
}: SuggestionOptionProps): React.JSX.Element {
  const availabilityLabel = !s.available
    ? 'สินค้าหมด'
    : s.stock <= 5
      ? `เหลือ ${s.stock} ใบ`
      : 'พร้อมส่ง';

  return (
    <button
      id={id}
      type="button"
      role="option"
      aria-selected={active}
      onPointerDown={(e) => {
        // Keep the input focused; the pick fires before blur can close the list.
        e.preventDefault();
        onSelect(s);
      }}
      className={cn(
        'flex min-h-[56px] w-full cursor-pointer touch-manipulation items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-fast',
        active ? 'bg-surface-sunken' : 'hover:bg-surface-sunken',
      )}
    >
      <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-sunken">
        {s.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source served immutable via /api/v1/images; next/image has no remote pattern for these hosts
          <img src={s.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <ProductArt
            categorySlug={s.categorySlug}
            name={s.name}
            className="h-3/4 w-3/4"
            sizes="44px"
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-fg">{s.name}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted">
          <span className="truncate">{s.categoryName}</span>
          <span aria-hidden="true">·</span>
          <span
            className={cn(
              'shrink-0 font-medium',
              s.available ? 'text-jade-700 dark:text-jade-200' : 'text-fg-error',
            )}
          >
            {availabilityLabel}
          </span>
        </span>
      </span>
      {s.price > 0 && (
        <span className="shrink-0 text-right text-xs font-semibold text-fg-brand">
          เริ่มต้น {formatThb(s.price)}
        </span>
      )}
    </button>
  );
}
