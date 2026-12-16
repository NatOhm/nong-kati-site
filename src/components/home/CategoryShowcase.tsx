import Link from 'next/link';
import { ArrowRight, Clapperboard, LampCeiling, Laptop, Music2 } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { HomeThemeLettering } from '@/components/brand/HomeScene';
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
  // Legacy corner badge and the explicitly configured banner are separate slots.
  artworkUrl?: string | null | undefined;
  bannerImage?: string | null | undefined;
}

const MASCOTS: Record<CategoryArtGroup, { art: HomepageArtId; icon: typeof Laptop }> = {
  productivity: { art: 'mascot-shopping-v2', icon: Laptop },
  streaming: { art: 'mascot-celebrate-v5', icon: Clapperboard },
  chinese: { art: 'cat-05-chinese-apps-desktop-corner', icon: LampCeiling },
  music: { art: 'cat-04-music-desktop-corner', icon: Music2 },
};

function desktopColumns(count: number): string {
  if (count === 1) return 'md:grid-cols-1';
  if (count === 2) return 'md:grid-cols-2';
  if (count === 4) return 'md:grid-cols-2 lg:grid-cols-4';
  return 'md:grid-cols-3';
}

export function CategoryShowcase({
  items,
  hrefLabel = 'ดูทั้งหมด',
}: {
  items: CategoryShowcaseItem[];
  hrefLabel?: string;
}): React.JSX.Element | null {
  if (items.length === 0) return null;

  return (
    <section className="relative px-3 py-3 md:px-8 md:py-6">
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-2 flex items-center justify-between gap-2 md:mb-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <HomeArt asset="section-gold-crown" className="h-5 w-5 shrink-0 md:h-7 md:w-7" />
            <HomeThemeLettering light="gt-03-categories" dark="gt-03-categories-night-cream" className="h-6 md:h-8" />
            <h2 className="sr-only">หมวดหมู่สินค้า</h2>
          </div>
          <Link
            href="/search"
            className="nk-cat-viewall inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-[#f0dcc6] bg-[#fffaf1] px-3 py-1.5 text-xs font-semibold text-[#b32a4f] transition-colors hover:border-[#f2b9c4]"
          >
            {hrefLabel}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        <div className={cn('grid grid-cols-2 gap-2.5 md:gap-4', desktopColumns(items.length))}>
          {items.map((item, index) => {
            const group = categoryArtGroup(item.slug) ?? categoryArtGroup(item.name);
            const mascot = group ? MASCOTS[group] : null;
            const Icon = mascot?.icon;
            const wideOnPhone = items.length % 2 === 1 && index === items.length - 1;
            return (
              <Link
                key={item.id}
                href={`/category/${item.slug}`}
                data-category-art={group ?? 'plain'}
                className={cn(
                  'category-tile nk-cat-card nk-category-banner group relative isolate overflow-hidden rounded-2xl md:rounded-3xl',
                  wideOnPhone && 'nk-category-banner--wide col-span-2 md:col-span-1',
                  (mascot || item.bannerImage) && 'nk-category-banner--illustrated',
                )}
              >
                {(mascot || item.bannerImage) && (
                  <span className="nk-category-banner-art" aria-hidden="true">
                    {item.bannerImage ? (
                      // eslint-disable-next-line @next/next/no-img-element -- local validated media, bounded by the illustration cell
                      <img src={item.bannerImage} alt="" className="nk-category-banner-mascot" loading="lazy" />
                    ) : mascot && (
                      <>
                        <HomeArt asset={mascot.art} className="nk-category-banner-mascot" />
                        {group === 'streaming' && (
                          <HomeArt asset="he-03-popcorn-bucket" className="nk-category-banner-prop" />
                        )}
                      </>
                    )}
                  </span>
                )}

                {item.artworkUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- legacy category badge
                  <img src={item.artworkUrl} alt="" aria-hidden="true" className="category-badge pointer-events-none rounded-full object-cover" loading="lazy" />
                )}

                <div className="nk-cat-copy nk-category-banner-copy">
                  <span className="nk-cat-head">
                    <span className="nk-cat-badge" aria-hidden="true">
                      {Icon ? <Icon size={17} /> : <CategoryIcon name={item.icon} size={17} className="nk-cat-chip-icon" />}
                    </span>
                    <span className="nk-cat-name nk-t-category">{item.name}</span>
                  </span>
                  {typeof item.productCount === 'number' && (
                    <span className="nk-cat-count nk-t-meta block">{item.productCount} รายการ</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
