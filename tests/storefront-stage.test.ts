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
