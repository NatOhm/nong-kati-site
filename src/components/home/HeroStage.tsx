import Link from 'next/link';
import { ArrowRight, Headset, ShieldCheck, ShoppingCart, Zap } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { HeroMascotPoke } from '@/components/home/HeroMascotPoke';
import type { TrustBadgesSettings } from '@/lib/trustBadges';

const TRUST_ICONS = [Zap, ShieldCheck, Headset] as const;

/**
 * Homepage hero — NK 2.0 reference reproduction, correction 01 (2026-12-03).
 *
 * The reference does not draw a hero "banner": the peach/strawberry environment
 * runs edge to edge, the character sits in the polka disc on the right, the
 * props and app tiles float around her, and the cloud bank closes the scene at
 * the foot of the page. There is no rounded panel, no outer drop shadow and no
 * inset hairline — the environment IS the hero and it hands straight over to
 * the cream page.
 *
 * Two independent art directions, one markup:
 *   · Desktop — one wide scene. Copy on the left, the character in the disc on
 *     the right, four app tiles on the outer arc, Cloud Bank V3 along the foot.
 *   · Phone — the character sits INSIDE her circular backdrop (not below it),
 *     copy keeps a protected column on the left, and the four app tiles float
 *     around the disc exactly as the mobile reference draws them: two on its
 *     left edge, two on its right. The scene is shorter than the desktop's.
 *
 * One absolutely-positioned scene in the reference's back-to-front order. It is
 * paint only: no transform lands on an ancestor of the sticky chrome, and the
 * mascot is a sibling of the copy column, never its wrapper.
 *
 * What stays live and independent of the artwork:
 *   · the `<h1>` (the graphic lettering is decorative; the Thai words remain
 *     real text for search engines and screen readers),
 *   · the supporting copy, the starting price and the CTA target,
 *   · the shop's mascot override (`HeroMascotPoke` still reads the upload),
 *   · the admin-managed trust badges, which now render in their own readable
 *     strip with a recognisable icon per item.
 *
 * The reference's double-cushion look is avoided by not drawing a second seat:
 * Hero Mascot V2 already carries her cushion, and the redundant plush seat and
 * popcorn props are deliberately absent.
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
  // own admin-edited badges (title + description), just capped to three.
  const trustItems = trust?.enabled === false ? [] : (trust?.items ?? []).slice(0, 3);

  return (
    <section className="nk-hero relative isolate overflow-hidden">
      {/* ── Scene (paint only, back to front) ────────────────────
          Correction 06: the reference paints organic peach and strawberry
          shapes first, then the disc, then the character ON her cushion so
          the cushion overhangs the disc's lower edge. The props (popcorn,
          star, ribbon) are what makes the scene read as one illustration
          instead of a character floating inside a circle. */}
      <div aria-hidden="true" className="nk-hero-scene absolute inset-0 overflow-hidden">
        <HomeArt asset="he-01-pink-polka-disc" className="nk-hero-disc absolute" />
        <HomeArt asset="he-03-television" className="nk-hero-tv absolute" priority />
        <HomeArt asset="he-04-gold-ribbon" className="nk-hero-ribbon absolute" />
        <HomeArt asset="he-04-golden-star" className="nk-hero-star absolute" />
        <HomeArt asset="he-04-sparkle" className="nk-hero-sparkle absolute" />
        <HomeArt asset="he-04-accent-marks" className="nk-hero-marks absolute" />
        {/* Props sit in the same layer as the disc so they can overlap it, and
            below the mascot so she reads as sitting among them. */}
        <HomeArt asset="he-03-popcorn-bucket" className="nk-hero-popcorn-left absolute" />
        <HomeArt asset="he-03-popcorn-bucket" className="nk-hero-popcorn-right absolute" />
        <HomeArt asset="he-03-popcorn-loose" className="nk-hero-popcorn-loose absolute" />
        <HomeArt asset="he-06-cloud-bank-v3" className="nk-hero-cloudbank absolute" />
        <HomeArt asset="he-06-cream-foreground" className="nk-hero-cream absolute" />
      </div>

      {/* The four approved app tiles float ABOVE the scene (and above the
          mascot's container) so no part of a tile is ever hidden behind her.
          Paint only: `pointer-events: none`, outside the accessibility tree. */}
      <div aria-hidden="true" className="nk-hero-tiles absolute inset-0">
        <HomeArt
          asset="he-05-netflix-tile"
          className="nk-hero-tile nk-hero-tile-netflix absolute"
        />
        <HomeArt
          asset="he-05-spotify-tile"
          className="nk-hero-tile nk-hero-tile-spotify absolute"
        />
        <HomeArt
          asset="he-05-disney-plus-tile"
          className="nk-hero-tile nk-hero-tile-disney absolute"
        />
        <HomeArt
          asset="he-05-youtube-tile"
          className="nk-hero-tile nk-hero-tile-youtube absolute"
        />
      </div>

      {/* ── Live copy over the protected left column ──────────────────────── */}
      <div className="nk-hero-inner relative z-10 mx-auto flex max-w-[1240px] flex-col">
        <div className="nk-hero-copy nk-t-hero-copy relative">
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

          {/* Approved copy, kept as short Thai phrases: the clauses may wrap
              but never split mid-word. The desktop pause is the only break;
              on a phone the text wraps naturally at the clause boundaries. */}
          <p className="nk-hero-lead nk-t-hero-lead">
            จ่ายง่าย ได้โค้ด <span className="nk-t-keep">ดูหนัง</span>{' '}
            <span className="nk-t-keep">ฟังเพลง</span>{' '}
            <br className="nk-t-hero-break" />
            และอีกมากมายในที่เดียว!
          </p>

          {hasPrice && (
            <p className="nk-hero-price nk-t-meta">
              เริ่ม ฿{price.toLocaleString('th-TH')} · ส่งโค้ดถึงอีเมลในไม่กี่นาที
            </p>
          )}

          <Link href="/search" className="nk-hero-cta nk-t-cta nk-cta-orange transition-smart">
            <ShoppingCart size={18} aria-hidden="true" />
            ช้อปเลย
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>

        {/* The mascot sits on top of the scene but OUTSIDE its `aria-hidden`
            wrapper: it is the one interactive region in this stage, so it must
            stay in the accessibility tree and the tab order. */}
        <div className="nk-hero-mascot absolute">
          <HeroMascotPoke />
        </div>
      </div>

      {/* The trust region is its own band: full width under the phone scene,
          and a single readable strip under the CTA from md up. It is a child
          of the section (not the copy column), so the desktop placement is
          measured from the hero itself. */}
      {trustItems.length > 0 && (
        <ul className="nk-hero-trust" aria-label="ความมั่นใจในการสั่งซื้อ">
          {trustItems.map((badge, i) => {
            const Icon = TRUST_ICONS[i % TRUST_ICONS.length] ?? Zap;
            return (
              <li key={`${badge.order}-${badge.title}`}>
                <span aria-hidden="true" className="nk-hero-trust-icon">
                  <Icon size={15} strokeWidth={2.2} />
                </span>
                <span className="min-w-0">
                  <span className="nk-hero-trust-title nk-t-trust">{badge.title}</span>
                  {badge.desc && <span className="nk-hero-trust-desc nk-t-meta">{badge.desc}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
