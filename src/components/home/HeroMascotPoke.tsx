'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useMotionReduced } from '@/components/layout/MotionToggle';
import { SiteMascot } from '@/components/ui/SiteMascot';
import { PawIcon } from '@/components/ui/ClayIcons';
import { useMascotUrl } from '@/providers/MascotProvider';
import { cn } from '@/utils/cn';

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
    /* `h-full`: the interaction target's height now comes from the composition
       layer (`.nk-hero-mascot`), not from a 1:1 aspect ratio on the button. */
    <div className={cn('relative z-10 h-full w-full', mascotUrl && 'nk-v2-admin-mascot')}>
      <button
        type="button"
        onClick={poke}
        aria-label="ลูบหัวน้องกะทิ"
        title="ลูบหัวน้องกะทิ"
        /* The ring is defined in globals.css (`.nk-v2-mascot-hit`): it hugs the
           character's own box and only paints for keyboard focus. The old
           `rounded-full` + Tailwind outline drew a large circle straight across
           the approved artwork, which is what the owner saw. */
        className={cn(
          'nk-v2-mascot-hit block h-full w-full cursor-pointer border-0 bg-transparent p-0',
          reacting && !reducedMotion && 'mascot-poke',
        )}
      >
        {mascotUrl && <SiteMascot size={320} className="mascot-wave h-full w-full object-contain" />}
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
          {/* Nong Kati is a male character: playful lines take ฮะ, polite
              customer copy takes ครับ. Never นะคะ here. */}
          <span className="dark:hidden">อรุณสวัสดิ์ฮะ ☀️</span>
          <span className="hidden dark:inline">ราตรีสวัสดิ์ฮะ 🌙</span>
        </p>
      )}
    </div>
  );
}
