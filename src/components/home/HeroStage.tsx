import Link from 'next/link';
import { ArrowRight, ShoppingCart, Sparkles } from 'lucide-react';

import { BrandImage } from '@/components/brand/BrandImage';
import { HeroMascotPoke } from '@/components/home/HeroMascotPoke';

/**
 * Homepage stage — Immersive Storefront 02, repainted by Premium Art
 * Direction 03 (PI-01).
 *
 * Five independent modules, so art direction can replace any one of them
 * without touching the others:
 *
 * 1. **Environment** — `.storefront-stage` sky gradient, `.stage-glow` and the
 *    two PA-03 polka layers: PA-R02's surrounding field (`.stage-texture`) and
 *    PA-R01's disc pattern + stage halo. Fixed scene colours from tokens.css,
 *    deliberately not derived from the shop's accent (D1).
 * 2. **Headline treatment** — the approved `<h1>` copy, two live spans in Mitr
 *    on one leading, with the PA-03 stroke behind the fill and the second line
 *    tilted 2° on desktop only. No text lives inside a decorative layer.
 * 3. **Artwork slot** — a reserved, intrinsic box holding the approved Hero V2
 *    derivative on its dotted disc. The art gives up space before the copy
 *    does, and the copy is a SIBLING of the art: a transformed wrapper here
 *    would become the containing block for the sticky navbar and the phone
 *    taskbar.
 * 4. **Foreground bank** — the owner-approved Cloud Bank V3 at tablet width and
 *    up. Absolutely positioned, so a failed decode costs decoration and no
 *    layout; phones keep the approved Cloud Vol. 1 pair instead.
 * 5. **Decorative marks** — approved Vol. 1/Vol. 2 pieces only (cloud, star,
 *    popcorn, confetti, crown). Each is `aria-hidden` through BrandImage and
 *    sits outside every hit area.
 *
 * Nothing here fetches, stores or decides: price and copy come from the page,
 * the CTA still points at `/search`, and the admin mascot override still wins
 * inside MascotArt.
 */
