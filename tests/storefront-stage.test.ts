/**
 * Immersive Storefront Composition 02 — environment, layering and easter eggs.
 *
 * Three properties this change is easy to break silently, so they are asserted
 * from the source rather than eyeballed:
 *
 * 1. **The environment never follows the shop's accent** (decision D1). The
 *    stage tokens are fixed scene colours; the moment one reads
 *    `--accent-ramp-*` or a `peach`/`coral` utility token, every shop that
 *    picks a green accent repaints the whole hero. The accent keeps owning
 *    CTAs, links and the wordmark.
 * 2. **Decorating never creates a containing block for fixed chrome.** The
 *    stage adds layers next to the copy, not around it, and paints only: a
 *    retained `transform`/`will-change` here would anchor the sticky navbar and
 *    the phone taskbar to this section (see fixed-positioning-guard G2/G4).
 * 3. **The easter eggs stay lightweight** (IS-06 / D4): no audio, no storage,
 *    no score or collection, an announced greeting that only exists while it
 *    is shown, and paw marks that stay out of the accessibility tree.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { BRAND_ASSETS } from '@/lib/brandAssets';
import { BRAND_ILLUSTRATIONS } from '@/lib/brandIllustrations';

const ROOT = process.cwd();
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

/**
 * Assert on code, not prose. Every contract below is also described in a
 * comment next to it ("never --accent-ramp", "no audio, no score"), so the
 * assertions strip CSS and JS comments first — otherwise the documentation
 * that explains the rule would fail it.
 */
const stripComments = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');

const TOKENS = read('src/styles/tokens.css');
const GLOBALS = read('src/app/globals.css');
const HERO_STAGE = read('src/components/home/HeroStage.tsx');
const POKE = read('src/components/home/HeroMascotPoke.tsx');
const MASCOT_ART = read('src/components/brand/MascotArt.tsx');
const NAV_BRAND = read('src/components/brand/NavBrandMark.tsx');
const FOOTER = read('src/components/layout/Footer.tsx');

/** The scoped environment blocks, light and dark. */
function stageTokenBlocks(): string[] {
  const blocks: string[] = [];
  const pattern = /(?:^|\n)([^{}]*\.storefront-stage[^{}]*)\{([^}]*)\}/g;
  for (const match of TOKENS.matchAll(pattern)) blocks.push(match[0]);
  return blocks;
}

describe('storefront stage environment (IS-02…IS-07, D1)', () => {
  it('declares the scene tokens for both themes', () => {
    const light = TOKENS.match(/\.storefront-stage\s*\{[^}]*--stage-base:[^}]*\}/);
    const dark = TOKENS.match(/\[data-theme='dark'\]\s+\.storefront-stage\s*\{[^}]*--stage-base:[^}]*\}/);
    expect(light, 'light .storefront-stage token block').not.toBeNull();
    expect(dark, 'dark .storefront-stage token block').not.toBeNull();
    for (const key of ['--stage-sky-top', '--stage-rose', '--stage-terrain', '--stage-disc']) {
      expect(light?.[0]).toContain(key);
      expect(dark?.[0]).toContain(key);
    }
  });

  it('never derives an environment colour from the configurable accent ramp', () => {
    const blocks = stageTokenBlocks().map(stripComments);
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const block of blocks) {
      expect(block).not.toMatch(/--accent-ramp/);
      expect(block).not.toMatch(/var\(--peach-/);
      expect(block).not.toMatch(/var\(--coral-/);
      expect(block).not.toMatch(/var\(--blush/);
    }
  });

  it('keeps the stage layers paint-only so fixed chrome keeps the viewport', () => {
    const start = GLOBALS.indexOf('/* ── Immersive Storefront Composition 02');
    expect(start, 'stage CSS block').toBeGreaterThan(-1);
    const block = stripComments(GLOBALS.slice(start));
    // The one animation in the appended CSS is the mascot's own poke, and it
    // must not retain its final transform (no `both`/`forwards` fill).
    const withoutPoke = block.split('@keyframes mascot-poke')[0] ?? '';
    expect(withoutPoke).not.toMatch(/(^|\n)\s*transform:/);
    expect(withoutPoke).not.toMatch(/will-change/);
    expect(block).toMatch(/animation:\s*mascot-poke[^;]*\s1;/);
  });

  it('declares the bar values on the bar itself, not on its stage sibling', () => {
    // The navbar is layout chrome and a SIBLING of .storefront-stage, so a
    // token declared on the stage is never inherited by it. The first pass
    // read `var(--stage-sky-top)` here and painted a transparent bar with no
    // control outlines at all.
    const light = TOKENS.match(/\[data-nav-surface='stage'\]\s*\{[^}]*\}/)?.[0] ?? '';
    const dark = TOKENS.match(/\[data-theme='dark'\]\s+\[data-nav-surface='stage'\]\s*\{[^}]*\}/)?.[0] ?? '';
    expect(light).toContain('--bg-nav');
    expect(light).toContain('--stage-nav-line');
    expect(dark).toContain('--bg-nav');
    expect(dark).toContain('--stage-nav-line');
    // And the stage block no longer pretends to own them.
    const stage = TOKENS.match(/\n\.storefront-stage\s*\{[^}]*\}/)?.[0] ?? '';
    expect(stage).not.toContain('--stage-nav-line');
  });

  it('scopes the matte navbar surface to the homepage attribute only', () => {
    expect(GLOBALS).toContain("[data-nav-surface='stage']");
    expect(read('src/components/layout/FacebookLayout.tsx')).toContain("surface?: 'stage'");
    // The layout passes it through; no structural move of the navbar.
    expect(read('src/components/layout/FacebookLayout.tsx')).toContain('surface={surface}');
  });
});

