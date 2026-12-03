import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { hasPromoBannerCta, promoBannerVisible, type PromoBannerSettings } from '@/lib/promoBanner';

/**
 * Homepage promotional band — the reference's pink campaign strip.
 *
 * Disabled or unconfigured → `null`, exactly as before: no band, no gap, no
 * placeholder. The section only exists while the shop runs a campaign.
 *
 * Layer order follows the production handoff: the breakpoint-specific organic
 * pink base, its cream dot overlay, Sleeping V2 on her pillow with the sleep
 * flourish, hearts, popcorn and the clapperboard, then the cloud foreground.
 * The headline is GT-07 lettering (desk-wide on desktop, two lines on a phone)
 * with its own ribbon, and GT-08 is the desktop campaign badge.
 *
 * The live campaign stays the owner's: the CTA and its destination come from
 * `promoBanner` settings, and the headline falls back to real text whenever an
 * administrator has written something other than the approved artwork line —
 * so the artwork can never silently replace edited campaign copy.
 */
const APPROVED_HEADLINE = 'ดูหนัง ดูซีรีส์ ได้แบบจุใจ';

export function PromoBanner({ settings }: { settings: PromoBannerSettings }): React.JSX.Element | null {
  if (!promoBannerVisible(settings)) return null;

  const showCta = hasPromoBannerCta(settings);
  const isExternal = showCta && !settings.ctaHref.startsWith('/');
  const usesApprovedArtwork = settings.headline.trim() === APPROVED_HEADLINE;
  const ctaClass =
    'transition-smart inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-peach-500 px-6 text-sm font-bold text-white shadow-clay-brand hover:bg-peach-400 active:scale-95 active:shadow-clay-press';

  return (
    <section className="px-3 py-4 md:px-8 md:py-8">
      <div className="nk-promo relative mx-auto max-w-[1200px] overflow-hidden rounded-[26px] md:rounded-[32px]">
        <div aria-hidden="true" className="absolute inset-0">
          <HomeArt
            asset="promo-pink-base-mobile"
            className="absolute inset-0 h-full w-full object-fill md:hidden"
          />
          <HomeArt
            asset="promo-pink-base-desktop"
            className="absolute inset-0 hidden h-full w-full object-fill md:block"
          />
          <HomeArt
            asset="promo-cream-dots-mobile"
            className="absolute inset-0 h-full w-full md:hidden"
          />
          <HomeArt
            asset="promo-cream-dots-desktop"
            className="absolute inset-0 hidden h-full w-full md:block"
          />

          <HomeArt asset="he-04-pink-heart" className="nk-promo-heart-a absolute" />
          <HomeArt asset="he-04-cream-heart" className="nk-promo-heart-b absolute" />
          <HomeArt asset="he-03-popcorn-loose" className="nk-promo-popcorn absolute" />
          <HomeArt asset="he-03-clapperboard" className="nk-promo-clapper absolute" />
          <HomeArt asset="promo-sleep-flourish" className="nk-promo-flourish absolute" />
          <HomeArt asset="mascot-sleep-v2" className="nk-promo-sleep absolute" />
          <HomeArt asset="environment-cream-cloud" className="nk-promo-cloud absolute" />

          {usesApprovedArtwork && (
            <>
              <HomeArt
                asset="gt-07-promo-headline-desktop"
                className="nk-promo-headline-desktop absolute"
              />
              <HomeArt
                asset="gt-07-promo-headline-mobile"
                className="nk-promo-headline-mobile absolute"
              />
            </>
          )}
          <HomeArt asset="gt-07-promo-ribbon" className="nk-promo-ribbon absolute" />
          <HomeArt asset="gt-08-promo-badge" className="nk-promo-badge absolute" />
        </div>

        <div className="nk-promo-copy relative z-10">
          {/* When the owner's headline IS the approved line, GT-07 supplies the
              lettering and the h2 stays as the accessible name. Any other
              headline is rendered as real text, so edited campaign copy is
              never replaced by artwork. */}
          <h2
            className={
              usesApprovedArtwork
                ? 'sr-only'
                : 'text-xl font-extrabold leading-tight text-[#8a2b3f] md:max-w-[22ch] md:text-[2rem]'
            }
          >
            {settings.headline}
          </h2>
          {settings.body && (
            <p className="mt-1 max-w-[30ch] self-end text-right text-[10px] leading-snug text-[#7a3a45] md:mt-0 md:max-w-[24ch] md:self-auto md:text-left md:text-[11px] md:leading-snug">
              {settings.body}
            </p>
          )}
          {showCta && (
            <div className="mt-2 md:mt-0 md:shrink-0">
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
