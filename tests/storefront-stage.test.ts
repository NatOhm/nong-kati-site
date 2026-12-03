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

  it('renders the production Hero Mascot V2 as the hero art (NK 2.0)', () => {
    // NK 2.0 (2026-12-02): the hero art is the accepted production export,
    // which already contains the pose's own cushion, not the old cropped
    // `hero` derivative. Both are the same approved master, but the reference
    // composition places the full square export (seating included).
    expect(POKE).toContain('asset="mascot-hero-v2"');
    expect(POKE).toContain('priority');
    // Size is owned by the scene's CSS (`.nk-hero-mascot` 42% phone / 34%
    // desktop since correction 06), so the art cannot drift from the layout.
    expect(GLOBALS).toMatch(/\.nk-hero-mascot\s*\{[^}]*width: 42%/);
    expect(GLOBALS).toMatch(/@media \(min-width: 768px\)[\s\S]*?\.nk-hero-mascot \{[^}]*width: 34%/);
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

  it('paints the approved polka disc behind the mascot (NK 2.0)', () => {
    // NK 2.0 replaces the two CSS dot fields with the accepted artwork layer:
    // the pink polka disc is a scene asset, positioned behind the mascot and
    // under every prop, and it never reads the administrator's accent.
    expect(HERO_STAGE).toContain('asset="he-01-pink-polka-disc"');
    // The disc layer is declared before the mascot's slot, so it paints behind
    // it in the scene's own DOM order.
    expect(HERO_STAGE.indexOf('he-01-pink-polka-disc')).toBeLessThan(
      HERO_STAGE.indexOf('nk-hero-mascot'),
    );
    expect(GLOBALS).toMatch(/\.nk-hero-disc\s*\{[^}]*z-index: 1;/);
    // The old CSS dot utilities are gone from the hero markup; the tokens stay
    // for the FAQ/other stage surfaces that still use them.
    expect(HERO_STAGE).not.toContain('stage-texture');
  });

  it('renders the accepted GT-01 lettering with the Thai words still in the DOM', () => {
    // NK 2.0: the headline is the approved graphic lettering (desktop and
    // mobile exports), and the words remain real text for search engines and
    // screen readers — the artwork is `alt=""` decoration.
    expect(HERO_STAGE).toContain('asset="gt-01-hero-headline-desktop-r2"');
    expect(HERO_STAGE).toContain('asset="gt-01-hero-headline-mobile-r2"');
    expect(HERO_STAGE).toContain('<h1 className="sr-only">');
    expect(HERO_STAGE).toContain('น้องกะทิ แอพพรีเมียม');
    // Enlarged from the placement proof, as the brief asks: 472px desktop.
    expect(GLOBALS).toMatch(/\.nk-hero-copy \.nk-hero-headline--desktop \{[^}]*width: 472px/);
  });

  it('carries the approved Cloud Bank V3 and the cream foreground in the scene (NK 2.0)', () => {
    // NK 2.0 uses the package's own 1200px cloud bank and the reference's cream
    // foreground wave, both absolutely positioned at the foot of the panel, so
    // a failed decode costs decoration and never moves the hero.
    expect(HERO_STAGE).toContain('asset="he-06-cloud-bank-v3"');
    expect(HERO_STAGE).toContain('asset="he-06-cream-foreground"');
    expect(GLOBALS).toMatch(/\.nk-hero-cloudbank \{[^}]*z-index: 6/);
    // The older PA-03 bank registry entry is untouched, so the contracts that
    // pin its approved master still hold.
    const bank = BRAND_ILLUSTRATIONS['cloud-bank-v3'];
    expect(bank.revision).toBe(3);
    expect(bank.master).toBe('pa03-hero-cloudbank-v3.png');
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

  it('keeps the admin mascot override in front of the production hero art (NK 2.0)', () => {
    // The production export is already drawn facing the copy, so the hero no
    // longer mirrors it (the old PI-R01 flip was for the cropped master). The
    // owner's upload still replaces the illustration, untransformed.
    const poke = stripComments(POKE);
    expect(poke).toContain('useMascotUrl()');
    expect(poke.indexOf('mascotUrl ?')).toBeLessThan(poke.indexOf('mascot-hero-v2'));
    expect(poke).toContain('SiteMascot');
    // The other poses keep MascotArt's optional mirror, still opt-in.
    const art = stripComments(MASCOT_ART);
    expect(art).toMatch(/facesLeft && '-scale-x-100'/);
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
    // The art box is the whole mascot column, which is ≥140px at every
    // approved width, so the tap target is always larger than 44px.
    expect(POKE).toContain('block w-full cursor-pointer');
    expect(GLOBALS).toMatch(/\.nk-hero-mascot \{[^}]*width: 42%/);
  });
});
