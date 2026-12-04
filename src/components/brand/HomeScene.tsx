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
