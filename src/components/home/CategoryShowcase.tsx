import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { CategoryIcon } from '@/components/product/CategoryIcon';
import { categoryArtGroup, type CategoryArtGroup } from '@/lib/categoryArt';
import type { HomepageArtId } from '@/lib/homepageArt';
import { cn } from '@/utils/cn';

export interface CategoryShowcaseItem {
  id: string;
  slug: string;
  name: string;
  icon?: string | null | undefined;
  productCount?: number | null | undefined;
  /** Administrator artwork still wins its slot (CR-01E corner badge). */
  imageUrl?: string | null | undefined;
}

/** Per-group composition: art-only layer + the tile's own base tint fallback. */
const GROUP_ART: Record<
  CategoryArtGroup,
  { desktop: HomepageArtId; mobile: HomepageArtId; motif: HomepageArtId; tint: string }
> = {
  streaming: {
    desktop: 'cat-01-streaming-desktop',
    mobile: 'cat-01-streaming-mobile',
    motif: 'cat-01-streaming-motif',
    tint: 'bg-[#f8d3d8]',
  },
  productivity: {
    desktop: 'cat-02-productivity-desktop',
    mobile: 'cat-02-productivity-mobile',
    motif: 'cat-02-productivity-motif',
    tint: 'bg-[#fbe3c0]',
  },
  chinese: {
    desktop: 'cat-03-chinese-series-desktop',
    mobile: 'cat-03-chinese-series-mobile',
    motif: 'cat-03-chinese-series-motif',
    tint: 'bg-[#f6cdd6]',
  },
};

const FALLBACK_TINTS = ['tile-streaming', 'tile-tools', 'tile-music', 'tile-editing'];

/**
 * หมวดหมู่สินค้า — the reference's three-card category band (GT-03 heading,
 * CAT-01…CAT-03 compositions).
 *
 * Desktop is three horizontal cards; a phone shows two smaller cards and then
 * one full-width card (the Chinese Series card, per the mobile reference),
 * which is decided from the real catalogue rather than from a hardcoded list:
 * the third tile spans both columns only when there really is a third group.
 *
 * The artwork supplies background, motif and the peeking mascot. The card's
 * live region (icon chip, name, count) keeps the left column and never sits
 * under decoration — the compositions were authored with that space free, and
 * an administrator image still renders as the protected corner badge.
 */
export function CategoryShowcase({
  items,
  hrefLabel = 'ดูทั้งหมด',
}: {
  items: CategoryShowcaseItem[];
  hrefLabel?: string;
}): React.JSX.Element | null {
  if (items.length === 0) return null;

  return (
    <section className="relative px-3 py-5 md:px-8 md:py-8">
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-2 flex items-center justify-between gap-3 md:mb-4">
          <div className="flex min-w-0 items-center gap-1.5">
            <HomeArt asset="section-gold-crown" className="h-5 w-5 shrink-0 md:h-7 md:w-7" />
            <HomeArt asset="gt-03-categories" className="h-6 w-auto md:h-8" />
            <h2 className="sr-only">หมวดหมู่สินค้า</h2>
          </div>
          <Link
            href="/search"
            className="-my-3 inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-fg-brand-strong shadow-clay-xs transition-colors hover:border-peach-300 hover:shadow-clay-sm"
          >
            {hrefLabel}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        <div
          className={cn(
            'grid grid-cols-2 gap-2.5 md:gap-4',
            items.length === 3 ? 'md:grid-cols-3' : items.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3',
          )}
        >
          {items.map((item, i) => {
            const group = item.imageUrl ? null : categoryArtGroup(item.slug);
            const art = group ? GROUP_ART[group] : null;
            // Mobile reference: the last tile of a three-card band runs full
            // width, everything else is a two-up card.
            const wideOnPhone = items.length === 3 && i === items.length - 1;

            return (
              <Link
                key={item.id}
                href={`/category/${item.slug}`}
                className={cn(
                  'category-tile nk-cat-card group relative block overflow-hidden rounded-2xl border border-line-subtle shadow-clay transition-transform duration-fast ease-out-quart hover:-translate-y-0.5 hover:shadow-clay-lg active:scale-[0.99] md:rounded-3xl',
                  wideOnPhone && 'nk-cat-card--wide col-span-2 md:col-span-1',
                  !art && !item.imageUrl && FALLBACK_TINTS[i % FALLBACK_TINTS.length],
                  art?.tint,
                )}
              >
                {art ? (
                  <>
                    <HomeArt
                      asset={art.mobile}
                      className="absolute inset-0 h-full w-full object-cover md:hidden"
                    />
                    <HomeArt
                      asset={art.desktop}
                      className="absolute inset-0 hidden h-full w-full object-cover md:block"
                    />
                  </>
                ) : null}

                {item.imageUrl && (
                  // CR-01E is authoritative for administrator uploads: the
                  // uploaded image is a corner badge (40px, 48px on a wide
                  // tile) whose box is owned by `.category-badge`, never a
                  // full-bleed picture under the name and count.
                  // eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images
                  <img
                    src={item.imageUrl}
                    alt=""
                    aria-hidden="true"
                    className="category-badge pointer-events-none rounded-full object-cover opacity-85 shadow-clay-sm transition-transform duration-moderate ease-out-quart group-hover:scale-105"
                    loading="lazy"
                  />
                )}

                {/* Live region — the protected left column the compositions
                    leave free. Fixed min-height keeps a two-up phone card and a
                    wide desktop card reading as the same object. */}
                <div className="relative z-10 flex min-h-[104px] w-[62%] flex-col justify-center gap-1 p-3 md:min-h-[126px] md:gap-1.5 md:p-4">
                  <span className="flex items-center gap-1.5 md:gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface/90 shadow-clay-xs md:h-11 md:w-11">
                      <CategoryIcon
                        name={item.icon}
                        size={20}
                        className="text-fg-brand-strong md:hidden"
                      />
                      <CategoryIcon
                        name={item.icon}
                        size={24}
                        className="hidden text-fg-brand-strong md:block"
                      />
                    </span>
                    <span className="min-w-0 break-words text-[13px] font-extrabold leading-snug text-clay-900 md:text-lg">
                      {item.name}
                    </span>
                  </span>
                  <span className="category-count block text-[11px] font-medium leading-tight text-clay-800 md:text-xs">
                    มากกว่า {item.productCount ?? 0} รายการ
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
