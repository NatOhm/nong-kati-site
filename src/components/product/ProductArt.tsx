import { BrandImage } from '@/components/brand/BrandImage';
import { categoryIllustration } from '@/lib/categoryArt';

/**
 * Product art for a card, cart row or summary line that has no admin image.
 *
 * Before this the whole storefront answered a missing `imageUrl` with a floating
 * 🎮 emoji — an image that was never supplied, on every product in the seeded
 * catalogue. The approved category illustration is the honest replacement: it
 * says what the product is, it comes from the same artwork set as the rest of
 * the page, and the category slug (or the product name, when a cart line has no
 * slug) picks the right one.
 *
 * `mascot-base` is the last resort — for a product whose name and category match
 * nothing — so the box always holds approved artwork rather than an emoji.
 */
export function ProductArt({
  categorySlug,
  name,
  className = 'h-2/3 w-2/3',
  sizes = '160px',
  surface = 'card',
}: {
  categorySlug?: string | null | undefined;
  name?: string | null | undefined;
  /** The art's box inside the parent's square/thumbnail. */
  className?: string;
  sizes?: string;
  /**
   * `card` paints the soft peach backdrop the thumbnails rely on. `stage` paints
   * nothing, so a fallback on the product card sits on that card's own media
   * plate — a painted backdrop there would be a second, different surface
   * inside the same row (the two fallback cards used to be the only ones that
   * did not show the stage at all).
   */
  surface?: 'card' | 'stage';
}): React.JSX.Element {
  const asset = categoryIllustration(categorySlug) ?? categoryIllustration(name) ?? 'mascot-base';
  return (
    <div
      className={
        surface === 'stage'
          ? 'flex h-full w-full items-center justify-center'
          : 'flex h-full w-full items-center justify-center bg-gradient-to-br from-peach-50 via-surface to-blush-50 dark:from-peach-900/25 dark:via-surface dark:to-coral-900/20'
      }
    >
      <BrandImage asset={asset} className={className} sizes={sizes} />
    </div>
  );
}
