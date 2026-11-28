'use client';

import { useId } from 'react';
import { Clock, Gift, Headphones, Lock, Shield, Truck, Wallet, Zap } from 'lucide-react';

import {
  DEFAULT_TRUST_BADGES,
  type TrustBadgeIconKey,
  type TrustBadgesSettings,
} from '@/lib/trustBadges';
import { cn } from '@/utils/cn';

/**
 * Icon key → presentation. The DB stores only the key (see lib/trustBadges),
 * so this map is the single place a badge's icon and chip colours live; an
 * unknown key renders the shield fallback rather than breaking the section.
 */
const BADGE_ICONS: Record<
  TrustBadgeIconKey,
  { Icon: typeof Shield; iconClass: string; chipClass: string }
> = {
  // Every chip carries its own dark twin. The light chips are near-white
  // surfaces (peach-50 / peach-100 / jade-500-15 / coral-100); on clay-950 they
  // read as four small glowing pills — the "white edge glow" in dark mode. The
  // dark variants are translucent tints of the same hue, so the row keeps its
  // colour coding without four bright discs.
  //
  // Icon colour is its own decision, not the chip's text colour (R10). Measured
  // on the composited chip fills before the fix: light shield 2.65, headphones
  // 2.25; dark shield 2.71, zap 1.13, headphones 2.88, wallet 1.22 — every one
  // under the 3:1 floor for a meaningful graphical indicator. The two worst
  // (zap/wallet) were not even dark-tuned: the chips keep their light `bg-peach-*
  // class in the DOM, so globals.css' `[data-theme='dark'] .bg-peach-100
  // .text-fg-brand` descendant rule repainted the icon peach-800 on a cocoa fill.
  // So: no `text-fg-brand` here, and an explicit day/night pair per hue.
  // After: light 6.50 / 6.38 / 4.22 / 6.88; dark 4.05 / 6.14 / 4.21 / 6.14.
  //
  // The warm icon keeps `text-peach-800` in light (exactly the colour that
  // rendered before) and needs `!` on the dark step: globals.css repaints any
  // `.text-peach-800` inside a `.bg-peach-*` chip to peach-800 for dark-mode
  // body copy, and that unlayered (0,3,0) rule out-ranks a plain dark variant.
  shield: {
    Icon: Shield,
    iconClass: 'text-jade-700 dark:text-jade-200',
    chipClass: 'bg-jade-500/15 text-jade-700 dark:bg-jade-500/20 dark:text-jade-200',
  },
  zap: {
    Icon: Zap,
    iconClass: 'text-peach-800 dark:!text-peach-200',
    chipClass: 'bg-peach-100 text-fg-brand dark:bg-peach-500/20',
  },
  headphones: {
    Icon: Headphones,
    // `text-fg-error` is the sanctioned alias and resolves to coral-700 in
    // light (the same pixels) — `text-coral-700` itself is barred by the
    // design-token gate R1.
    iconClass: 'text-fg-error dark:text-coral-200',
    chipClass: 'bg-coral-100 text-fg-error dark:bg-coral-500/20 dark:text-coral-300',
  },
  wallet: {
    Icon: Wallet,
    iconClass: 'text-peach-800 dark:!text-peach-200',
    chipClass: 'bg-peach-50 text-peach-800 dark:bg-peach-500/15 dark:text-peach-200',
  },
  truck: {
    Icon: Truck,
    iconClass: 'text-jade-700 dark:text-jade-200',
    chipClass: 'bg-jade-500/15 text-jade-700 dark:bg-jade-500/20 dark:text-jade-200',
  },
  lock: {
    Icon: Lock,
    iconClass: 'text-peach-800 dark:!text-peach-200',
    chipClass: 'bg-peach-100 text-fg-brand dark:bg-peach-500/20',
  },
  clock: {
    Icon: Clock,
    iconClass: 'text-fg-error dark:text-coral-200',
    chipClass: 'bg-coral-100 text-fg-error dark:bg-coral-500/20 dark:text-coral-300',
  },
  gift: {
    Icon: Gift,
    iconClass: 'text-peach-800 dark:!text-peach-200',
    chipClass: 'bg-peach-50 text-peach-800 dark:bg-peach-500/15 dark:text-peach-200',
  },
};

/**
 * Homepage trust strip — the compact icon row directly under the hero in the
 * client mockup. Copy, order, icons and visibility still come from
 * SiteSetting key 'trustBadges' (admin: /management/trust-badges); the server
 * reads them in app/page.tsx and passes them down.
 *
 * The admin-set section title stays in the DOM as the accessible heading but
 * is visually hidden: the mockup's strip has no heading line, and a visible
 * one pushed the category row below the first-viewport budget. Descriptions
 * are dropped below `sm` for the same reason.
 */
export function TrustBadges({
  settings,
}: {
  settings?: TrustBadgesSettings | undefined;
}): React.JSX.Element | null {
  const { enabled, title, items } = settings ?? DEFAULT_TRUST_BADGES;
  const headingId = useId();
  if (!enabled || items.length === 0) return null;

  return (
    <section
      aria-labelledby={headingId}
      /* IS-04: the trust row is carried by the stage's terrain band, so the
         wave above it reads as the hero continuing rather than as a second
         bordered strip. Same admin-managed items, icons and meanings. */
      className="stage-band border-y px-3 py-2 md:py-3"
    >
      <h2 id={headingId} className="sr-only">
        {title}
      </h2>
      {/* Two by two on phones, four across once there is room (IS-08), never a
          centred wrap that leaves an orphan badge on its own row. */}
      <ul className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4 md:gap-x-6">
        {items.map((badge) => {
          const { Icon, iconClass, chipClass } = BADGE_ICONS[badge.icon] ?? BADGE_ICONS.shield;
          return (
            <li key={`${badge.order}-${badge.title}`} className="flex items-center gap-2">
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full md:h-9 md:w-9',
                  chipClass,
                )}
              >
                <Icon size={18} className={iconClass} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-tight text-fg">
                  {badge.title}
                </span>
                {badge.desc && (
                  <span className="hidden text-[11px] leading-tight text-fg-muted sm:block">
                    {badge.desc}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