describe('hero stage composition', () => {
  it('keeps the copy and the CTA outside the decorative art module', () => {
    expect(HERO_STAGE).toContain('<h1');
    expect(HERO_STAGE).toContain('href="/search"');
    // The art (and its opt-in interaction) lives in its own module; the hero
    // composes it as a sibling, never as a wrapper around the copy.
    expect(HERO_STAGE).toContain('<HeroMascotPoke />');
    expect(HERO_STAGE).not.toContain('<MascotArt');
    // Art is rendered after the copy column's CTA, i.e. beside it, not around
    // it. Wrapping the copy would turn the art into its parent element.
    expect(HERO_STAGE.indexOf('<HeroMascotPoke />')).toBeGreaterThan(
      HERO_STAGE.indexOf('ช้อปเลย'),
    );
  });

  it('asks for the large approved derivative and reserves intrinsic space', () => {
    expect(POKE).toContain('asset="hero"');
    expect(POKE).toContain('priority');
    expect(POKE).toContain('364px');
    // Phone art is capped below the concept's 163px (decision D3) so the
    // 390×844 fold gate keeps its budget.
    expect(POKE).toContain('140px');
  });

  it('ships the 480/960 widths the larger slot asks for', () => {
    const widths = BRAND_ASSETS.hero.sources.map((s) => s.width);
    expect(widths).toContain(480);
    expect(widths).toContain(960);
    expect(Math.max(...widths)).toBeLessThanOrEqual(BRAND_ASSETS.hero.crop.width);
  });
});

