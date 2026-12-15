'use client';

import { useCallback, useId, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useComboboxKeyboard } from '@/hooks/useComboboxKeyboard';
import { useSearchSuggestions } from '@/hooks/useSearchSuggestions';
import { cn } from '@/utils/cn';

import { SuggestionOption } from './SuggestionOption';

/**
 * Catalog search box with live product suggestions (artwork, name, starting
 * price, availability). Debounced lookups against /api/v1/search/suggest with
 * stale-response protection; Enter submits the search, a suggestion opens its
 * product page. Works at every viewport.
 */
export function CatalogSearchBox({ className }: { className?: string }): React.JSX.Element {
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [open, setOpen] = useState(false);
  /* a11y gate (duplicate-ID): listbox id is per-instance (useId). */
  const suggestListId = useId();
  /* Anchor for the portaled suggestion list (see AnchoredPopover). */
  const boxRef = useRef<HTMLDivElement>(null);

  const { suggestions, loading, searched } = useSearchSuggestions(query);
  const searchable = query.trim().length >= 2;
  const showDropdown = open && searchable && (loading || suggestions.length > 0 || searched);

  // AnchoredPopover owns outside-click/Escape dismissal. The panel is
  // portaled to document.body, so it is not a DOM child of boxRef.
  const close = useCallback(() => setOpen(false), []);

  const goSearch = useCallback(
    (q: string) => {
      setOpen(false);
      router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
    },
    [router],
  );

  const openProduct = useCallback(
    (slug: string) => {
      setOpen(false);
      router.push(`/product/${slug}`);
    },
    [router],
  );

  /* Per-option ids — aria-activedescendant needs a stable id per option, and
     they must be unique across the two search boxes on the page. */
  const optionIds = suggestions.map((_, i) => `${suggestListId}-opt-${i}`);

  // Arrow keys + Enter. A suggestion opens its product page; Enter with no
  // suggestion highlighted submits the query.
  const { activeIndex, activeDescendantId, onKeyDown } = useComboboxKeyboard({
    optionIds,
    onSelect: (i) => openProduct(suggestions[i]?.slug ?? ''),
    onCommit: () => goSearch(query),
    onClose: close,
    resetKey: query,
  });

  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          goSearch(query);
        }}
        role="search"
      >
        <div className="shadow-inset-sm flex h-11 items-center gap-2 rounded-full bg-surface-elevated px-4 ring-1 ring-inset ring-line transition-[box-shadow,background-color] focus-within:ring-peach-500">
          <Search size={16} className="shrink-0 text-fg-placeholder" />
          <input
            type="text"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={suggestListId}
            aria-activedescendant={activeDescendantId}
            aria-autocomplete="list"
            aria-label="ค้นหาสินค้า"
            placeholder="ค้นหาสินค้า…"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className="h-full w-full min-w-0 bg-transparent text-base text-fg"
          />
        </div>
      </form>

      {/* Suggestion dropdown: portaled + measured so it never clips inside the
          toolbar or runs off the bottom of a short viewport. */}
      <AnchoredPopover
        open={showDropdown}
        onClose={close}
        anchorRef={boxRef}
        align="start"
        matchAnchorWidth
        role="listbox"
        ariaLabel="คำค้นแนะนำ"
        id={suggestListId}
        className="clay-card suggest-drop max-h-[min(24rem,calc(100vh-1rem))] overflow-y-auto overscroll-contain rounded-2xl p-1.5"
      >
        {loading && suggestions.length === 0 ? (
          <div
            className="flex min-h-[56px] items-center gap-2.5 px-3 text-sm text-fg-muted"
            role="presentation"
            aria-live="polite"
          >
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-peach-400/40 border-t-peach-400" />
            กำลังค้นหา…
          </div>
        ) : suggestions.length > 0 ? (
          suggestions.map((s, i) => (
            <SuggestionOption
              key={s.slug}
              suggestion={s}
              id={optionIds[i]!}
              active={activeIndex === i}
              onSelect={(picked) => openProduct(picked.slug)}
            />
          ))
        ) : searched ? (
          <div className="px-3 py-3 text-center" role="presentation">
            <p className="text-sm font-medium text-fg">ไม่พบสินค้าที่ตรงกับ “{query.trim()}”</p>
            <p className="mt-1 text-xs text-fg-muted">
              ลองใช้คำที่สั้นลง ตรวจสอบการสะกด หรือกด Enter เพื่อดูผลการค้นหา
            </p>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                goSearch(query);
              }}
              className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-full border border-line px-4 text-sm font-medium text-fg-secondary transition-colors hover:border-peach-400 hover:text-fg-brand"
            >
              ดูสินค้าทั้งหมด
            </button>
          </div>
        ) : null}
      </AnchoredPopover>
    </div>
  );
}