export function HeroStage({ price }: { price: number | null }): React.JSX.Element {
  // PI-01: the starting-price line is a claim about real catalogue data. When
  // the catalogue has no usable price there is nothing to claim, so the line is
  // absent rather than rendering a placeholder amount.
  const hasPrice = typeof price === 'number' && Number.isFinite(price) && price > 0;

  return (
    <section className="storefront-stage relative overflow-hidden px-2 pb-9 pt-4 md:px-8 md:pb-16 md:pt-8">
      {/* PA-R02 — the wider dot field. Behind everything, inside the stage. */}
      <span aria-hidden="true" className="stage-texture" />
      <span aria-hidden="true" className="stage-glow" />

      {/* CR-01A: `.hero-grid` owns the phone recipe (8px gutter, 4px gap, an
          exact 140/175/189px art track) and keeps the desktop split. */}
      <div className="hero-grid relative mx-auto max-w-[1200px]">
        <div className="relative z-10 min-w-0 text-left">
          {/* Phones drop the badge: IS-03's narrow stage has none, and its ~26px
              is exactly the room the larger art needs under the 562px gate. */}
          <span className="hidden items-center gap-1 rounded-full bg-surface/85 px-2.5 py-1 text-[11px] font-semibold text-fg-brand-strong shadow-clay-xs sm:inline-flex">
            <Sparkles size={12} aria-hidden="true" />
            ร้านแอพพรีเมียม ของแท้ ราคาถูก
          </span>

          {/* The approved two-line headline. `.stage-headline` paints the PA-03
              stroke BEHIND the glyphs (`paint-order: stroke fill`), and the
              second line tilts on desktop only — both are paint, so the copy
              keeps its box, its reading order and its combining marks. */}
          {/* CR-01C: two real HTML lines — cocoa, then strawberry — sharing
              one cream die-cut outline. The fills and the outline are scene
              tokens, so night swaps colour without touching a glyph. */}
          <h1 className="stage-headline mt-1 break-words font-display text-[1.7rem] font-bold leading-[1.12] text-fg sm:mt-2 sm:text-4xl md:text-[4.4rem] md:leading-[1.05] lg:text-[4.75rem]">
            <span className="stage-headline-line1 block">น้องกะทิ</span>
            <span className="stage-headline-line2 block">แอพพรีเมียม</span>
          </h1>

          {/* clay-800 in light: the measured pairing of the old
              `text-fg-secondary` (clay-700) on this warm ground is 4.17:1,
              below AA for 14px body copy. clay-800 measures 6.7:1 on
              --stage-base and stays visually secondary to the headline; dark
              mode keeps its already-passing token (8.2:1). */}
          <p className="mt-2 text-sm font-medium leading-snug text-clay-800 sm:text-base dark:text-fg-secondary">
            จ่ายง่าย ได้โค้ด ดูหนัง ฟังเพลง
            <br className="sm:hidden" /> และอีกมากมายในที่เดียว!
          </p>

          {hasPrice && (
            <p className="mt-1.5 text-xs font-semibold text-fg-brand-strong sm:text-sm">
              เริ่ม ฿{price.toLocaleString('th-TH')} · ส่งโค้ดถึงอีเมลในไม่กี่นาที
            </p>
          )}

          <Link
            href="/search"
            className="transition-smart mt-4 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-peach-500 px-7 py-2.5 text-base font-bold text-white shadow-clay-brand hover:bg-peach-400 hover:shadow-clay-lg active:scale-95 active:shadow-clay-press"
          >
            <ShoppingCart size={18} aria-hidden="true" />
            ช้อปเลย
            <ArrowRight size={18} aria-hidden="true" />
          </Link>

          {/* PA-03 punctuation: the approved Crown Vol. 2, desktop only, well
              clear of the Thai marks above it. Decorative, so it is ignored by
              assistive tech and never becomes part of the wordmark. */}
          <BrandImage
            asset="decor-vol2-03"
            className="pointer-events-none absolute -top-2 left-[13.5rem] hidden h-7 w-7 md:block md:left-[19rem] md:h-9 md:w-9"
            sizes="36px"
          />
        </div>

        {/* Artwork slot. CR-01A: the phone art is 140px at 320, 175px at 360
            and 189px from 390 up — the approved consolidation — and desktop
            keeps the concept's 364px. `.hero-art-col` takes the art track's
            exact width so the disc is a true circle, and the copy column is
            whatever the grid has left. */}
        <div className="hero-art-col relative mx-auto flex items-end justify-center">
          {/* PA-R01 halo — a soft extension of the disc pattern, desktop only. */}
          <span aria-hidden="true" className="stage-halo" />
          <span
            aria-hidden="true"
            className="stage-disc pointer-events-none absolute left-1/2 top-1/2 z-0 aspect-square w-full -translate-x-1/2 -translate-y-1/2 rounded-full"
          />

          {/* The art slot is one interactive region (IS-06): the approved art
              plus the three opt-in easter eggs, kept out of the copy column. */}
          <HeroMascotPoke />

          {/* Approved decorative marks, outside every hit area. Phones keep the
              two clouds only (IS-03): popcorn, confetti and the high star are
              desktop/tablet seasoning. */}
          <BrandImage
            asset="decor-vol1-01"
            className="pointer-events-none absolute -left-5 bottom-1 z-10 h-7 w-14 sm:-left-8 sm:h-9 sm:w-20 md:-left-16 md:bottom-4 md:h-12 md:w-24"
            sizes="(min-width: 768px) 96px, 56px"
          />
          <BrandImage
            asset="decor-vol1-01"
            className="pointer-events-none absolute -right-4 bottom-5 z-10 hidden h-6 w-12 sm:block md:-right-14 md:bottom-10 md:h-10 md:w-20"
            sizes="(min-width: 768px) 80px, 48px"
          />
          <BrandImage
            asset="decor-vol1-02"
            className="pointer-events-none absolute -left-1 top-2 z-10 hidden h-7 w-7 sm:block md:-left-10 md:top-0 md:h-10 md:w-10"
            sizes="(min-width: 768px) 40px, 28px"
          />
          <BrandImage
            asset="decor-vol1-05"
            className="pointer-events-none absolute left-1 bottom-8 z-10 hidden h-8 w-8 md:block md:left-2 md:h-10 md:w-10"
            sizes="40px"
          />
          <BrandImage
            asset="decor-vol1-06"
            className="pointer-events-none absolute right-0 top-1/4 z-10 hidden h-7 w-7 md:block md:-right-4 md:h-9 md:w-9"
            sizes="36px"
          />
        </div>
      </div>

      {/* PA-03 foreground bank (Cloud Bank V3). Tablet and up, absolutely
          positioned across the stage so the mask the concept draws — clouds
          wrapping the foot of the scene — is one wide element rather than a
          second thing to keep in sync with the art column. */}
      <BrandImage
        asset="cloud-bank-v3"
        className="stage-bank"
        sizes="(min-width: 1440px) 1200px, 100vw"
      />

      {/* Terrain — the shallow wave that ends the stage and hands the eye to the
          trust row. One path, one `currentColor`, both themes. */}
      <svg
        aria-hidden="true"
        focusable="false"
        className="stage-terrain pointer-events-none absolute inset-x-0 bottom-0 h-9 w-full md:h-14"
        viewBox="0 0 1440 56"
        preserveAspectRatio="none"
      >
        <path
          fill="currentColor"
          d="M0 32 C 200 6 380 46 620 36 C 880 25 1120 44 1440 14 L1440 56 L0 56 Z"
        />
      </svg>
    </section>
  );
}
