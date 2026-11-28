import Link from 'next/link';
import { ArrowRight, ShoppingCart, Sparkles } from 'lucide-react';

import { BrandImage } from '@/components/brand/BrandImage';
import { MascotArt } from '@/components/brand/MascotArt';
import { PolkaBackdrop } from '@/components/ui/PolkaBackdrop';

/**
 * Homepage stage — Immersive Storefront Composition 02, IS-02/IS-03.
 *
 * Four independent modules, so art direction can replace any one of them
 * without touching the others:
 *
 * 1. **Environment** — `.storefront-stage` sky gradient, `.stage-glow`,
 *    the polka texture and `.stage-terrain`. Fixed scene colours from
 *    tokens.css, deliberately not derived from the shop's accent (D1).
 * 2. **Headline treatment** — the approved `<h1>` copy, two authored lines in
 *    Mitr on one leading. No text lives inside a decorative layer.
 * 3. **Artwork slot** — a reserved, intrinsic box holding the approved Hero V2
 *    derivative on its soft disc. The art gives up space before the copy does
 *    (see the box sizes below), and the copy is a SIBLING of the art: a
 *    transformed wrapper here would become the containing block for the sticky
 *    navbar and the phone taskbar.
 * 4. **Decorative marks** — approved Vol. 1 pieces only (cloud, star, popcorn,
 *    confetti). Each is `aria-hidden` through BrandImage and sits outside every
 *    hit area. Phones keep just the two clouds (IS-03), which is also what
 *    keeps the 390×844 fold contract intact.
 *
 * Nothing here fetches, stores or decides: price and copy come from the page,
 * the CTA still points at `/search`, and the admin mascot override still wins
 * inside MascotArt.
 */
export function HeroStage({ price }: { price: number | null }): React.JSX.Element {
  return (
    <section className="storefront-stage relative overflow-hidden px-4 pb-10 pt-4 md:px-8 md:pb-16 md:pt-8">
      {/* Texture is seasoning: at full strength the dots competed with the
          headline and the disc. 40% keeps the motif visible. */}
      <PolkaBackdrop className="opacity-40" />
      <span aria-hidden="true" className="stage-glow" />

      <div className="relative mx-auto grid max-w-[1200px] grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] items-center gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] md:gap-10">
        <div className="relative z-10 min-w-0 text-left">
          {/* Phones drop the badge: IS-03's narrow stage has none, and its ~26px
              is exactly the room the larger art needs under the 562px gate. */}
          <span className="hidden items-center gap-1 rounded-full bg-surface/85 px-2.5 py-1 text-[11px] font-semibold text-fg-brand-strong shadow-clay-xs sm:inline-flex">
            <Sparkles size={12} aria-hidden="true" />
            ร้านแอพพรีเมียม ของแท้ ราคาถูก
          </span>

          {/* The approved two-line headline. `text-fg` on both lines is the
              concept's treatment — the brand colour belongs to the CTA and the
              wordmark here, not to one half of the sentence. Leading is tighter
              than the old 1.12 because the lines are authored, not wrapped. */}
          <h1 className="mt-1 break-words font-display text-[1.7rem] font-bold leading-[1.06] text-fg sm:mt-2 sm:text-4xl md:text-[3.5rem] md:leading-[1.03]">
            <span className="block">น้องกะทิ</span>
            <span className="block">แอพพรีเมียม</span>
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

          {price !== null && (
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
        </div>

        {/* Artwork slot. Phone art is capped at 140px (decision D3): the
            concept's 163px is only reachable by spending fold budget this page
            does not have. Desktop is the concept's ~364px tall stage. */}
        <div className="relative mx-auto flex w-full max-w-[152px] items-end justify-center sm:max-w-[240px] md:max-w-[400px]">
          <span
            aria-hidden="true"
            className="stage-disc pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[86%] -translate-x-1/2 -translate-y-1/2 rounded-full"
          />

          <MascotArt
            asset="hero"
            priority
            mirrored
            fallbackSize={150}
            sizes="(min-width: 768px) 364px, (min-width: 640px) 200px, 140px"
            className="mascot-wave relative z-10 block !h-[140px] !w-[140px] drop-shadow-[0_6px_10px_rgba(147,107,73,0.26)] sm:!h-[200px] sm:!w-[200px] md:!h-[364px] md:!w-[364px]"
          />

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
