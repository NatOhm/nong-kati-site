/**
 * Movie Night surface parity — source-level gates (correction 14, 2026-12-04).
 *
 * Build 699 was approved in Cozy Day only. A dark-mode capture then showed a
 * cream header whose labels had flipped to clay-300 (1.27:1), cocoa section
 * lettering on cocoa ground (~1.1:1), white step cards, a white product stage
 * with an invisible title, and a FAQ card one step lighter than every other
 * dark card.
 *
 * Each gate below pins one half of the pair that was missing: every literal
 * cream surface that carries live text must publish a night twin, and the
 * storefront typography roles must re-declare their ink per theme. The rules
 * are static so a future "just one more cream card" cannot land silently; the
 * rendered counterpart is the two-theme capture at 320/390/1440.
 *
 *  M1 — the stage navbar's literal cream has a [data-theme='dark'] twin that
 *       reads the published token, not a second hand-picked hex.
 *  M2 — dark mode uses the supplied night lettering exports.
 *  M3 — the step card and its scene have night twins.
 *  M4 — the product stage / title / meta / wishlist have night twins.
 *  M5 — the FAQ card uses the raised cocoa step and light question ink.
 *  M6 — the storefront ink tokens are re-declared for dark, except the promo
 *       ink, which sits on the approved pink artwork in both themes.
 *  M7 — the phone trust strip is a list with no line clamp, so business copy
 *       is never truncated.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const GLOBALS = path.join(process.cwd(), 'src/app/globals.css');
const TYPOGRAPHY = path.join(process.cwd(), 'src/app/nk-typography.css');
const CARD = path.join(process.cwd(), 'src/components/product/ProductCard.tsx');
const NAV = path.join(process.cwd(), 'src/components/home/MobileBottomNav.tsx');

let css = '';
let typography = '';
let card = '';
let nav = '';

beforeAll(() => {
  css = readFileSync(GLOBALS, 'utf8');
  typography = readFileSync(TYPOGRAPHY, 'utf8');
  card = readFileSync(CARD, 'utf8');
  nav = readFileSync(NAV, 'utf8');
});

describe('Movie Night surface parity', () => {
  it('M1: the stage navbar has a night twin built from tokens', () => {
    expect(css).toMatch(
      /\[data-theme='dark'\] \[data-nav-surface='stage'\]\s*\{[^}]*background-color:\s*var\(--bg-nav\)/,
    );
  });

  it('M2: GT section lettering uses explicit dark artwork', () => {
    const art = readFileSync(path.join(process.cwd(), 'src/components/brand/HomeScene.tsx'), 'utf8');
    expect(art).toContain('artwork.dark[dark].src');
    expect(css).toMatch(/\[data-theme='dark'\] \.nk-v2-paint \{ --art-selected: var\(--art-dark\)/);
    expect(css).not.toContain('.nk-heading-art');
  });

  it('M3: step cards and their artwork have night twins', () => {
    expect(css).toMatch(/\[data-theme='dark'\] \.nk-step-card\s*\{[^}]*background-color:/);
    const art = readFileSync(path.join(process.cwd(), 'src/components/brand/HomeScene.tsx'), 'utf8');
    expect(art).toContain('artwork.dark[step].src');
  });

  it('M4: the product card carries one themed surface and readable ink', () => {
    expect(card).toContain('product-stage');
    expect(css).toMatch(/\[data-theme='dark'\] \.product-stage\s*\{/);
    expect(css).toMatch(/\[data-theme='dark'\] \.product-card-premium \.product-title\s*\{/);
    expect(css).toMatch(/\[data-theme='dark'\] \.product-card-premium \.product-sub\s*\{/);
    expect(css).toMatch(/\[data-theme='dark'\] \.product-card-premium \.product-wish\s*\{/);
  });

  it('M5: the FAQ card uses the raised cocoa step with light ink', () => {
    expect(css).toMatch(/\[data-theme='dark'\] \.nk-faq-card\s*\{[^}]*background-color:/);
    expect(css).toMatch(/\[data-theme='dark'\] \.nk-faq-card \.nk-t-faq\s*\{[^}]*color:/);
  });

  it('M6: storefront ink is re-declared per theme, promo ink is not', () => {
    const night = typography.match(/\[data-theme='dark'\] \.nk-type\s*\{([^}]*)\}/);
    expect(night).not.toBeNull();
    const body = night?.[1] ?? '';
    for (const name of ['--nk-text-primary', '--nk-text-secondary', '--nk-text-price']) {
      expect(body).toContain(name);
    }
    // The promo sentence sits on the approved pink band in both themes.
    expect(body).not.toContain('--nk-text-promo');
  });

  it('M7: the phone trust strip is complete, not clamped', () => {
    const block = css.match(/\.nk-hero-trust-desc\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(block).toContain('display: block');
    expect(block).not.toContain('-webkit-line-clamp');
    expect(block).not.toContain('overflow: hidden');
    // Three columns only from md up; a phone is one full-width row per badge.
    expect(css).toMatch(/\.nk-hero-trust\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  });

  it('client polish: darker inactive taskbar ink and a filled active icon', () => {
    expect(nav).toContain('text-[#5b3726]');
    expect(nav).toContain("fill={active ? 'currentColor' : 'none'}");
  });
});
