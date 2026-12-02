'use client';

import { useState } from 'react';

import { HamsterFace } from '@/components/ui/ClayIcons';
import { brandFallback, brandSrcSet } from '@/lib/brandAssets';
import { BRAND_ILLUSTRATIONS } from '@/lib/brandIllustrations';
import { useMascotUrl } from '@/providers/MascotProvider';
import { cn } from '@/utils/cn';

/**
 * The site's built-in brand mark — the approved `mascot-base` master (rev 3),
 * the same artwork the admin shell and the login card use, instead of a
 * second, icon-only hamster face that only the navbar drew.
 *
 * Two surfaces render it: the header lockup and the footer signature. They share
 * this one component so the artwork, the plate-less box and the admin-upload
 * branch can never drift apart again — the footer used to draw the pre-raster
 * ClayIcons `HamsterMascot` SVG while the header drew the approved master.
 *
 * Size, plate removal and the 0.5px optical lift stay exactly where PA-R03 put
 * them (`.nav-brand-mark` / `.nav-brand-optical`), so the header bar, the
 * navigation and the 44px menu target are untouched. The footer passes
 * `size={38}`: PA-R03 measured that signature at 38px and the footer composition
 * is preserved exactly, while the header keeps its 38/31px responsive box.
 *
 * The shop owner's upload still wins, exactly as before (SiteMascot's old
 * branch): an uploaded mark replaces the illustration at the same box and in its
 * own orientation. A failed decode degrades to the clay SVG face: the lockup can
 * lose the illustration, never the brand.
 */
const MARK = BRAND_ILLUSTRATIONS['mascot-base'];

export function NavBrandMark({ size }: { size?: number | undefined }): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const mascotUrl = useMascotUrl();

  // A pinned box (the footer) wins over `.nav-brand-mark`'s responsive width
  // through the inline style; the header passes no size and keeps the CSS.
  const box = size ? { width: size, height: size } : undefined;

  if (mascotUrl) {
    return (
      // Upstream uploads are content-addressed and immutable — plain img is
      // correct here (next/image adds nothing for an admin upload served from
      // an API route).
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={mascotUrl}
        alt=""
        aria-hidden="true"
        width={size ?? 38}
        height={size ?? 38}
        style={box}
        className="nav-brand-mark nav-brand-optical object-contain"
      />
    );
  }

  if (failed) {
    return (
      <HamsterFace
        size={size ?? 38}
        className="nav-brand-mark nav-brand-optical"
      />
    );
  }

  const image = brandFallback(MARK);

  return (
    <picture className={cn('block', 'nav-brand-mark nav-brand-optical')} style={box}>
      <source type="image/avif" srcSet={brandSrcSet(MARK, 'avif')} sizes="38px" />
      <source type="image/webp" srcSet={brandSrcSet(MARK, 'webp')} sizes="38px" />
      {/* eslint-disable-next-line @next/next/no-img-element -- content-hashed
          static derivative; next/image would re-encode it and drop the hash. */}
      <img
        src={image.path}
        width={image.width}
        height={image.height}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        className="h-full w-full object-contain"
        onError={() => setFailed(true)}
      />
    </picture>
  );
}
