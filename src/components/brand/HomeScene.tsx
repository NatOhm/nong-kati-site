import type { CSSProperties } from 'react';

import artwork from '@/lib/homepageV2Art.json';
import { HOMEPAGE_ART, type HomepageArtId } from '@/lib/homepageArt';

type Art = typeof artwork;
type Scene = 'hero' | 'promo' | 'farewell' | 'category-streaming' | 'category-music' | 'category-chinese-apps';
type Step = 'step-shopping' | 'step-payment' | 'step-celebration';
type Lettering = Extract<keyof Art['dark'], `${string}-night-cream`>;

function paint(light: string, dark: string, mobileLight = light, mobileDark = dark): CSSProperties {
  return {
    '--art-light': `url("${light}")`,
    '--art-dark': `url("${dark}")`,
    '--art-mobile-light': `url("${mobileLight}")`,
    '--art-mobile-dark': `url("${mobileDark}")`,
  } as CSSProperties;
}

export function HomeScene({ scene, className }: { scene: Scene; className: string }) {
  const { light, dark } = artwork;
  if (scene === 'hero') {
    /* Two desktop geometry targets, one for each breakpoint band:
       - legacy: the full-bleed 1536×630 paintings the tablet layout is still
         measured against (768–1023), including the original Movie Night file;
       - wide: the approved centred 1280×525 stage. Movie Night uses the
         recomposed 1920×788 painting there; Cozy Day keeps its own painting.
       The phone artwork is shared and both spans are hidden below 1024, so only
       one of them is ever painted. */
    return (
      <>
        <span
          aria-hidden="true"
          className={`nk-v2-paint ${className} nk-v2-hero-scene-legacy`}
          style={paint(
            light['hero-desktop-legacy'].src,
            dark['hero-desktop-legacy'].src,
            light['hero-mobile'].src,
            dark['hero-mobile'].src,
          )}
        />
        <span
          aria-hidden="true"
          className={`nk-v2-paint ${className} nk-v2-hero-scene-wide`}
          style={paint(
            light['hero-desktop'].src,
            dark['hero-desktop'].src,
            light['hero-mobile'].src,
            dark['hero-mobile'].src,
          )}
        />
      </>
    );
  }
  return <span aria-hidden="true" className={`nk-v2-paint ${className}`} style={paint(
    light[`${scene}-desktop`].src,
    dark[`${scene}-desktop`].src,
    light[`${scene}-mobile`].src,
    dark[`${scene}-mobile`].src,
  )} />;
}

export function HomeStepArt({ step }: { step: Step }) {
  return <span aria-hidden="true" className="nk-v2-paint nk-v2-step-art" style={paint(
    artwork.light[step].src, artwork.dark[step].src,
  )} />;
}

export function HomeThemeLettering({
  light, dark, className,
}: { light: HomepageArtId; dark: Lettering; className: string }) {
  const art = HOMEPAGE_ART[light];
  return <span aria-hidden="true" className={`nk-v2-paint nk-v2-lettering ${className}`} style={{
    ...paint(art.src, artwork.dark[dark].src), aspectRatio: `${art.width} / ${art.height}`,
  }} />;
}

export function HomePromoBadge() {
  const file = artwork.light['gt-08-promo-badge'].src;
  return <span aria-hidden="true" className="nk-v2-paint nk-promo-badge absolute" style={paint(file, file)} />;
}
