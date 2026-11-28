import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';

import { BrandImage } from '@/components/brand/BrandImage';
import { hasPromoBannerCta, promoBannerVisible, type PromoBannerSettings } from '@/lib/promoBanner';
import { cn } from '@/utils/cn';

/**
 * Homepage promotional banner (D16).
 *
 * Disabled or unconfigured → `null`: no empty section, no reserved gap, no
 * placeholder. The artwork is the approved Sleeping V2 raster and is purely
 * decorative (`aria-hidden` inside BrandImage); headline, body and CTA are
 * plain text from settings, never HTML.
 *
 * Narrow layout (2026-11-26 refinement): the phone banner is a compact card,
 * not the desktop stack squeezed into 390 px. Copy sits on the left, the
 * Sleeping V2 art shrinks to 108 px beside it, and the CTA runs underneath —
 * the approved narrow promo composition. Nothing is truncated: the headline
 * and body keep their `promoBanner` caps (80/200) and wrap in full, so a long
 * body makes the card taller rather than losing text. From `md` up the
 * original 320 px art, wider padding and side-by-side CTA return untouched.
 *
 * A CTA renders only when it has BOTH a label and a validated destination
 * (`safeCtaHref` already dropped anything that is not an internal path or an
 * http(s) URL). Internal destinations are Next links; external ones open in a
 * new tab with `noreferrer noopener`.
 */
export function PromoBanner({ settings }: { settings: PromoBannerSettings }): React.JSX.Element | null {
  if (!promoBannerVisible(settings)) return null;

  const showCta = hasPromoBannerCta(settings);
  const isExternal = showCta && !settings.ctaHref.startsWith('/');
  const ctaClass =
    'transition-smart inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-peach-700 px-6 text-sm font-bold text-white shadow-clay-sm hover:bg-peach-800 dark:bg-peach-400 dark:text-clay-900 dark:hover:bg-peach-300';

  return (
    <section className="px-4 py-3 md:px-8 md:py-7">
      <div
        className={cn(
          // IS-04: the banner shares the stage's 1200px content width so the
          // lower page does not narrow after the product grid.
          'relative mx-auto max-w-[1200px] overflow-hidden rounded-3xl border border-line-subtle p-4 shadow-clay md:p-8',
          settings.tone === 'peach' ? 'promo-peach' : 'promo-coral',
        )}
      >
        {/* PA-07: Sleeping V2 rests on a soft dotted dawn. Both layers are paint
            over the configurable band colour, so an administrator tone or
            content change moves the ground and leaves the ornament alone. */}
        <span aria-hidden="true" className="promo-dawn" />
        <span aria-hidden="true" className="promo-glow" />

        <div className="relative z-10 flex items-start gap-3 md:flex-row md:items-center md:gap-8">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-snug text-fg md:text-2xl">
              {settings.headline}
            </h2>
            {settings.body && (
              <p className="mt-1.5 max-w-prose text-xs leading-relaxed text-fg-secondary md:mt-2 md:text-sm">
                {settings.body}
              </p>
            )}
          </div>

          <span className="relative shrink-0">
            <BrandImage
              asset="sleep"
              className="h-auto w-[108px] md:mx-0 md:w-[320px]"
              sizes="(min-width: 768px) 320px, 108px"
            />
            {/* The approved heart sits beside the sleeping pose, clear of the
                copy column and never over a control. */}
            <BrandImage
              asset="decor-vol1-04"
              className="pointer-events-none absolute -right-1 top-0 hidden h-6 w-6 md:block md:-right-3 md:h-8 md:w-8"
              sizes="32px"
            />
          </span>
        </div>

        {showCta && (
          <div className="relative z-10 mt-3 md:mt-5">
            {isExternal ? (
              <a
                href={settings.ctaHref}
                target="_blank"
                rel="noreferrer noopener"
                className={ctaClass}
              >
                <ShoppingCart size={18} aria-hidden="true" />
                {settings.ctaLabel}
                <ArrowRight size={18} aria-hidden="true" />
              </a>
            ) : (
              <Link href={settings.ctaHref} className={ctaClass}>
                <ShoppingCart size={18} aria-hidden="true" />
                {settings.ctaLabel}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
