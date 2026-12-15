'use client';

import { useEffect, useState } from 'react';

import {
  DEFAULT_LIVING_HERO_MODE,
  LIVING_HERO_MODES,
  LIVING_HERO_MODE_LABELS,
  readStoredLivingHeroMode,
  setLivingHeroMode,
  subscribeLivingHeroMode,
  type LivingHeroMode,
} from '@/lib/livingHero/preference';

/**
 * Customer control for the Living Hero motion level (footer).
 *
 * The choice is remembered in localStorage and announced to
 * LivingHeroLayer, which repaints without a page reload. Reduced-motion is a
 * separate, site-wide preference owned by MotionToggle; it always wins.
 */
export function LivingHeroModeToggle(): React.JSX.Element {
  const [mode, setMode] = useState<LivingHeroMode>(DEFAULT_LIVING_HERO_MODE);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setMode(readStoredLivingHeroMode());
    setReady(true);
    return subscribeLivingHeroMode(setMode);
  }, []);

  return (
    <label className="inline-flex min-h-[44px] items-center gap-2 text-xs text-footer-muted">
      <span>เอฟเฟกต์หน้าร้าน</span>
      <select
        data-testid="living-hero-mode"
        aria-label="ระดับเอฟเฟกต์หน้าร้าน"
        value={mode}
        disabled={!ready}
        onChange={(event) => {
          const next = event.target.value as LivingHeroMode;
          if (!(LIVING_HERO_MODES as readonly string[]).includes(next)) return;
          setMode(next);
          setLivingHeroMode(next);
        }}
        className="min-h-[36px] rounded-lg border border-footer bg-transparent px-2 py-1 text-xs font-semibold text-footer focus:outline-none focus-visible:ring-2 focus-visible:ring-peach-300"
      >
        {LIVING_HERO_MODES.map((value) => (
          <option key={value} value={value} className="bg-surface text-fg">
            {LIVING_HERO_MODE_LABELS[value]}
          </option>
        ))}
      </select>
    </label>
  );
}
