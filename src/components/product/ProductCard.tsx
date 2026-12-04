'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ShoppingBag } from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatThb } from '@/utils/format';
import { useCardBuy } from '@/hooks/useCardBuy';
import { useProductFramePreset } from '@/providers/ProductFrameProvider';
import { QuickViewModal, type QuickViewVariant } from './QuickViewModal';
import { StockBadge } from './StockBadge';
import { WishlistButton } from './WishlistButton';
import { isCatalogueCard, isCatalogueMark } from '@/lib/catalogueArtwork';
import { ProductArt } from './ProductArt';
import { ProductFrame } from './ProductFrame';

export interface ProductCardProps {
  id: string;
  name: string;
  slug: string;
  shortDescription?: string | null;
  imageUrl?: string | null;
  categoryName: string;
  categorySlug: string;
  price: number;
  promotion?: { name: string; originalPriceThb: number; discountedPriceThb: number; expiresAt: string | null } | undefined;
  stock: number;
  /** First (default) variant id — enables direct add-to-cart from the card. */
  variantId?: string | undefined;
  /** How many variants the product has: >1 opens the quick-view modal. */
  variantCount?: number;
  /** Full variant list for the quick-view modal (multi-variant products). */
  variants?: QuickViewVariant[] | undefined;
  className?: string;
}

/**
 * 05-components.md §3.1 — Product Grid Card, NK 2.0 correction 01.
 *
 * The reference's digital-subscription card is compact: a short branding area
 * with the app mark centred, then the product name, its duration, the live
 * price in strawberry pink and a bright pink purchase button — all centred.
 * The tall square image slot, the left-aligned category line and the doubled
 * stock line are gone; shadow weight and secondary text are reduced.
 *
 * Everything functional is unchanged: the image/title link to the detail page,
 * the buy button is a sibling of the link, single-variant products add to the
 * cart directly, multi-variant products open the quick-view modal, the stock
 * badge, the wishlist heart, the seasonal ProductFrame and admin artwork
 * overrides all still apply.
 */
