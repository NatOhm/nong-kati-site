'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useOverlayDismiss, useScrollLock } from '@/hooks/useMobileOverlay';
import { useSearchSuggestions } from '@/hooks/useSearchSuggestions';
import { readRecentProducts, type RecentProduct } from '@/lib/recentlyViewed';
import { formatThb } from '@/utils/format';

import { SearchEmptyState } from './SearchEmptyState';
import { SuggestionOption } from './SuggestionOption';
import { ProductArt } from '@/components/product/ProductArt';

interface CategoryChip {
  id: string;
  name: string;
  slug: string;
}

export interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Full-screen mobile search sheet: input + ยกเลิก, live suggestions with
 * artwork, starting price and availability while typing, category chips as
 * "ลองค้นหา", and the last products the visitor opened as "ดูล่าสุด".
 *
 * Desktop keeps the navbar field; this sheet is what the phone's ค้นหา tab
 * opens, so it renders outside the blurred navbar (backdrop-filter would
 * become the containing block of a fixed overlay).
 */
export function SearchOverlay({ isOpen, onClose }: SearchOverlayProps): React.JSX.Element | null {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<CategoryChip[]>([]);
  const [recent, setRecent] = useState<RecentProduct[]>([]);
  const sheetRef = useFocusTrap(isOpen);
  // Back / swipe-back closes the sheet; the page behind it is frozen in place
  // (iOS ignores overflow:hidden, so it needs position:fixed).
  useOverlayDismiss(isOpen, onClose);
  useScrollLock(isOpen);

  const { suggestions, loading, searched } = useSearchSuggestions(query);

  // Open/close: read recents, load chips once.
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    setRecent(readRecentProducts());
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    fetch('/api/v1/categories')
      .then((r) => (r.ok ? r.json() : { categories: [] }))
      .then((d: { categories?: CategoryChip[] }) => setCategories(d.categories ?? []))
      // Chips are optional; a failure just means the section is not rendered.
      .catch(() => setCategories([]));
    return () => {
      document.removeEventListener('keydown', onEsc);
    };
  }, [isOpen, onClose]);

  const go = useCallback(
    (q: string) => {
      router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
      onClose();
    },
    [router, onClose],
  );

  const openProduct = useCallback(
    (slug: string) => {
      router.push(`/product/${slug}`);
      onClose();
    },
    [router, onClose],
  );

  if (!isOpen) return null;

  const trimmed = query.trim();

  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label="ค้นหาสินค้า"
      className="fixed inset-0 z-[100] flex flex-col bg-surface-base"
      style={{
        paddingTop: 'var(--nk-safe-top)',
        paddingLeft: 'var(--nk-safe-left)',
        paddingRight: 'var(--nk-safe-right)',
      }}
    >
      {/* Header: input + ยกเลิก */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(trimmed);
        }}
        role="search"
        className="flex items-center gap-2 border-b border-line-subtle px-3 py-2"
      >
        <div className="shadow-inset-sm flex min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-surface-elevated px-3 py-2 focus-within:border-peach-500">
          <Search size={18} className="shrink-0 text-fg-placeholder" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาสินค้า…"
            aria-label="ค้นหาสินค้า"
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-fg-muted"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] shrink-0 px-2 text-sm font-medium text-fg-secondary"
        >
          ยกเลิก
        </button>
      </form>

      <div
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
        style={{ paddingBottom: 'calc(1rem + var(--nk-safe-bottom))' }}
      >
        {trimmed ? (
          <div className="flex flex-col gap-1" role="listbox" aria-label="คำค้นแนะนำ">
            {loading && suggestions.length === 0 ? (
              <div
                className="flex min-h-[56px] items-center justify-center gap-2.5 text-sm text-fg-muted"
                role="status"
              >
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-peach-400/40 border-t-peach-400" />
                กำลังค้นหา…
              </div>
            ) : suggestions.length > 0 ? (
              suggestions.map((s, i) => (
                <SuggestionOption
                  key={s.slug}
                  suggestion={s}
                  id={`mobile-search-opt-${i}`}
                  active={false}
                  onSelect={(picked) => openProduct(picked.slug)}
                />
              ))
            ) : searched ? (
              <div>
                <SearchEmptyState query={trimmed} className="py-10" />
                <button
                  type="button"
                  onClick={() => go(trimmed)}
                  className="mx-auto mt-2 flex min-h-[44px] items-center justify-center rounded-full bg-peach-500 px-5 text-sm font-semibold text-white shadow-clay-sm hover:bg-peach-400"
                >
                  ดูผลการค้นหาทั้งหมด
                </button>
                {categories.length > 0 && (
                  <div className="mt-6">
                    <p className="mb-2 text-center text-xs font-medium text-fg-muted">
                      หรือเลือกหมวดหมู่
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {categories.map((cat) => (
                        <Link
                          key={cat.id}
                          href={`/search?category=${encodeURIComponent(cat.slug)}`}
                          onClick={onClose}
                          className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-surface px-3 text-sm text-fg-secondary"
                        >
                          {cat.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-6">
            {categories.length > 0 && (
              <section>
                <h2 className="mb-3 text-sm font-semibold text-fg">ลองค้นหา</h2>
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      href={`/search?category=${encodeURIComponent(cat.slug)}`}
                      onClick={onClose}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-surface px-3 text-sm text-fg-secondary"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {recent.length > 0 && (
              <section>
                <h2 className="mb-3 text-sm font-semibold text-fg">ดูล่าสุด</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {recent.map((p) => (
                    <Link
                      key={p.slug}
                      href={`/product/${encodeURIComponent(p.slug)}`}
                      onClick={onClose}
                      className="min-w-0"
                    >
                      <div className="mb-2 aspect-[4/3] overflow-hidden rounded-xl bg-surface">
                        {p.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- admin upload served immutable from /api/v1/images; next/image has no remote pattern for it
                          <img
                            src={p.imageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <ProductArt name={p.name} className="h-3/4 w-3/4" sizes="56px" />
                        )}
                      </div>
                      <p className="line-clamp-2 text-sm font-medium leading-snug text-fg">
                        {p.name}
                      </p>
                      <p className="mt-0.5 text-xs text-fg-secondary">{formatThb(p.price)}</p>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
