import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { BrandImage } from '@/components/brand/BrandImage';
import { HomeArt } from '@/components/brand/HomeArt';
import { CategoryIcon } from '@/components/product/CategoryIcon';
import type { BrandIllustrationId } from '@/lib/brandIllustrations';
import { categoryArtGroup, type CategoryArtGroup } from '@/lib/categoryArt';
import type { HomepageArtId } from '@/lib/homepageArt';
import { cn } from '@/utils/cn';

export interface CategoryShowcaseItem {
  id: string;
  slug: string;
  name: string;
  icon?: string | null | undefined;
  productCount?: number | null | undefined;
  /**
   * Explicit administrator artwork for THIS category (CR-01E corner badge).
   *
   * Deliberately not the representative product image: a category inherits its
   * first product's image for the drawer and app-tile grids, and treating that
   * as an override made every ordinary product-art assignment silently erase
   * the designed environment (Codex catalogue handoff, 2026-12-03). Only a
   * value set on the category itself may occupy this slot.
   */
  artworkUrl?: string | null | undefined;
}

/**
 * Per-group environment: the group's own paint, then its transparent art-only
 * character and its motif. Before correction 01 every tile shared one pink
 * composition, which is why the band read as three copies of the same card —
 * the reference gives Streaming strawberry pink, Productivity golden peach and
 * Chinese Series a deeper rose.
 */
interface GroupArt {
  tint: string;
  /** Production-package CAT-0x character / motif. */
  art?: HomepageArtId;
  motif?: HomepageArtId;
  /** Second-registry artwork, for a group whose motif predates the package. */
  brandArt?: BrandIllustrationId;
  brandMotif?: BrandIllustrationId;
}

const GROUP_ART: Record<CategoryArtGroup, GroupArt> = {
  streaming: {
    art: 'cat-01-streaming-desktop-art-only',
    motif: 'cat-01-streaming-motif',
    tint: 'linear-gradient(120deg, #ffd9e2 0%, #ffc0d0 55%, #ffb0c6 100%)',
  },
  /* 2026-12-03 catalogue integration: music is its own environment instead of
     the third duplicate of Streaming. Golden-peach ground with the approved
     category-music headphones-and-note artwork as the tile's right-hand art —
     no calendar and no second playback badge. The artwork is a complete
     illustration rather than a cut-out character, so it is placed at its own
     scale (`.nk-cat-brandmotif`) instead of the 182% character bleed. */
  music: {
    brandMotif: 'category-music',
    tint: 'linear-gradient(120deg, #ffeacb 0%, #ffd9a6 55%, #ffc98c 100%)',
  },
  productivity: {
    art: 'cat-02-productivity-desktop-art-only',
    motif: 'cat-02-productivity-motif',
    tint: 'linear-gradient(120deg, #ffe9c4 0%, #ffd79a 55%, #ffc886 100%)',
  },
  chinese: {
    art: 'cat-03-chinese-series-desktop-art-only',
    motif: 'cat-03-chinese-series-motif',
    tint: 'linear-gradient(120deg, #fbd3db 0%, #f7b6c6 55%, #f19fb4 100%)',
  },
};

const FALLBACK_TINTS = ['tile-streaming', 'tile-tools', 'tile-music', 'tile-editing'];

/** A recognisable app mark for the card's own catalogue entry, independent of
 *  the decorative environment the group was dealt.
 *
 *  Correction 10: the old fallback was YouTube for anything unmatched, which
 *  put a YouTube badge on "แอปจีนยอดนิยม" — a mark that means nothing for that
 *  catalogue. A group with no semantically correct approved app mark returns
 *  null and the tile shows its OWN approved motif in the chip instead (the
 *  Chinese lantern), so no fabricated branding appears. */
function appTileFor(slug: string, name: string, group: CategoryArtGroup): HomepageArtId | null {
  const key = `${slug} ${name}`.toLowerCase();
  if (group === 'chinese') return null;
  if (/music|spotify|เพลง/.test(key)) return 'he-05-spotify-tile';
  if (/disney/.test(key)) return 'he-05-disney-plus-tile';
  if (/series|movie|หนัง|netflix|video/.test(key)) return 'he-05-netflix-tile';
  return group === 'streaming' ? 'he-05-netflix-tile' : null;
}

/**
 * หมวดหมู่สินค้า — the reference's three-card category band (GT-03 heading,
 * CAT-01…CAT-03 compositions).
 *
 * Desktop is three horizontal cards; a phone shows two smaller cards and then
 * one full-width card, which is decided from the real catalogue rather than
 * from a hardcoded list. Each card is a tinted environment with its own motif
 * and a large art-only character on the right, so the three never read as one
 * treatment. The live region (icon chip, name, count) keeps the left column and
 * is never under decoration; an administrator image still renders as the
 * protected corner badge.
 */
