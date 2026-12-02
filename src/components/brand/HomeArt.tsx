import { HOMEPAGE_ART, type HomepageArtId } from '@/lib/homepageArt';
import { cn } from '@/utils/cn';

/**
 * HomeArt — one production reference-homepage layer from the NK 2.0 artwork set.
 *
 * The registry (`src/lib/homepageArt.ts`) is generated from the Codex
 * production package and every file is content hashed, so a re-export is a new
 * filename and a new entry, never a silent swap. Lettering and simple layers
 * are outlined SVG (no webfont at runtime) and illustration is optimized WebP.
 *
 * Every placement in the reference composition is decorative — the live Thai
 * copy, the CTA, the prices and the headings are real DOM — so the image is
 * `alt=""` + `aria-hidden` and the box is sized by `className`. The intrinsic
 * width/height reserve the layer's space before the decode, so a slow or failed
 * image costs decoration and never shifts the layout.
 *
 * A plain server component on purpose: there is no admin override for the
 * scene art (the mascot override is handled by MascotArt / NavBrandMark, which
 * read the shop owner's upload).
 */
export function HomeArt({
  asset,
  className,
  priority = false,
}: {
  asset: HomepageArtId;
  /** Positioning and box. The image fills the box (`object-contain`). */
  className?: string;
  /** Above-the-fold layer: eager + high priority, never lazy. */
  priority?: boolean;
}): React.JSX.Element {
  const art = HOMEPAGE_ART[asset];
  const priorityProps: React.ImgHTMLAttributes<HTMLImageElement> = priority
    ? { fetchPriority: 'high' }
    : {};

  return (
    /* eslint-disable-next-line @next/next/no-img-element -- content-hashed
       static derivative; next/image would re-encode it and drop the hash. */
    <img
      src={art.src}
      width={art.width}
      height={art.height}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      {...priorityProps}
      className={cn('pointer-events-none block select-none object-contain', className)}
    />
  );
}
