'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatThb } from '@/utils/format';
import { useCardBuy } from '@/hooks/useCardBuy';
import { useProductFramePreset } from '@/providers/ProductFrameProvider';
import { QuickViewModal, type QuickViewVariant } from './QuickViewModal';
import { StockBadge } from './StockBadge';
import { WishlistButton } from './WishlistButton';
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
 * 05-components.md §3.1 — Product Grid Card (clay tile) with buy-from-card.
 * Image + title link to /product/[slug]; the buy button is a sibling (never
 * nested inside the link). Single-variant products add to cart directly with
 * a pending squish state; multi-variant products route to the detail page to
 * pick a denomination. Stock urgency line shows when stock runs low.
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

  const canQuickView = variantCount > 1 && stock > 0;
  const buyLabel = buyState === 'added' ? 'เพิ่มแล้ว' : canDirectAdd ? 'ซื้อสินค้า' : 'เลือกราคา';

  return (
    <>
      <div
        className={cn(
          'clay-card product-card-premium product-card-cream group flex flex-col overflow-hidden rounded-2xl transition-transform duration-fast ease-out-quart',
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
          <div className="relative aspect-square overflow-hidden bg-surface">
            {imageUrl ? (
              <ProductFrame
                presetId={framePresetId}
                imageUrl={imageUrl}
                alt={name}
                sizes="(min-width: 1024px) 190px, (min-width: 640px) 30vw, 45vw"
                imageClassName="group-hover:scale-105"
              />
            ) : (
              <ProductArt categorySlug={categorySlug} name={name} className="h-1/2 w-1/2" sizes="(min-width: 1024px) 190px, (min-width: 640px) 30vw, 45vw" />
            )}
            {/* Stock badge overlay — z-10 keeps functional controls above
                the decorative frame layer; the hairline edge keeps the solid
                badge crisp where upper-right decoration runs beneath it. */}
            <div className="absolute right-2 top-2 z-10">
              <StockBadge
                stock={stock}
                className="shadow-clay-xs ring-1 ring-clay-900/10 dark:ring-clay-100/15"
              />
            </div>
            {/* Wishlist heart (รายการโปรด) — outside the link so taps
                never navigate */}
            <div className="absolute left-2 top-2 z-10">
              <WishlistButton productId={id} />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 p-3 pb-0">
            {/* fg-brand (peach-300 dark) lands at 4.47 on the card fill —
                brand-strong clears it in both themes. */}
            <span className="text-xs font-medium text-fg-brand-strong">{categoryName}</span>
            <h3 className="line-clamp-2 text-sm font-semibold text-fg transition-colors group-hover:text-fg-brand-strong">
              {name}
            </h3>
            {shortDescription && (
              <p className="line-clamp-2 text-xs text-fg-muted">{shortDescription}</p>
            )}
          </div>
        </Link>

        {/* Price pill + stock urgency + buy button — outside the link */}
        <div className="flex flex-1 flex-col gap-2 p-3">
          <div className="mt-auto flex items-center justify-between gap-2">
            {promotion ? (
              <div className="min-w-0">
                <span className="mb-1 inline-flex rounded-full bg-peach-100 px-2 py-0.5 text-[10px] font-bold text-fg-brand-strong">
                  โปรโมชั่น: {promotion.name}
                </span>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <del className="text-xs text-fg-muted">{formatThb(promotion.originalPriceThb)}</del>
                  <span className="product-price text-base font-extrabold leading-none tabular-nums md:text-lg">
                    {formatThb(promotion.discountedPriceThb)}
                  </span>
                </div>
                {promotion.expiresAt && (
                  <p className="text-[10px] text-fg-muted">ถึง {new Date(promotion.expiresAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok' })}</p>
                )}
              </div>
            ) : (
              /* PA-06: the live price is the card's focal point — it was a
                 small sunken pill under the name, now it leads the card at
                 display weight with tabular figures so a ฿1,290 and a ฿99
                 still line up across a row. */
              <span className="product-price text-lg font-extrabold leading-none tabular-nums md:text-xl">
                {formatThb(price)}
              </span>
            )}
            {/* Stock urgency line */}
            <span
              className={cn(
                'text-[11px] font-medium',
                stock === 0
                  ? 'text-fg-muted'
                  : stock <= 5
                    ? 'text-fg-error dark:text-coral-200'
                    : 'text-fg-muted',
              )}
            >
              {stock === 0 ? 'สินค้าหมด' : stock <= 5 ? `เหลือ ${stock} ใบ` : 'พร้อมส่ง'}
            </span>
          </div>

          {/* Buy button */}
          {stock > 0 ? (
            canDirectAdd ? (
              <button
                type="button"
                onClick={handleBuy}
                disabled={buyState !== 'idle'}
                aria-live="polite"
                className={cn(
                  'clay-btn transition-smart inline-flex h-11 min-h-[44px] w-full items-center justify-center gap-2 rounded-full text-sm font-semibold duration-interactive ease-ease-out',
                  buyState === 'added'
                    ? 'bg-jade-500 text-white shadow-clay-sm'
                    : 'product-buy bg-surface-brand text-fg-inverse shadow-clay-brand hover:scale-[1.03] hover:shadow-clay-lg active:scale-[0.96] active:shadow-clay-press',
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
                    <Check size={16} strokeWidth={2.5} />
                    เพิ่มแล้ว
                  </>
                ) : (
                  <>
                    <span className="bg-surface/80 h-1.5 w-1.5 rounded-full" />
                    ซื้อสินค้า →
                  </>
                )}
              </button>
            ) : canQuickView ? (
              <button
                type="button"
                onClick={() => setQuickViewOpen(true)}
                aria-haspopup="dialog"
                className="clay-btn transition-smart inline-flex h-11 min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-surface-brand text-sm font-semibold text-fg-inverse shadow-clay-brand duration-interactive ease-ease-out hover:scale-[1.03] hover:shadow-clay-lg active:scale-[0.96] active:shadow-clay-press"
              >
                เลือกราคา →
              </button>
            ) : (
              <Link
                href={`/product/${slug}`}
                className="clay-btn transition-smart inline-flex h-11 min-h-[44px] w-full items-center justify-center rounded-full bg-surface-brand text-sm font-semibold text-fg-inverse shadow-clay-brand duration-interactive ease-ease-out hover:scale-[1.03] hover:shadow-clay-lg active:scale-[0.96] active:shadow-clay-press"
              >
                เลือกราคา →
              </Link>
            )
          ) : (
            <Link
              href={`/product/${slug}`}
              // fg-muted (clay-700) is only 4.29:1 on --bg-sunken (#FEF3C7);
              // clay-800 is 6.78:1 and clay-200 keeps the same job in dark.
              className="clay-btn inline-flex h-11 min-h-[44px] w-full items-center justify-center rounded-full bg-surface-sunken text-sm font-semibold text-clay-800 shadow-none dark:text-clay-200"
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