describe('Premium Art Direction 03 · hero, polka layers and brand signature', () => {
  const NAVBAR = read('src/components/layout/FacebookNavbar.tsx');

  it('declares both polka layers and the headline stroke as fixed scene values', () => {
    // The block list also contains the `.storefront-stage, .stage-faq` pair;
    // only the two scene blocks carry the environment tokens.
    for (const block of stageTokenBlocks().filter((b) => b.includes('--stage-base'))) {
      for (const key of [
        '--stage-dot',
        '--stage-texture-dot',
        '--stage-dot-opacity',
        '--stage-halo-opacity',
        '--stage-texture-opacity',
        '--stage-headline-cocoa',
        '--stage-headline-pink',
        '--stage-headline-outline',
        '--stage-headline-shadow',
      ]) {
        expect(block, `${key} in the scoped stage block`).toContain(key);
      }
    }
    // PA-R01/PA-R02 are scene colours: the concept's own values, never the
    // administrator's accent ramp (the same rule D1 protects for the sky).
    const light = TOKENS.match(/\n\.storefront-stage\s*\{[^}]*\}/)?.[0] ?? '';
    expect(light).toContain('--stage-dot: #fff1d4');
    expect(light).toContain('--stage-texture-dot: #f0d5ae');
    const dark = TOKENS.match(/\[data-theme='dark'\]\s+\.storefront-stage\s*\{[^}]*\}/)?.[0] ?? '';
    expect(dark).toContain('--stage-dot: #e8c79b');
    expect(dark).toContain('--stage-headline-outline: #fff4e6');
    expect(dark).toContain('--stage-headline-cocoa: #f0cfa6');
    expect(dark).toContain('--stage-headline-pink: #f78aa8');
  });

  it('paints two independent dot layers, both behind the art', () => {
    // PA-R02 field, PA-R01 halo and PA-R01 disc pattern are three separate
    // rules: none of them is derived from another, and the halo is desktop
    // only because the phone shows the disc pattern alone.
    expect(GLOBALS).toMatch(/\.stage-texture\s*\{[^}]*radial-gradient/);
    expect(GLOBALS).toMatch(/\.stage-halo\s*\{[^}]*radial-gradient/);
    expect(GLOBALS).toMatch(/\.stage-disc::before\s*\{[^}]*radial-gradient/);
    expect(HERO_STAGE).toContain('className="stage-texture"');
    expect(HERO_STAGE).toContain('className="stage-halo"');
    // The phone mask keeps the halo out entirely.
    expect(GLOBALS).toMatch(/@media \(max-width: 767px\)[\s\S]*?\.stage-halo\s*\{\s*display: none;/);
  });

  it('strokes the headline behind the fill and tilts only the second line', () => {
    expect(HERO_STAGE).toContain('stage-headline ');
    expect(HERO_STAGE).toContain('stage-headline-line2');
    expect(GLOBALS).toMatch(/paint-order:\s*stroke fill/);
    // A tilt with `rotate`, not `transform`: the containing-block guard reads
    // `transform:` declarations, and this element is not an ancestor of the
    // sticky bar anyway.
    const tilt = GLOBALS.match(/\.stage-headline-line2\s*\{([^}]*rotate[^}]*)\}/)?.[1] ?? '';
    expect(tilt).toContain('rotate: -2deg');
    expect(tilt).not.toMatch(/(^|\s)transform:/);
  });

  it('integrates Cloud Bank V3 as a reserved, phone-free foreground layer', () => {
    const bank = BRAND_ILLUSTRATIONS['cloud-bank-v3'];
    expect(bank.revision).toBe(3);
    expect(bank.master).toBe('pa03-hero-cloudbank-v3.png');
    expect(bank.sources.filter((s) => s.format === 'avif').map((s) => s.width)).toEqual([320, 640, 960]);
    expect(bank.sources.filter((s) => s.format === 'webp').map((s) => s.width)).toEqual([320, 640, 960]);
    // The handoff's budget: ≤35 KB of additional above-fold decoration.
    const avif960 = bank.sources.find((s) => s.format === 'avif' && s.width === 960);
    expect(avif960?.bytes ?? Infinity).toBeLessThanOrEqual(35 * 1024);
    // Phones keep the approved Cloud Vol. 1 pair, so the bank is hidden there.
    expect(GLOBALS).toMatch(/@media \(max-width: 767px\)[\s\S]*?\.stage-bank\s*\{\s*display: none;/);
    // Absolutely positioned => a failed decode cannot move the hero.
    expect(GLOBALS).toMatch(/\.stage-bank\s*\{[^}]*position: absolute/);
    expect(HERO_STAGE).toContain('asset="cloud-bank-v3"');
  });

  it('centres the Cloud Bank on the mascot column instead of the frame edge (PI-R02)', () => {
    const rule = GLOBALS.match(/\.stage-bank\s*\{([^}]*)\}/)?.[1] ?? '';
    // Anchored by its CENTRE: half the stage plus the art column's offset, minus
    // half its own width. Pinning it with `right` is what put the tail against
    // the frame and made the bank read as the cushion stretching rightwards.
    expect(rule).not.toMatch(/(^|\s)right:/);
    expect(rule).toMatch(/left:\s*calc\(50% \+ var\(--bank-column-centre\) - var\(--bank-width\) \/ 2\)/);
    // The offset is the grid's art column centre: (grid − gap) / (1fr + 0.95fr) / 2
    // + gap / 2, capped at the 1200px grid and measured inside the section's px-8.
    expect(rule).toMatch(/--bank-column-centre:\s*calc\(\(min\(100% - 64px, 1200px\) - 40px\) \/ 3\.9 \+ 20px\)/);
    // Width stays derived from the height clamp, so the box reserves itself.
    expect(rule).toMatch(/--bank-width:\s*calc\(var\(--bank-height\) \* 1430 \/ 528\)/);
    // A transform here would be dead weight at best and a containing block at
    // worst — the placement is pure arithmetic.
    expect(rule).not.toMatch(/(^|\s)transform:/);
  });

  it('never renders a starting price without real data', () => {
    expect(HERO_STAGE).toContain('hasPrice');
    expect(HERO_STAGE).toMatch(/Number\.isFinite\(price\)/);
    expect(HERO_STAGE).toMatch(/\{hasPrice && \(/);
    expect(HERO_STAGE).not.toContain('เริ่ม ฿—');
  });

  it('grows the header mark and drops its circular plate (PA-R03 / CR-01B)', () => {
    // CR-01B's approved step: 38px mark under 390, 44px from 390 up.
    expect(GLOBALS).toMatch(/\.nav-brand-mark\s*\{[^}]*width: 38px/);
    expect(GLOBALS).toMatch(/@media \(min-width: 390px\)[\s\S]*?\.nav-brand-mark\s*\{\s*width: 44px/);
    expect(NAVBAR).toContain('<BrandLockup');
    // The built-in mark is the approved mascot-base artwork, not the icon-only
    // clay face this bar used to draw on its own.
    expect(read('src/components/brand/BrandLockup.tsx')).toContain('<NavBrandMark />');
    expect(NAV_BRAND).toContain("BRAND_ILLUSTRATIONS['mascot-base']");
    expect(NAV_BRAND).toContain('nav-brand-mark');
    // No plate, no ring, no drop shadow on the logo mark's container.
    const logo = NAVBAR.slice(NAVBAR.indexOf('aria-label="Nong-Kati หน้าหลัก"'));
    const lockup = logo.slice(0, logo.indexOf('</Link>'));
    expect(lockup).not.toContain('rounded-full');
    expect(lockup).not.toContain('shadow-clay');
  });

  it('renders the footer signature with the same approved mark as the header (PI-R03 / CR-01B)', () => {
    const footer = stripComments(FOOTER);
    // One component, three surfaces (CR-01B): header, drawer and footer all
    // render `BrandLockup`, so the identity cannot drift again.
    expect(footer).toContain('<BrandLockup');
    expect(footer).not.toContain('SiteMascot');
    // The lockup itself draws `NavBrandMark`; the footer no longer assembles
    // its own mark + wordmark pair.
    expect(footer).not.toContain('NavBrandMark');
    expect(read('src/components/brand/BrandLockup.tsx')).toContain('<NavBrandMark />');
    // The pinned-box API stays available for any surface that needs it.
    expect(stripComments(NAV_BRAND)).toContain('size ? { width: size, height: size }');
    expect(stripComments(NAV_BRAND)).toContain('style={box}');
    // The admin upload still wins inside the shared component — the footer can
    // no longer lose the shop owner's mark just because the header kept it.
    const brand = stripComments(NAV_BRAND);
    expect(brand).toContain('useMascotUrl()');
    expect(brand.indexOf('if (mascotUrl)')).toBeLessThan(brand.indexOf('brandFallback(MARK)'));
  });

  it('adds no new easter egg beyond the approved three', () => {
    // Exactly one labelled control and one live region in the interaction.
    expect(POKE.match(/<button/g)?.length).toBe(1);
    expect(POKE.match(/role="status"/g)?.length).toBe(1);
    expect(POKE).not.toMatch(/confetti|sparkle|coin|slot/i);
  });

  it('turns the hero toward the headline and leaves every other pose alone (PI-R01)', () => {
    // The approved storefront draws the hero with the popcorn on the right and
    // the remote in the left paw, i.e. facing the copy on its left. The master
    // PNG is the other way round, so the hero slot mirrors it presentationally.
    const poke = stripComments(POKE);
    expect(poke).toContain('facesLeft');
    // Exactly one caller asks for the flip: the three step poses keep the
    // direction they were drawn in.
    expect(poke.match(/facesLeft/g)?.length).toBe(1);
    const art = stripComments(MASCOT_ART);
    expect(art).toMatch(/facesLeft && '-scale-x-100'/);
    // The flip is on the <img>: the poke animation animates the <picture>'s
    // transform, so a flip on the wrapper would cancel mid-reaction.
    expect(art.indexOf('-scale-x-100')).toBeGreaterThan(art.indexOf('className={cn(\'h-full w-full object-contain'));
    // The admin override branch renders SiteMascot before any transform, so an
    // owner's upload keeps its own orientation.
    expect(art.indexOf('<SiteMascot')).toBeLessThan(art.indexOf('object-contain'));
  });
});

describe('Poke Kati easter eggs (IS-06 / D4)', () => {
  it('is silent and stateless', () => {
    const code = stripComments(POKE);
    expect(code).not.toMatch(/AudioContext|webkitAudioContext|new Audio/);
    expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB/);
    expect(code).not.toMatch(/score|achievement|reward/i);
  });

  it('respects the motion preference and announces only what is shown', () => {
    expect(POKE).toContain('useMotionReduced');
    expect(stripComments(POKE)).toContain('useMotionReduced()');
    expect(POKE).toMatch(/role="status"/);
    // Marks are decorative and never announced.
    expect(POKE).toMatch(/aria-hidden="true"[\s\S]*PawIcon/);
    // The greeting is mounted only while revealed: nothing pre-exists in the
    // accessibility tree or the tab order.
    expect(POKE).toMatch(/\{greeting && \(/);
  });

  it('offers one named 44px-or-larger affordance with no focus trap', () => {
    expect(POKE).toContain('aria-label="ลูบหัวน้องกะทิ"');
    expect(POKE).toContain('type="button"');
    expect(POKE).not.toMatch(/onKeyDown|preventDefault\(\)/);
    expect(POKE).toMatch(/140px/);
  });
});
