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
    <section className="px-4 py-5 md:px-8 md:py-7">
      <div
        className={cn(
          'mx-auto max-w-5xl overflow-hidden rounded-3xl border border-line-subtle p-5 shadow-clay md:p-8',
          settings.tone === 'peach' ? 'promo-peach' : 'promo-coral',
        )}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-8">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold leading-snug text-fg md:text-2xl">
              {settings.headline}
            </h2>
            {settings.body && (
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-fg-secondary">
                {settings.body}
              </p>
            )}
            {showCta && (
              <div className="mt-4 md:mt-5">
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

          <BrandImage
            asset="sleep"
            className="mx-auto h-auto w-[200px] shrink-0 md:mx-0 md:w-[320px]"
            sizes="(min-width: 768px) 320px, 200px"
          />
        </div>
      </div>
    </section>
  );
}
