'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { MascotArt } from '@/components/brand/MascotArt';
import { useMotionReduced } from '@/components/layout/MotionToggle';
import { PawIcon } from '@/components/ui/ClayIcons';
import { cn } from '@/utils/cn';

/**
 * Poke Kati — the optional ambient interaction (IS-06, decision D4).
 *
 * Three lightweight easter eggs on ONE deliberate press, all inside the
 * decorative art region:
 *
 *   1. **Poke** — a 220 ms squish-and-recover on the mascot.
 *   2. **Tiny footprints** — up to three approved paw marks that fade out
 *      within ~850 ms. `aria-hidden`, out of the accessibility tree, and never
 *      over a control.
 *   3. **Greeting** — one theme-specific line, revealed only after the press
 *      and announced politely. No toast, no time-zone logic, no navigation.
 *
 * Deliberately absent, per IS-06 and D4: the dormant `HamsterGrassScene`'s
 * WebAudio squeak (no surprise sound), its seed scatter (no collection), any
 * storage/progress write, scoring, rewards or focus trap. The mascot stays a
 * normal button: Enter/Space activate it, the global focus ring shows, and
 * focus never moves.
 *
 * Reduced motion keeps the same affordance and the same information but drops
 * the animation: one static mark, no squish. The global motion rules also clamp
 * every transition here when the OS or `data-motion="off"` asks for less.
 */

const REACTION_MS = 220;
const FOOTPRINT_MS = 850;
const GREETING_MS = 4200;

export function HeroMascotPoke(): React.JSX.Element {
  const [reacting, setReacting] = useState(false);
  const [footprints, setFootprints] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const reducedMotion = useMotionReduced();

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
    <div className="relative z-10">
      <button
        type="button"
        onClick={poke}
        aria-label="ลูบหัวน้องกะทิ"
        title="ลูบหัวน้องกะทิ"
        className="block cursor-pointer rounded-full border-0 bg-transparent p-0"
      >
        <MascotArt
          asset="hero"
          priority
          facesLeft
          fallbackSize={150}
          // CR-01A: the approved phone steps are 140 / 175 / 189px; md keeps
          // the 364px concept art. `.hero-art-size` reads the same track the
          // grid uses, so the box, the disc and the copy column cannot drift.
          sizes="(min-width: 768px) 364px, (min-width: 640px) 200px, (min-width: 390px) 189px, (min-width: 341px) 175px, 140px"
          className={cn(
            'mascot-wave hero-art-size block drop-shadow-[0_6px_10px_rgba(147,107,73,0.26)]',
            reacting && !reducedMotion && 'mascot-poke',
          )}
        />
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

          CR-01: anchored to the BOTTOM EDGE of the art box (`top-full`), not to
          a fixed offset, so it follows the 140/175/189/364px mascot instead of
          drifting into the mascot or off the stage as the art grows. It sits
          above the decorations (z-20), may use the whole art column, and
          keeps a solid surface so 11px Thai text stays legible on the dotted
          stage in both themes. */}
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
