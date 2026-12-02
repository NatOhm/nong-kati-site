'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { HomeArt } from '@/components/brand/HomeArt';
import { useMotionReduced } from '@/components/layout/MotionToggle';
import { SiteMascot } from '@/components/ui/SiteMascot';
import { PawIcon } from '@/components/ui/ClayIcons';
import { useMascotUrl } from '@/providers/MascotProvider';
import { cn } from '@/utils/cn';

/**
 * Poke Kati — the approved ambient interaction, kept through the NK 2.0
 * reference rebuild (IS-06 / D4).
 *
 * Three lightweight easter eggs on ONE deliberate press, all inside the
 * decorative art region:
 *
 *   1. **Poke** — a 220 ms squish-and-recover on the mascot.
 *   2. **Tiny footprints** — up to three approved paw marks that fade out
 *      within ~850 ms. `aria-hidden`, out of the accessibility tree, never
 *      over a control.
 *   3. **Greeting** — one theme-specific line, revealed only after the press
 *      and announced politely. No toast, no time-zone logic, no navigation.
 *
 * The artwork is `mascot-hero-v2` from the production package: the approved
 * Hero Mascot V2 as it was authored for this composition, which already
 * includes its cushion (so the stage adds a chair behind it, never a second
 * cushion under it). The shop owner's upload still wins — an override replaces
 * the illustration in the same box, exactly as `MascotArt` did before.
 *
 * Reduced motion keeps the same affordance and information but drops the
 * animation. The global motion rules clamp every transition here too.
 */

const REACTION_MS = 220;
const FOOTPRINT_MS = 850;
const GREETING_MS = 4200;

export function HeroMascotPoke(): React.JSX.Element {
  const [reacting, setReacting] = useState(false);
  const [footprints, setFootprints] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const reducedMotion = useMotionReduced();
  const mascotUrl = useMascotUrl();

  const timers = useRef<number[]>([]);
  const clearTimers = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const poke = useCallback(() => {
    clearTimers();
    // A single reaction at a time: repeat presses restart the same window
    // instead of stacking marks or re-announcing before the last line cleared.
    setReacting(true);
    setFootprints(true);
    setGreeting(true);
    timers.current.push(
      window.setTimeout(() => setReacting(false), REACTION_MS),
      window.setTimeout(() => setFootprints(false), FOOTPRINT_MS),
      window.setTimeout(() => setGreeting(false), GREETING_MS),
    );
  }, [clearTimers]);

  return (
    <div className="relative z-10 w-full">
      <button
        type="button"
        onClick={poke}
        aria-label="ลูบหัวน้องกะทิ"
        title="ลูบหัวน้องกะทิ"
        className="block w-full cursor-pointer rounded-full border-0 bg-transparent p-0"
      >
        {mascotUrl ? (
          <SiteMascot size={320} className="mascot-wave h-full w-full object-contain" />
        ) : (
          <HomeArt
            asset="mascot-hero-v2"
            priority
            className={cn(
              'mascot-wave h-full w-full translate-y-[2%] drop-shadow-[0_10px_18px_rgba(147,107,73,0.22)]',
              reacting && !reducedMotion && 'mascot-poke',
            )}
          />
        )}
      </button>

      {/* Tiny footprints — decorative only. One mark under reduced motion. */}
      {footprints && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-1 flex items-end justify-center gap-2"
        >
          {(reducedMotion ? [0] : [0, 1, 2]).map((i) => (
            <PawIcon
              key={i}
              size={reducedMotion ? 14 : 12}
              className={cn(
                'text-peach-800/70 transition-opacity duration-moderate ease-out-quart dark:text-peach-200/70',
                i === 1 && 'delay-75',
                i === 2 && 'delay-150',
              )}
            />
          ))}
        </span>
      )}

      {/* Greeting — mounted only while revealed, so nothing sits in the
          accessibility tree (or the tab order) before the visitor asks.
          Anchored to the BOTTOM EDGE of the art box (`top-full`) so it follows
          every approved mascot size instead of drifting into the art. */}
      {greeting && (
        <p
          role="status"
          className="absolute inset-x-0 top-full z-20 mx-auto mt-1 w-fit max-w-full rounded-full bg-surface/95 px-3 py-1 text-center text-[11px] font-semibold leading-tight text-fg shadow-clay-xs md:text-xs"
        >
          <span className="dark:hidden">อรุณสวัสดิ์นะคะ ☀️</span>
          <span className="hidden dark:inline">ราตรีสวัสดิ์นะคะ 🌙</span>
        </p>
      )}
    </div>
  );
}
