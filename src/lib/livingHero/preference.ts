/**
 * Living Hero — customer motion level preference.
 *
 * Four levels, matching the accepted prototype
 * (experiments/client-acceptance-01/hero/hyper.js):
 *   original  — approved static hero, no motion layer
 *   enhanced  — gentle mascot, light dust, soft surface light
 *   hyper     — full mascot, particles, light field and surface material
 *   extreme   — the accepted production default: hyper + WebGL shader layer
 *
 * Stored per browser in localStorage `nk-living-hero-mode`. The layer stays
 * absent while the site-wide motion owner says "reduced motion", whatever
 * this choice is.
 */

export const LIVING_HERO_MODES = ['original', 'enhanced', 'hyper', 'extreme'] as const;
export type LivingHeroMode = (typeof LIVING_HERO_MODES)[number];

export const LIVING_HERO_MODE_KEY = 'nk-living-hero-mode';
export const DEFAULT_LIVING_HERO_MODE: LivingHeroMode = 'extreme';
export const LIVING_HERO_MODE_EVENT = 'nk-living-hero-mode-change';

export const LIVING_HERO_MODE_LABELS: Record<LivingHeroMode, string> = {
  original: 'Original',
  enhanced: 'Enhanced',
  hyper: 'Hyper Alive',
  extreme: 'Extreme',
};

export function isLivingHeroMode(value: unknown): value is LivingHeroMode {
  return typeof value === 'string' && (LIVING_HERO_MODES as readonly string[]).includes(value);
}

export function readStoredLivingHeroMode(): LivingHeroMode {
  try {
    const value = window.localStorage.getItem(LIVING_HERO_MODE_KEY);
    return isLivingHeroMode(value) ? value : DEFAULT_LIVING_HERO_MODE;
  } catch {
    return DEFAULT_LIVING_HERO_MODE;
  }
}

export function setLivingHeroMode(mode: LivingHeroMode): void {
  try {
    window.localStorage.setItem(LIVING_HERO_MODE_KEY, mode);
  } catch {
    /* storage blocked — the live layer still switches for this view */
  }
  window.dispatchEvent(new CustomEvent<LivingHeroMode>(LIVING_HERO_MODE_EVENT, { detail: mode }));
}

export function subscribeLivingHeroMode(listener: (mode: LivingHeroMode) => void): () => void {
  const onCustom = (event: Event): void => {
    const detail = (event as CustomEvent<LivingHeroMode>).detail;
    listener(isLivingHeroMode(detail) ? detail : readStoredLivingHeroMode());
  };
  const onStorage = (event: StorageEvent): void => {
    if (event.key !== LIVING_HERO_MODE_KEY) return;
    listener(isLivingHeroMode(event.newValue) ? event.newValue : DEFAULT_LIVING_HERO_MODE);
  };
  window.addEventListener(LIVING_HERO_MODE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(LIVING_HERO_MODE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}
