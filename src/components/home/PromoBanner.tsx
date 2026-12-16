import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';

import { cn } from '@/utils/cn';
import { HomeArt } from '@/components/brand/HomeArt';
import { HomePromoBadge, HomeScene } from '@/components/brand/HomeScene';
import { hasPromoBannerCta, promoBannerVisible, type PromoBannerSettings } from '@/lib/promoBanner';

const APPROVED_HEADLINE = 'ดูหนัง ดูซีรีส์ ได้แบบจุใจ';

/** In-page anchor for the mobile taskbar's โปรโมชั่น item (`/#promo`). A const,
 *  not a literal attribute: components must not hardcode DOM ids (R6) — this
 *  one is read through `id={…}` so a future twin mount could not dupe it. */
export const PROMO_ANCHOR_ID = 'promo';

export function PromoBanner({
  settings,
  artwork,
}: {
  settings: PromoBannerSettings;
  artwork?: string | null | undefined;
}): React.JSX.Element | null {
  if (!promoBannerVisible(settings)) return null;

  const showCta = hasPromoBannerCta(settings);
  const isExternal = showCta && !settings.ctaHref.startsWith('/');
  const usesApprovedArtwork = settings.headline.trim() === APPROVED_HEADLINE;
  const ctaClass =
    /* One button height on every breakpoint: at 46px the desktop CTA reached
       the pink's lower edge, while the band's fixed height left no room to
       move the whole column up without pushing the lettering out of the top. */
    'nk-promo-cta-btn nk-t-cta nk-cta-orange transition-smart inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full px-5 text-sm font-bold active:scale-95 md:px-6';

  return (
    /* `#promo` is the taskbar's โปรโมชั่น destination (/#promo): a real in-page
       target on the storefront, never a 404 route. */
    <section
      id={PROMO_ANCHOR_ID}
      className="nk-promo-section scroll-mt-20 px-2 py-3 md:px-6 md:py-6"
    >
      <div className={cn('nk-promo relative mx-auto max-w-[1240px]', artwork && 'nk-promo--custom')}>
        {artwork ? (
          // eslint-disable-next-line @next/next/no-img-element -- local validated campaign art
          <img src={artwork} alt="" loading="lazy" className="nk-promo-custom-art pointer-events-none absolute object-contain" />
        ) : (
          <>
            <HomeScene scene="promo" className="nk-v2-promo-scene absolute inset-0" />
            <HomePromoBadge />
          </>
        )}

        <div className="nk-promo-copy relative z-10">
          <div aria-hidden="true" className="nk-promo-lockup">
            {usesApprovedArtwork && (
              <>
                <HomeArt
                  asset="gt-07-promo-headline-desktop"
                  className="nk-promo-headline-desktop"
                />
                <HomeArt
                  asset="gt-07-promo-headline-mobile"
                  className="nk-promo-headline-mobile"
                />
              </>
            )}
            <HomeArt asset="gt-07-promo-ribbon" className="nk-promo-ribbon-flow" />
          </div>
          {/* When the owner's headline IS the approved line, GT-07 supplies the
              lettering and the h2 stays as the accessible name. Any other
              headline is rendered as real text, so edited campaign copy is
              never replaced by artwork. */}
          <h2
            className={
              usesApprovedArtwork
                ? 'sr-only'
                : 'nk-promo-live-headline nk-t-step font-bold leading-tight'
            }
          >
            {settings.headline}
          </h2>
          {settings.body && (
            <p className="nk-promo-body">
              {settings.body}
            </p>
          )}
          {showCta && (
            <div className="nk-promo-cta">
              {isExternal ? (
                <a
                  href={settings.ctaHref}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={ctaClass}
                >
                  <ShoppingCart size={17} aria-hidden="true" />
                  {settings.ctaLabel}
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
              ) : (
                <Link href={settings.ctaHref} className={ctaClass}>
                  <ShoppingCart size={17} aria-hidden="true" />
                  {settings.ctaLabel}
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
