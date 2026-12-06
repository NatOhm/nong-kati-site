import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { HomeScene, HomeThemeLettering } from '@/components/brand/HomeScene';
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

interface GroupArt {
  tint?: string;
  art?: HomepageArtId;
  /** The same composition drawn for a phone card. The scene groups answer this
   *  through their own light/dark mobile variants; the paint-only composition
   *  is a composite character + calendar and ships a portrait cut for the
   *  narrow two-up card (197×292 instead of 221×237). */
  artMobile?: HomepageArtId;
  motif?: HomepageArtId;
  scene?: 'category-streaming' | 'category-music' | 'category-chinese-apps';
}

const GROUP_ART: Record<CategoryArtGroup, GroupArt> = {
  streaming: { scene: 'category-streaming' },
  music: { scene: 'category-music' },
  chinese: { scene: 'category-chinese-apps' },
  productivity: {
    art: 'cat-02-productivity-desktop-art-only',
    artMobile: 'cat-02-productivity-mobile-art-only',
    tint: 'linear-gradient(120deg, #ffe9c4, #ffd79a 55%, #ffc886)',
  },
};

const FALLBACK_TINTS = ['tile-streaming', 'tile-tools', 'tile-music', 'tile-editing'];

/**
 * Desktop column count for a band of `count` categories.
 *
 * Correction 10: four live categories used to land in a three-column grid, so
 * the fourth card sat alone under an unbalanced row. The count is read from the
 * catalogue — never a hardcoded four — and the four-column arrangement only
 * takes effect at `lg`, where 228 px per card still leaves the live name and
 * count readable. Five or more keep the three-column rhythm and wrap.
 */
function desktopColumns(count: number): string {
  if (count === 1) return 'md:grid-cols-1';
  if (count === 2) return 'md:grid-cols-2';
  if (count === 4) return 'md:grid-cols-2 lg:grid-cols-4';
  return 'md:grid-cols-3';
}

/** A recognisable app mark for the card's own catalogue entry, independent of
 *  the decorative environment the group was dealt.
 *
 *  Correction 10: the old fallback was YouTube for anything unmatched, which
 *  put a YouTube badge on "แอปจีนยอดนิยม" — a mark that means nothing for that
 *  catalogue. targeted-v1 gives that group its real representative (Bilibili,
 *  which this shop actually sells) and its own square plate, so the badge slot
 *  now answers with an approved mark for all three live groups; an unmatched
 *  group still returns null and shows no invented branding. */
function appTileFor(slug: string, name: string, group: CategoryArtGroup): HomepageArtId | null {
  const key = `${slug} ${name}`.toLowerCase();
  if (group === 'chinese') return 'he-05-bilibili-badge';
  if (/music|spotify|เพลง/.test(key)) return 'he-05-spotify-badge';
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
            <HomeThemeLettering light="gt-03-categories" dark="gt-03-categories-night-cream" className="h-6 md:h-8" />
            <h2 className="sr-only">หมวดหมู่สินค้า</h2>
          </div>
          <Link
            href="/search"
            className="nk-cat-viewall -my-3 inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-[#f0dcc6] bg-[#fffaf1] px-3 py-1.5 text-xs font-semibold text-[#b32a4f] transition-colors hover:border-[#f2b9c4]"
          >
            {hrefLabel}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        <div className={cn('grid grid-cols-2 gap-2.5 md:gap-4', desktopColumns(items.length))}>
          {items.map((item, i) => {
            const group = plan[i] ?? null;
            const art = group ? GROUP_ART[group] : null;
            /* The chip mark: an approved app mark when one is semantically
               right, otherwise the group's own approved motif — except the
               paint-only Tools card, whose badge used to duplicate its own
               decorative calendar illustration. That card now shows the
               catalogue's own `CategoryIcon` glyph instead (owner correction
               2026-12-05).

               Correction (2026-12-06): the calendar does not need a badge AND
               a motif layer at all — the paint-only composition asset already
               draws the calendar, the note and the sparkles above the
               character. `cat-02-productivity-motif` was therefore a second
               copy of the same drawing, offset from the first, which is the
               doubled calendar Codex reported on the narrow card. The motif
               entry is gone from this group, not hidden with CSS: nothing
               downloads it and only one calendar can ever be painted. */
            const chipArt =
              art && group && group !== 'productivity'
                ? (appTileFor(item.slug, item.name, group) ?? art.motif ?? null)
                : null;
            // Mobile reference: the last tile of a three-card band runs full
            // width, and a lone category does too; everything else is a
            // two-up card.
            const wideOnPhone = (items.length === 3 && i === items.length - 1) || items.length === 1;

            return (
              <Link
                key={item.id}
                href={`/category/${item.slug}`}
                className={cn(
                  'category-tile nk-cat-card group relative block overflow-hidden rounded-2xl transition-transform duration-fast ease-out-quart hover:-translate-y-0.5 active:scale-[0.99] md:rounded-3xl',
                  art?.scene && `nk-v2-cat nk-v2-${art.scene}`,
                  // Paint-only group: declares the gradient's own base colour so
                  // the card has an opaque backdrop (see .nk-cat-paint). Its
                  // corner character is deliberately clipped by the card.
                  art?.tint && 'nk-cat-paint nk-cat-tint',
                  wideOnPhone && 'nk-cat-card--wide col-span-2 md:col-span-1',
                  !art && FALLBACK_TINTS[i % FALLBACK_TINTS.length],
                  art && 'shadow-[0_8px_18px_-14px_rgb(124_45_18_/_0.55),inset_0_0_0_1px_rgb(255_255_255_/_0.45)]',
                )}
              >
                {art && (
                  <>
                    {art.motif && chipArt !== art.motif && (
                      <HomeArt asset={art.motif} className="nk-cat-motif absolute" />
                    )}
                    {art.art && (
                      <HomeArt asset={art.art} className="nk-cat-art nk-cat-art--wide absolute" />
                    )}
                    {art.artMobile && (
                      <HomeArt asset={art.artMobile} className="nk-cat-art nk-cat-art--phone absolute" />
                    )}
                    {art.scene && <HomeScene scene={art.scene} className="nk-v2-cat-scene absolute inset-0" />}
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

                {/* Live region — the protected left column. Badge, name and
                    count are one ordered stack: on a narrow card the mark sits
                    above the name, on a wide one beside it. */}
                <div className="nk-cat-copy relative flex h-full flex-col justify-center gap-1">
                  <span className="nk-cat-head">
                    <span className="nk-cat-badge shrink-0">
                      {chipArt ? (
                        <HomeArt asset={chipArt} className="h-full w-full" />
                      ) : (
                        <CategoryIcon name={item.icon} size={18} className="nk-cat-chip-icon" />
                      )}
                    </span>
                    <span className="nk-cat-name nk-t-category min-w-0">{item.name}</span>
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
