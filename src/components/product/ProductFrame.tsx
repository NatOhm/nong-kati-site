'use client';

import { useEffect, useState } from 'react';

import { useTheme } from '@/providers/ThemeProvider';
import {
  PRODUCT_FRAME_BACKGROUND_CLASS,
  PRODUCT_FRAME_BACKGROUND_THEME_CLASS,
  PRODUCT_FRAME_INTRINSIC_SIZE,
  frameFallbackSource,
  frameSrcSet,
  type ProductFramePresetId,
  type ProductFrameTheme,
} from '@/lib/productFrames';
import { cn } from '@/utils/cn';

export interface ProductFrameProps {
  /** Resolved preset, or null when this product must render unframed. */
  presetId: ProductFramePresetId | null;
  imageUrl: string | null | undefined;
  /** The product's own accessible name — rendered exactly once. */
  alt: string;
  /** Real rendered slot width, for `srcset` selection. */
  sizes: string;
  /** Box classes for the square slot. */
  className?: string;
  /** Unframed image classes — the current card treatment. */
  imageClassName?: string;
  priority?: boolean;
  /** Rendered when there is no usable image (the existing category art). */
  fallback?: React.ReactNode;
  /**
   * Admin preview only: render a specific theme's overlay regardless of the
   * page theme, so both approved frames can be shown side by side. The
   * storefront never passes this.
   */
  themeOverride?: ProductFrameTheme;
}

/**
 * The unframed product image — the treatment every card already had.
 * Admin-uploaded sources live behind /api/v1/images or arrive as inline data
 * URLs, so next/image has no remote pattern for them and cannot optimize them.
 */
function PlainProductImage({
  src,
  alt,
  className,
  priority,
}: {
  src: string;
  alt: string;
  className?: string;
  priority: boolean;
}): React.JSX.Element {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- admin-upload source; no remote pattern exists for next/image
    <img
      src={src}
      alt={alt}
      className={className}
      loading={priority ? 'eager' : 'lazy'}
      {...(priority ? { fetchPriority: 'high' as const } : {})}
    />
  );
}

/**
 * The overlay <img> in its own function so the `no-img-element` suppression
 * sits at statement level, directly above the element it applies to.
 *
 * Content-hashed static derivative: next/image would re-encode it (dropping the
 * hash and the byte-identical URL that lets a grid share one request), and the
 * derivative is already the optimal encode the creative pipeline approved.
 */
function FrameOverlay({
  presetId,
  theme,
  sizes,
  fallbackPath,
  priority,
  onError,
}: {
  presetId: ProductFramePresetId;
  theme: ProductFrameTheme;
  sizes: string;
  fallbackPath: string;
  priority: boolean;
  onError: () => void;
}): React.JSX.Element {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- content-hashed static derivative; next/image would re-encode it and drop the hash
    <img
      src={fallbackPath}
      srcSet={frameSrcSet(presetId, theme)}
      sizes={sizes}
      width={PRODUCT_FRAME_INTRINSIC_SIZE}
      height={PRODUCT_FRAME_INTRINSIC_SIZE}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      onError={onError}
      className="pointer-events-none absolute inset-0 z-[2] h-full w-full object-contain"
    />
  );
}

/**
 * ProductFrame — four independent layers, in order:
 *
 *   1. theme-aware, preset-specific backing plate (CSS `dark:` pairs → no
 *      flash; each preset keeps its approved dark hue);
 *   2. a soft neutral logo surface (kept subtle so it never becomes a
 *      second, competing card);
 *   3. the product's own image, contained inside the central 60% × 60% safe
 *      area, original colours and proportions untouched;
 *   4. the transparent seasonal overlay, full square canvas, `aria-hidden`
 *      and `pointer-events-none`.
 *
 * The overlay is a single `<img>` with a five-width `srcset`; the browser picks
 * the smallest approved derivative that satisfies the rendered slot and DPR, so
 * a 124 px card never receives the 512 px file and a grid of identical tiles
 * shares one URL.
 *
 * Theme: the overlay exists twice (light + dark). Only the active theme's file
 * is ever requested — the overlay is rendered after mount, once `useTheme()`
 * has adopted the real theme. Until then the plate and the logo render alone:
 * no wrong-theme frame is painted, and both overlays are not fetched "just in
 * case".
 *
 * Failure: if the overlay 404s or fails to decode, it is dropped and the
 * product image stays exactly where it was. A decorative miss never hides a
 * real product.
 */
export function ProductFrame({
  presetId,
  imageUrl,
  alt,
  sizes,
  className,
  imageClassName,
  priority = false,
  fallback,
  themeOverride,
}: ProductFrameProps): React.JSX.Element {
  const { theme: activeTheme } = useTheme();
  const theme = themeOverride ?? activeTheme;
  const [mounted, setMounted] = useState(false);
  const [overlayFailed, setOverlayFailed] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // A new preset or theme is a new overlay; a previous failure must not
  // suppress it.
  useEffect(() => {
    setOverlayFailed(false);
  }, [presetId, theme]);

  const plainImage = imageUrl ? (
    <PlainProductImage
      src={imageUrl}
      alt={alt}
      className={cn('h-full w-full object-cover', imageClassName)}
      priority={priority}
    />
  ) : (
    fallback
  );

  if (!presetId || !imageUrl) {
    return <>{plainImage}</>;
  }

  const showOverlay = mounted && !overlayFailed;
  const fallbackSource = frameFallbackSource(presetId, theme);

  // PF-R05: a preview pins the plate to the theme it is showing. Without an
  // override we keep the CSS `dark:` pair, which is correct before hydration;
  // with one, the `dark` class belongs to the admin page, not the preview.
  const backgroundClass = themeOverride
    ? PRODUCT_FRAME_BACKGROUND_THEME_CLASS[presetId][themeOverride]
    : PRODUCT_FRAME_BACKGROUND_CLASS[presetId];

  return (
    <div
      className={cn('relative h-full w-full overflow-hidden', backgroundClass, className)}
      data-product-frame={presetId}
      data-product-frame-theme={theme}
    >
      {/* Layer 2 — neutral logo plate. Geometry is unchanged (68% wide, so it
          still sits just inside the frame's inner line and never crowds the
          central 60% safe area); only its weight changed (PF-R2). At 70% the
          light plate read as a second card behind the logo, and on dark the
          40% clay-800 fill doubled the seasonal matte. Now the backing is a
          soft neutral haze: enough to hold a transparent or dark logo, not
          enough to become a tile of its own. */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-[16%] z-0 rounded-[22%]',
          themeOverride === 'dark'
            ? 'bg-clay-100/10'
            : themeOverride === 'light'
              ? 'bg-surface/45'
              : 'bg-surface/45 dark:bg-clay-100/10',
        )}
      />

      {/* Layer 3 — the product image, contained in the central 60% × 60%. */}
      <div className="absolute inset-[20%] z-[1] flex items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- admin-upload source; the frame must not re-encode the product's own artwork */}
        <img
          src={imageUrl}
          alt={alt}
          className={cn(
            'h-full w-full object-contain transition-transform duration-moderate ease-out-quart',
            imageClassName,
          )}
          loading={priority ? 'eager' : 'lazy'}
          {...(priority ? { fetchPriority: 'high' as const } : {})}
        />
      </div>

      {/* Layer 4 — seasonal overlay, entire square canvas preserved. */}
      {showOverlay && (
        <FrameOverlay
          presetId={presetId}
          theme={theme}
          sizes={sizes}
          fallbackPath={fallbackSource.path}
          priority={priority}
          onError={() => setOverlayFailed(true)}
        />
      )}
    </div>
  );
}