export function CategoryShowcase({
  items,
  hrefLabel = 'ดูทั้งหมด',
}: {
  items: CategoryShowcaseItem[];
  hrefLabel?: string;
}): React.JSX.Element | null {
  if (items.length === 0) return null;

  /* Audit (correction 01): the catalogue's three real groups all matched the
     generic streaming rule (movie-series, music, and an unclassified apps
     category), so every tile was handed the same pink CAT-01 composition.
     The plan below keeps a confident match when it is unique and otherwise
     deals out the remaining approved environments in order, so the band is
     always three distinct treatments without inventing categories. */
  const ORDER: CategoryArtGroup[] = ['streaming', 'music', 'productivity', 'chinese'];
  const used = new Set<CategoryArtGroup>();
  const plan = items.map((item, i) => {
    const detected = categoryArtGroup(item.slug);
    if (detected && !used.has(detected)) {
      used.add(detected);
      return detected;
    }
    const fallback = ORDER.find((g) => !used.has(g)) ?? ORDER[i % ORDER.length] ?? 'streaming';
    used.add(fallback);
    return fallback;
  });

  return (
    <section className="relative px-3 py-3 md:px-8 md:py-6">
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-2 flex items-center justify-between gap-3 md:mb-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <HomeArt asset="section-gold-crown" className="h-5 w-5 shrink-0 md:h-7 md:w-7" />
            <HomeArt asset="gt-03-categories" className="h-6 w-auto md:h-8" />
            <h2 className="sr-only">หมวดหมู่สินค้า</h2>
          </div>
          <Link
            href="/search"
            className="-my-3 inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-[#f0dcc6] bg-[#fffaf1] px-3 py-1.5 text-xs font-semibold text-[#b32a4f] transition-colors hover:border-[#f2b9c4]"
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
            const group = plan[i] ?? null;
            const art = group ? GROUP_ART[group] : null;
            /* The chip mark: an approved app mark when one is semantically
               right, otherwise the group's own approved motif. */
            const chipArt = art && group ? (appTileFor(item.slug, item.name, group) ?? art.motif ?? null) : null;
            // Mobile reference: the last tile of a three-card band runs full
            // width, everything else is a two-up card.
            const wideOnPhone = items.length === 3 && i === items.length - 1;

            return (
              <Link
                key={item.id}
                href={`/category/${item.slug}`}
                className={cn(
                  'category-tile nk-cat-card group relative block overflow-hidden rounded-2xl transition-transform duration-fast ease-out-quart hover:-translate-y-0.5 active:scale-[0.99] md:rounded-3xl',
                  wideOnPhone && 'nk-cat-card--wide col-span-2 md:col-span-1',
                  !art && FALLBACK_TINTS[i % FALLBACK_TINTS.length],
                  art && 'shadow-[0_8px_18px_-14px_rgb(124_45_18_/_0.55),inset_0_0_0_1px_rgb(255_255_255_/_0.45)]',
                )}
                style={art ? { backgroundImage: art.tint } : undefined}
              >
                {art && (
                  <>
                    {art.motif && chipArt !== art.motif && (
                      <HomeArt asset={art.motif} className="nk-cat-motif absolute" />
                    )}
                    {art.art && <HomeArt asset={art.art} className="nk-cat-art absolute" />}
                    {art.brandMotif && (
                      <BrandImage
                        asset={art.brandMotif}
                        className="nk-cat-brandart absolute"
                        sizes="(min-width: 768px) 140px, 110px"
                      />
                    )}
                    {art.brandArt && (
                      <BrandImage
                        asset={art.brandArt}
                        className="nk-cat-art absolute"
                        sizes="(min-width: 768px) 120px, 90px"
                      />
                    )}
                  </>
                )}

                {item.artworkUrl && (
                  // CR-01E is authoritative for administrator uploads: the
                  // uploaded image is a corner badge (40px, 48px on a wide
                  // tile) whose box is owned by `.category-badge`, never a
                  // full-bleed picture under the name and count.
                  // eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images
                  <img
                    src={item.artworkUrl}
                    alt=""
                    aria-hidden="true"
                    className="category-badge pointer-events-none rounded-full object-cover opacity-85 shadow-clay-sm transition-transform duration-moderate ease-out-quart group-hover:scale-105"
                    loading="lazy"
                  />
                )}

                {/* Live region — the protected left column. */}
                <div className="nk-cat-copy relative flex h-full flex-col justify-center gap-1">
                  <span className="flex items-center gap-1.5 md:gap-2">
                    <span className="nk-cat-icon flex shrink-0 items-center justify-center rounded-xl bg-[#fffaf1]/90 shadow-[inset_0_0_0_1px_rgb(255_255_255_/_0.6)]">
                      {chipArt ? (
                        <HomeArt asset={chipArt} className="h-full w-full" />
                      ) : (
                        <CategoryIcon name={item.icon} size={20} className="text-[#a9521a]" />
                      )}
                    </span>
                    <span className="nk-cat-name nk-t-category min-w-0 break-words">{item.name}</span>
                  </span>
                  <span className="nk-cat-count nk-t-meta block">มากกว่า {item.productCount ?? 0} รายการ</span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
