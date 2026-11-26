import { BRAND_ILLUSTRATIONS, type BrandIllustrationId } from '@/lib/brandIllustrations';
import { brandFallback, brandSrcSet } from '@/lib/brandAssets';
import { cn } from '@/utils/cn';

/**
 * BrandImage — one approved illustration from the second registry (base mascot,
 * sleep pose, category art, decorative pieces).
 *
 * Unlike `MascotArt` there is no functional SVG to degrade to: these are pure
 * decoration and every placement sits next to a labelled element, so `alt=""` +
 * `aria-hidden` is correct. The box is sized by `className` and the intrinsic
 * `width`/`height` match the widest WebP, so a slow decode reserves the space
 * instead of shifting the row.
 *
 * A plain server component on purpose: `<picture>` with AVIF + WebP sources is
 * the whole behaviour, and the admin mascot override does not apply to decor.
 */
export function BrandImage({
  asset,
  className,
  sizes,
  priority = false,
}: {
  asset: BrandIllustrationId;
  /** The box: width/height/object-fit classes. The image fills it. */
  className?: string;
  /** `sizes` for the `w` descriptors — pass the real rendered width. */
  sizes: string;
  priority?: boolean;
}): React.JSX.Element {
  const data = BRAND_ILLUSTRATIONS[asset];
  const fallback = brandFallback(data);
  const priorityProps = (priority ? { fetchpriority: 'high' } : {}) as unknown as React.ImgHTMLAttributes<HTMLImageElement>;

  return (
    <picture className={cn('block', className)}>
      <source type="image/avif" srcSet={brandSrcSet(data, 'avif')} sizes={sizes} />
      <source type="image/webp" srcSet={brandSrcSet(data, 'webp')} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element -- content-hashed
          static derivative; next/image would re-encode it and drop the hash. */}
      <img
        src={fallback.path}
        width={fallback.width}
        height={fallback.height}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        loading={priority ? 'eager' : 'lazy'}
        {...priorityProps}
        className="h-full w-full object-contain"
      />
    </picture>
  );
}
