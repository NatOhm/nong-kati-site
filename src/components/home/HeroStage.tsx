import Link from 'next/link';
import { ArrowRight, Headset, ShieldCheck, ShoppingCart, Zap } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { HomeScene } from '@/components/brand/HomeScene';
import { HeroStaticArtwork } from '@/components/home/HeroStaticArtwork';
import { HeroMascotPoke } from '@/components/home/HeroMascotPoke';
import { LivingHeroLayer } from '@/components/home/LivingHeroLayer';
import type { TrustBadgesSettings } from '@/lib/trustBadges';

const TRUST_ICONS = [Zap, ShieldCheck, Headset] as const;

export function HeroStage({
  price,
  trust,
  artwork,
}: {
  price: number | null;
  artwork?: string | null | undefined;
  trust?: TrustBadgesSettings | undefined;
}): React.JSX.Element {
  const hasPrice = typeof price === 'number' && Number.isFinite(price) && price > 0;
  // The reference draws three trust chips under the CTA. They stay the shop's
  // own admin-edited badges (title + description), just capped to three.
  const trustItems = trust?.enabled === false ? [] : (trust?.items ?? []).slice(0, 3);

  return (
    <>
      <section className="nk-hero relative isolate overflow-hidden">
        <HomeScene scene="hero" className="nk-v2-hero-scene absolute inset-0" />
        {artwork && <HeroStaticArtwork src={artwork} />}
        {/* Living Hero (Production Evolution 01): the client-accepted Extreme
            motion layer paints above the approved scene. It renders no DOM
            until mount and stays absent under reduced motion. */}
        <LivingHeroLayer />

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
              <span className="nk-t-keep">ฟังเพลง</span> <br className="nk-t-hero-break" />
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
        </div>

        {/* Composition layer (owner correction, 2026-12-05).

          A SIBLING of the copy column, never a wrapper around it — the hero
          composes the art beside the live content, which is what keeps the copy
          and the CTA out of the decorative module.

          The four app tiles and the mascot's interaction target are placed on a
          box that is exactly the approved painting: same width, same aspect
          ratio, top-left origin. Every offset inside it is therefore a
          percentage OF THE ARTWORK, so a tile lands on the same part of the
          scene at every width instead of drifting as the section grows taller
          than the painting. Cozy Day's two paintings and Movie Night's two are
          different sizes (mobile 780×674 vs 780×750), so the ratio and the
          offsets are per theme — one system, two geometries. */}
        <div className="nk-hero-art">
          {/* Tiles float ABOVE the scene and above the mascot's container so no
            part of a tile is ever hidden behind her. Paint only:
            `pointer-events: none`, outside the accessibility tree. */}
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

          <div className="nk-hero-mascot">
            <HeroMascotPoke />
          </div>
        </div>
      </section>

      {/* The trust region is its own band. Desktop Correction 01 takes it out of
          the hero section so it can span the storefront rail as a horizontal
          strip between the painting and the featured shelf; the phone layout
          keeps the same three badges at the foot of the page hero. It stays one
          list — a single instance of the admin-edited badges. */}
      {trustItems.length > 0 && (
        <div className="nk-hero-trust-rail">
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
                    {badge.desc && (
                      <span className="nk-hero-trust-desc nk-t-meta">{badge.desc}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
