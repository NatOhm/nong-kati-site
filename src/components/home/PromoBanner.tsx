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
 * pink base, its cream dot overlay, the cloud shelf, the clapperboard and its
 * popcorn, Sleeping V2 on her pillow with the sleep flourish, hearts, then the
 * copy. The headline is GT-07 lettering (desk-wide on desktop, two lines on a
 * phone) with its own ribbon, and GT-08 is the desktop campaign badge.
 *
 * Composition (correction 15): the lettering, its ribbon, the live sentence and
 * the CTA are ONE flow column on both breakpoints — the lockup (lettering +
 * ribbon) can then never drift from the copy, and a taller sentence pushes the
 * button instead of landing on it. Every scene layer is placed inside the pink
 * blob's own painted silhouette (measured from the artwork's alpha), so nothing
 * is cut by the band's rectangular edge and the silhouette stays organic.
 *
 * The live campaign stays the owner's: the CTA and its destination come from
 * `promoBanner` settings, and the headline falls back to real text whenever an
 * administrator has written something other than the approved artwork line —
 * so the artwork can never silently replace edited campaign copy.
 */
const APPROVED_HEADLINE = 'ดูหนัง ดูซีรีส์ ได้แบบจุใจ';

/** In-page anchor for the mobile taskbar's โปรโมชั่น item (`/#promo`). A const,
 *  not a literal attribute: components must not hardcode DOM ids (R6) — this
 *  one is read through `id={…}` so a future twin mount could not dupe it. */
export const PROMO_ANCHOR_ID = 'promo';

export function PromoBanner({ settings }: { settings: PromoBannerSettings }): React.JSX.Element | null {
  if (!promoBannerVisible(settings)) return null;

  const showCta = hasPromoBannerCta(settings);
  const isExternal = showCta && !settings.ctaHref.startsWith('/');
  const usesApprovedArtwork = settings.headline.trim() === APPROVED_HEADLINE;
  const ctaClass =
    /* One button height on every breakpoint: at 46px the desktop CTA reached
       the pink's lower edge, while the band's fixed height left no room to
       move the whole column up without pushing the lettering out of the top. */
    'nk-promo-cta-btn nk-t-cta nk-cta-orange transition-smart inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full px-5 text-sm font-extrabold text-white active:scale-95 md:px-6';

  return (
    /* `#promo` is the taskbar's โปรโมชั่น destination (/#promo): a real in-page
       target on the storefront, never a 404 route. */
    <section
      id={PROMO_ANCHOR_ID}
      className="nk-promo-section scroll-mt-20 px-2 py-3 md:px-6 md:py-6"
    >
      <div className="nk-promo relative mx-auto max-w-[1240px]">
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

          <HomeArt asset="environment-cream-cloud" className="nk-promo-cloud absolute" />
          <HomeArt asset="he-03-popcorn-loose" className="nk-promo-popcorn absolute" />
          <HomeArt asset="he-03-clapperboard" className="nk-promo-clapper absolute" />
          <HomeArt asset="mascot-sleep-v2" className="nk-promo-sleep absolute" />
          <HomeArt asset="promo-sleep-flourish" className="nk-promo-flourish absolute" />
          <HomeArt asset="he-04-pink-heart" className="nk-promo-heart-a absolute" />
          <HomeArt asset="he-04-cream-heart" className="nk-promo-heart-b absolute" />

          {/* The badge is the only lettering layer that stays in the scene: the
              reference draws it as a sticker on the band's upper right. */}
          <HomeArt asset="gt-08-promo-badge" className="nk-promo-badge absolute" />
        </div>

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
                : 'text-xl font-extrabold leading-tight text-[#8a2b3f] md:max-w-[22ch] md:text-[2rem]'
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
