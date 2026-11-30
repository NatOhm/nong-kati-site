'use client';

import { useEffect, useRef, useState } from 'react';

import {
  HamsterCelebrating,
  HamsterFace,
  HamsterMascot,
  HamsterWorried,
} from '@/components/ui/ClayIcons';
import { SiteMascot } from '@/components/ui/SiteMascot';
import { BRAND_ASSETS, brandFallback, brandSrcSet, type BrandAssetId } from '@/lib/brandAssets';
import { useMascotUrl } from '@/providers/MascotProvider';
import { cn } from '@/utils/cn';

/**
 * MascotArt — an approved raster illustration, with every fallback the site
 * needs for it to be safe.
 *
 * Three rules, in order:
 *
 * 1. **The admin override wins.** `appearance.mascotUrl` (SiteMascot) still
 *    replaces every built-in mascot, exactly as before; a raster illustration
 *    never overrides the shop owner's upload.
 * 2. **The raster is a display derivative, never a master.** Sizes and paths
 *    come from `src/lib/brandAssets.ts`, which only ever names files under
 *    `/brand/`. `alt=""` + `aria-hidden` because every illustration sits next
 *    to the heading it illustrates, or is pure decoration (the same contract
 *    the SVG mascots had).
 * 3. **A failed decode degrades to the SVG it replaced**, at the same box, so a
 *    missing or broken file is a missing decorative image — not an empty hole
 *    with the alt text of a broken image, and not a layout shift (the box is
 *    sized by `className`, and the intrinsic `width`/`height` match the file).
 *
 * The AVIF/WebP `<source>` pair is chosen by the browser; `src` is the largest
 * WebP so the `<img>` alone is still correct in any engine without `<picture>`
 * source support. Theme independence is deliberate: the artwork is transparent
 * and reads on both surfaces, so there is no dark-mode variant to drift.
 */
export function MascotArt({
  asset,
  className,
  sizes,
  priority = false,
  fallbackSize = 64,
  facesLeft = false,
}: {
  asset: BrandAssetId;
  /** Box + animation classes. The box must be sized here; the image fills it. */
  className?: string;
  /** `sizes` for the `w` descriptors — pass the real rendered width. */
  sizes: string;
  /** Above-the-fold artwork: eager + high priority, never lazy. */
  priority?: boolean;
  /** Size for the SVG fallback / admin override. */
  fallbackSize?: number;
  /**
   * Present this pose facing the copy on its left. Only the hero asks for it:
   * the owner's approved storefront draws the hero with the popcorn on the
   * right, the remote in the left paw and the gaze toward the headline, which
   * is this master mirrored. The other three poses already look the way they
   * are drawn, so the flip is opt-in and never global.
   */
  facesLeft?: boolean;
}): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const override = useMascotUrl();

  // An image that failed BEFORE hydration fired no error the handler could
  // see (the server HTML is served first, the request fails in that window, and
  // React only attaches onError later). Re-check once after mount: a complete
  // image with no intrinsic width is a failed decode, so swap to the SVG now
  // instead of leaving a broken picture on the page.
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  if (override) {
    return <SiteMascot size={fallbackSize} className={className ?? ''} />;
  }

  if (failed) {
    return <SvgFallback asset={asset} size={fallbackSize} className={className ?? ''} />;
  }

  const data = BRAND_ASSETS[asset];
  const fallback = brandFallback(data);
  // React 19 knows `fetchPriority`; passing the lowercase DOM spelling makes
  // it log "Invalid DOM property" on every render.
  const priorityProps: React.ImgHTMLAttributes<HTMLImageElement> = priority
    ? { fetchPriority: 'high' }
    : {};
  return (
    <picture className={cn('block', className)}>
      <source type="image/avif" srcSet={brandSrcSet(data, 'avif')} sizes={sizes} />
      <source type="image/webp" srcSet={brandSrcSet(data, 'webp')} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element -- a hashed static
          SVG-free raster with an explicit srcset; next/image would re-optimize
          an already-optimized derivative and lose the content-hashed name. */}
      {/* PI-R01 (rev 2) — the approved storefront draws the hero facing the
          headline: popcorn on the viewer's right, remote in the viewer's left
          paw. The master PNG is the opposite way round (popcorn left, remote
          right), so the hero slot mirrors it back with a presentational flip.
          The flip lives on the <img>, not the <picture>, so the poke
          animation's own `transform` cannot cancel it, and the admin-override
          branch above is never transformed — an upload keeps its own
          orientation. */}
      <img
        ref={imgRef}
        src={fallback.path}
        width={fallback.width}
        height={fallback.height}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        loading={priority ? 'eager' : 'lazy'}
        {...priorityProps}
        className={cn('h-full w-full object-contain', facesLeft && '-scale-x-100')}
        onError={() => setFailed(true)}
      />
    </picture>
  );
}

/** The functional SVG each asset replaced — kept as the no-JS-free fallback. */
function SvgFallback({
  asset,
  size,
  className,
}: {
  asset: BrandAssetId;
  size: number;
  className?: string;
}): React.JSX.Element {
  const box = className ?? '';
  if (asset === 'hero') return <HamsterMascot size={size} className={box} />;
  if (asset === 'shopping') return <HamsterFace size={size} className={box} />;
  if (asset === 'payment') return <HamsterWorried size={size} className={box} />;
  return <HamsterCelebrating size={size} className={box} />;
}
