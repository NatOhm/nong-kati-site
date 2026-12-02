import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { HeroMascotPoke } from '@/components/home/HeroMascotPoke';
import type { TrustBadgesSettings } from '@/lib/trustBadges';


/**
 * Homepage hero — NK 2.0 reference reproduction (2026-12-02).
 *
 * The supplied flat reference is the target, so this stage is built from the
 * production layer set rather than redrawn: the organic peach/strawberry
 * backgrounds, the pink polka disc, the television, the plush seating, the
 * approved Hero Mascot V2, the entertainment props, the floating app tiles,
 * the Cloud Bank V3 foreground and the cream foreground sit in ONE
 * absolutely-positioned scene, in the reference's back-to-front order.
 *
 * Two art directions, one markup: `.nk-hero-*` positions every layer for
 * phones and re-lays them out from `md` up (globals.css). The scene is paint
 * only — no transform lands on an ancestor of the sticky chrome.
 *
 * What stays live and independent of the artwork:
 *   · the `<h1>` (the graphic lettering is decorative; the Thai words remain
 *     real text for search engines and screen readers),
 *   · the supporting copy, the starting price and the CTA target,
 *   · the shop's mascot override (`HeroMascotPoke` still reads the upload),
 *   · the admin-managed trust badges, which the reference draws INSIDE the
 *     stage (three compact chips) instead of as a separate strip.
 *
 * The reference's double-cushion look is deliberately avoided: Hero Mascot V2
 * already carries its cushion, so the plush seat is placed lower and wider and
 * reads as the chair behind the pose, never as a second cushion under it.
 */
export function HeroStage({
  price,
  trust,
}: {
  price: number | null;
  trust?: TrustBadgesSettings | undefined;
}): React.JSX.Element {
  const hasPrice = typeof price === 'number' && Number.isFinite(price) && price > 0;
  // The reference draws three trust chips under the CTA. They stay the shop's
  // own admin-edited badges (title + icon meaning), just capped to three.
  const trustItems = trust?.enabled === false ? [] : (trust?.items ?? []).slice(0, 3);

  return (
    <section className="nk-hero relative px-2 pt-2 md:px-6 md:pt-4">
      <div className="nk-hero-panel relative mx-auto max-w-[1240px] overflow-hidden rounded-[26px] md:rounded-[34px]">
        {/* ── Scene (paint only, front to back in DOM order) ─────────────── */}
        <div aria-hidden="true" className="nk-hero-scene absolute inset-0 overflow-hidden rounded-[inherit]">
          <HomeArt asset="he-06-strawberry-organic" className="absolute inset-0 h-full w-full object-fill" priority />
          <HomeArt asset="he-06-peach-organic" className="absolute inset-0 h-full w-full object-fill" priority />
          <HomeArt asset="he-01-pink-polka-disc" className="nk-hero-disc absolute" />
          <HomeArt asset="he-03-television" className="nk-hero-tv absolute" priority />
          <HomeArt asset="he-04-gold-ribbon" className="nk-hero-ribbon absolute" />
          <HomeArt asset="he-04-golden-star" className="nk-hero-star absolute" />
          <HomeArt asset="he-04-sparkle" className="nk-hero-sparkle absolute" />
          <HomeArt asset="he-02-plush-seat" className="nk-hero-seat absolute" priority />
          <HomeArt asset="he-03-popcorn-bucket" className="nk-hero-popcorn absolute" />
          <HomeArt asset="he-03-popcorn-loose" className="nk-hero-popcorn-loose absolute" />
          <HomeArt asset="he-05-netflix-tile" className="nk-hero-tile nk-hero-tile-netflix absolute" />
          <HomeArt asset="he-05-spotify-tile" className="nk-hero-tile nk-hero-tile-spotify absolute" />
          <HomeArt asset="he-05-disney-plus-tile" className="nk-hero-tile nk-hero-tile-disney absolute" />
          <HomeArt asset="he-05-youtube-tile" className="nk-hero-tile nk-hero-tile-youtube absolute" />
          <HomeArt asset="he-06-cloud-bank-v3" className="nk-hero-cloudbank absolute" />
          <HomeArt asset="he-06-cream-foreground" className="absolute inset-0 h-full w-full object-fill" />
        </div>

        {/* ── Live copy over the protected left column ───────────────────── */}
        <div className="nk-hero-copy relative z-10">
          <h1 className="sr-only">น้องกะทิ แอพพรีเมียม</h1>
          {/* GT-01 desktop / mobile lettering: the approved graphic headline.
              The words above stay in the DOM, so nothing depends on the image. */}
          <HomeArt
            asset="gt-01-hero-headline-desktop-r2"
            className="nk-hero-headline--desktop"
            priority
          />
          <HomeArt
            asset="gt-01-hero-headline-mobile-r2"
            className="nk-hero-headline--mobile"
            priority
          />

          <p className="nk-hero-lead mt-2 text-sm font-medium leading-snug text-clay-800 md:mt-3 md:text-lg">
            จ่ายง่าย ได้โค้ด ดูหนัง ฟังเพลง
            <br className="md:hidden" /> และอีกมากมายในที่เดียว!
          </p>

          {hasPrice && (
            <p className="mt-1.5 text-xs font-semibold text-fg-brand-strong md:text-sm">
              เริ่ม ฿{price.toLocaleString('th-TH')} · ส่งโค้ดถึงอีเมลในไม่กี่นาที
            </p>
          )}

          <Link
            href="/search"
            className="nk-hero-cta transition-smart mt-3 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-peach-500 px-6 py-2.5 text-base font-bold text-white shadow-clay-brand hover:bg-peach-400 hover:shadow-clay-lg active:scale-95 active:shadow-clay-press md:mt-4 md:px-8"
          >
            <ShoppingCart size={18} aria-hidden="true" />
            ช้อปเลย
            <ArrowRight size={18} aria-hidden="true" />
          </Link>

          {trustItems.length > 0 && (
            <ul className="nk-hero-trust mt-4 hidden gap-4 md:flex">
              {trustItems.map((badge) => (
                <li key={`${badge.order}-${badge.title}`} className="flex items-center gap-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface/80 text-[11px] font-bold text-peach-800 shadow-clay-xs">
                    <span aria-hidden="true">✓</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-bold leading-tight text-clay-800">
                      {badge.title}
                    </span>
                    {badge.desc && (
                      <span className="block text-[10px] leading-tight text-clay-700">
                        {badge.desc}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* The mascot sits on top of the scene but OUTSIDE its `aria-hidden`
            wrapper: it is the one interactive region in this stage, so it must
            stay in the accessibility tree and the tab order. It is a sibling
            of the copy column, never its wrapper. */}
        <div className="nk-hero-mascot absolute">
          <HeroMascotPoke />
        </div>
      </div>
    </section>
  );
}
