'use client';

import { useEffect, useState } from 'react';

import { useMotionReduced } from '@/components/layout/MotionToggle';
import {
  DEFAULT_LIVING_HERO_MODE,
  readStoredLivingHeroMode,
  subscribeLivingHeroMode,
} from '@/lib/livingHero/preference';

export function HeroStaticArtwork({ src }: { src: string }): React.JSX.Element | null {
  const reducedMotion = useMotionReduced();
  const [loadedArt, setLoadedArt] = useState<string | null>(null);
  const [mode, setMode] = useState(DEFAULT_LIVING_HERO_MODE);
  useEffect(() => {
    setMode(readStoredLivingHeroMode());
    return subscribeLivingHeroMode(setMode);
  }, []);
  if (!reducedMotion && mode !== 'original') return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element -- validated local static upload
    <img
      src={src}
      alt=""
      data-ready={loadedArt === src}
      onLoad={() => setLoadedArt(src)}
      onError={() => setLoadedArt(null)}
      className="nk-hero-static-art pointer-events-none absolute object-contain"
    />
  );
}