export function ProductCard({
  id,
  name,
  slug,
  shortDescription,
  imageUrl,
  categoryName,
  categorySlug,
  price,
  promotion,
  stock,
  variantId,
  variantCount = 1,
  variants,
  className,
}: ProductCardProps): React.JSX.Element {
  const { canDirectAdd, buyState, handleBuy } = useCardBuy({
    variantId,
    variantCount,
    name,
    slug,
    imageUrl,
    price,
    promotion,
    stock,
  });
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  // Seasonal frame, if an administrator made this product eligible and a
  // campaign is active. Null (the default, and always while the feature is
  // off) means the card renders exactly the image treatment it always has.
  const framePresetId = useProductFramePreset(id);
  // A verified service mark is a square tile with its own transparent padding;
  // `object-cover` (correct for photography) would crop it, so marks are
  // contained. Admin uploads and photography keep the cover treatment.
  const markArt = isCatalogueMark(imageUrl);
  // The 16:9 publisher cards are the same artwork in a wider canvas: their icon
  // sits in a transparent gutter (214 px of a 512 px canvas, 74% tall). They are
  // contained too, and sized so the ICON lands on the same optical height as a
  // mark — `cover` filled the plate edge to edge and made five cards shout
  // while five whispered. Admin uploads and photography keep the cover.
  const cardArt = isCatalogueCard(imageUrl);

  const canQuickView = variantCount > 1 && stock > 0;

  return (
    <>
      <div
        className={cn(
          'clay-card product-card-premium product-card-cream group flex flex-col overflow-hidden rounded-xl transition-transform duration-fast ease-out-quart',
          'hover:-translate-y-0.5',
          className,
        )}
      >
        {/* Image + title link to the detail page */}
        <Link
          href={`/product/${slug}`}
          aria-label={`${name} — ${formatThb(price)}`}
          className="block"
        >
          {/* Compact branding area: the reference keeps a short, wide stage so
              five cards fit a row without a tall empty square. */}
          {/* Correction 07: the stage is a shade brighter than the cream body
              and closes with a hairline, so art and copy read as two surfaces
              instead of one undifferentiated panel. */}
          <div className="product-stage relative flex h-[104px] items-center justify-center overflow-hidden border-b border-[#f1e0cb] bg-[#fffdf8] md:h-[122px]">
            {imageUrl ? (
              <ProductFrame
                presetId={framePresetId}
                imageUrl={imageUrl}
                alt={name}
                sizes="(min-width: 1024px) 190px, (min-width: 640px) 30vw, 45vw"
                imageClassName={
                  markArt
                    ? 'product-logo max-h-[62px] max-w-[86%] object-contain group-hover:scale-105 md:max-h-[76px]'
                    : cardArt
                      ? 'max-h-[84px] max-w-[90%] object-contain group-hover:scale-105 md:max-h-[104px]'
                      : 'group-hover:scale-105'
                }
              />
            ) : (
              <ProductArt
                surface="stage"
                categorySlug={categorySlug}
                name={name}
                className="h-[62px] w-auto md:h-[76px]"
                sizes="(min-width: 1024px) 190px, (min-width: 640px) 30vw, 45vw"
              />
            )}
            {/* Stock badge overlay — z-10 keeps functional controls above the
                decorative frame layer. */}
            <div className="absolute right-1.5 top-1.5 z-10 origin-top-right scale-[0.82]">
              <StockBadge
                stock={stock}
                className="shadow-clay-xs ring-1 ring-clay-900/10 dark:ring-clay-100/15"
              />
            </div>
            {/* Wishlist heart — present, but quiet: no matte plate by default,
                still a 44px hit area. */}
            <div className="absolute left-1 top-1 z-10">
              <WishlistButton
                productId={id}
                className="product-wish bg-transparent text-[#a5785a] shadow-none ring-0 hover:text-[#d1476b]"
              />
            </div>
          </div>

          <div className="flex flex-col items-center gap-0.5 px-2 pt-2 text-center">
            <h3 className="product-title nk-t-product line-clamp-2 text-[12px] font-bold leading-tight text-[#4c2b1c] transition-colors group-hover:text-[#b32a4f] md:text-[13px]">
              {name}
            </h3>
            {shortDescription && (
              <p className="product-sub nk-t-meta line-clamp-1 text-[10px] leading-tight text-[#9a7a62]">
                {shortDescription}
              </p>
            )}
            <span className="sr-only">{categoryName}</span>
          </div>
        </Link>

        {/* Price + purchase — centred, outside the link */}
        <div className="mt-auto flex flex-col items-center gap-1.5 px-2 pb-2 pt-1.5">
          {promotion ? (
            <div className="flex min-w-0 flex-col items-center gap-0.5">
              <span className="product-save inline-flex rounded-full bg-[#ffe1e7] px-1.5 py-0.5 text-[9px] font-bold text-[#b32a4f]">
                {promotion.name}
              </span>
              <div className="flex items-center gap-1.5">
                <del className="product-was text-[10px] text-[#b09480]">
                  {formatThb(promotion.originalPriceThb)}
                </del>
                <span className="product-price text-[17px] font-extrabold leading-none tabular-nums">
                  {formatThb(promotion.discountedPriceThb)}
                </span>
              </div>
            </div>
          ) : (
            <span className="product-price text-[17px] font-extrabold leading-none tabular-nums md:text-[19px]">
              {formatThb(price)}
            </span>
          )}

          {/* Buy button */}
          {stock > 0 ? (
            canDirectAdd ? (
              <button
                type="button"
                onClick={handleBuy}
                disabled={buyState !== 'idle'}
                aria-live="polite"
                className={cn(
                  'clay-btn transition-smart inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-[12px] font-bold duration-interactive ease-ease-out md:text-[13px]',
                  buyState === 'added'
                    ? 'bg-jade-500 text-white shadow-clay-sm'
                    : 'product-buy nk-t-cta nk-cta-pink shadow-[0_4px_10px_-6px_rgb(204_58_94_/_0.7)] hover:scale-[1.02] active:scale-[0.96]',
                  buyState === 'pending' && 'cursor-wait opacity-90',
                )}
              >
                {buyState === 'pending' ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    กำลังเพิ่ม…
                  </>
                ) : buyState === 'added' ? (
                  <>
                    <Check size={15} strokeWidth={2.5} />
                    เพิ่มแล้ว
                  </>
                ) : (
                  <>
                    <ShoppingBag size={14} strokeWidth={2.5} aria-hidden="true" />
                    ซื้อเลย
                  </>
                )}
              </button>
            ) : canQuickView ? (
              <button
                type="button"
                onClick={() => setQuickViewOpen(true)}
                aria-haspopup="dialog"
                className="clay-btn nk-t-cta nk-cta-pink transition-smart inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#f2557d] text-[12px] font-bold text-white duration-interactive ease-ease-out hover:scale-[1.02] active:scale-[0.96] md:text-[13px]"
              >
                <ShoppingBag size={14} strokeWidth={2.5} aria-hidden="true" />
                เลือกราคา
              </button>
            ) : (
              <Link
                href={`/product/${slug}`}
                className="clay-btn nk-t-cta nk-cta-pink transition-smart inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#f2557d] text-[12px] font-bold text-white duration-interactive ease-ease-out hover:scale-[1.02] active:scale-[0.96] md:text-[13px]"
              >
                <ShoppingBag size={14} strokeWidth={2.5} aria-hidden="true" />
                เลือกราคา
              </Link>
            )
          ) : (
            <Link
              href={`/product/${slug}`}
              className="clay-btn product-view-only nk-t-cta inline-flex h-10 w-full items-center justify-center rounded-full bg-[#f2e4d4] text-[12px] font-bold text-[#6b4632] md:text-[13px]"
            >
              ดูสินค้า
            </Link>
          )}
        </div>
      </div>

      {/* Quick view modal (multi-variant) */}
      <QuickViewModal
        isOpen={quickViewOpen}
        onClose={() => setQuickViewOpen(false)}
        product={{
          name,
          slug,
          imageUrl,
          categoryName,
          variants:
            variants ??
            (variantId ? [{ id: variantId, label: '', price, effectivePrice: price, stock }] : []),
        }}
      />
    </>
  );
}
