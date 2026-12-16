/**
 * CR-01 — final visual direction, approved at the creative level (2026-11-30).
 *
 * The five approved items are asserted from source here, because every one of
 * them is a measurement that a later Tailwind tweak can silently undo:
 *
 *  A — hero art 140 @320 / 175 @360 / 189 @390–430, 8px gutter, 4px gap.
 *  B — one brand lockup (Option A 38/19 under 390, Option B 44/22 from 390),
 *      rendered by the header, the drawer AND the footer.
 *  C5 — cocoa + strawberry fills behind one cream 4px die-cut outline on real
 *      HTML text, with night values.
 *  D — eight real streaming apps, inside `.drawer-scroll`, 44px ดูทั้งหมด.
 *  E — the artwork is a 40/48px corner badge and ONLY the count reserves it.
 *
 * The greeting bubble is pinned too: it must hang off the art box (so it
 * follows every approved mascot size) and exist only while it is shown.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HOMEPAGE_ART } from '@/lib/homepageArt';

const ROOT = process.cwd();
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

const stripComments = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');

const GLOBALS = read('src/app/globals.css');
const TOKENS = read('src/styles/tokens.css');
const STAGE = read('src/components/home/HeroStage.tsx');
const POKE = read('src/components/home/HeroMascotPoke.tsx');
const NAVBAR = read('src/components/layout/FacebookNavbar.tsx');
const SIDEBAR = read('src/components/layout/FacebookSidebar.tsx');
const FOOTER = read('src/components/layout/Footer.tsx');
const LOCKUP = read('src/components/brand/BrandLockup.tsx');
const PAGE = read('src/app/page.tsx');
const CATEGORY = read('src/components/home/CategoryShowcase.tsx');

describe('CR-01A — hero art 140 / 175 / 189', () => {
  it('drives the phone grid from the approved art track', () => {
    const grid = GLOBALS.match(/\.hero-grid\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(grid).toContain('grid-template-columns: minmax(0, 1fr) var(--hero-art-size)');
    expect(grid).toContain('column-gap: 4px');
    expect(grid).toContain('--hero-art-size: 140px');
    expect(GLOBALS).toMatch(/@media \(min-width: 341px\)[\s\S]*?--hero-art-size: 175px/);
    expect(GLOBALS).toMatch(/@media \(min-width: 390px\)[\s\S]*?--hero-art-size: 189px/);
    // Desktop keeps the concept's split and 364px art.
    expect(GLOBALS).toMatch(
      /@media \(min-width: 768px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(0, 0\.95fr\)[\s\S]*?--hero-art-size: 364px/,
    );
  });

  it('keeps the live copy in its protected column and sizes the mascot target', () => {
    expect(STAGE).toContain('nk-hero relative isolate overflow-hidden');
    expect(STAGE).toContain('nk-hero-copy');
    // 2026-12-05 (owner correction): the target follows the painted character
    // through the per-theme composition layer. One shared "66% of the section"
    // guess could not sit on two different paintings, and it drifted as soon as
    // the live copy made the section taller than the art, so the gate now locks
    // the contract (art box + per-theme character box) instead of one number.
    expect(GLOBALS).toMatch(/\.nk-hero-art \{[^}]*aspect-ratio: var\(--nk-hero-art-ratio/);
    expect(GLOBALS).toMatch(
      /@media \(max-width: 767px\)[\s\S]*?\.nk-hero-mascot \{[^}]*left: 51%[^}]*width: 30%/,
    );
    expect(GLOBALS).toMatch(
      /@media \(min-width: 768px\)[\s\S]*?\.nk-hero-mascot \{[^}]*left: 57\.5%[^}]*width: 23\.5%/,
    );
    // Movie Night seats her later in the frame (74% vs 69%), so the dark theme
    // moves the box with her rather than reusing the Cozy Day offsets.
    expect(GLOBALS).toMatch(/\[data-theme='dark'\] \.nk-hero-mascot \{[^}]*left: 63\.5%/);
    expect(GLOBALS).toMatch(/\.nk-hero-copy \{[^}]*max-width: 48%/);
    expect(stripComments(POKE)).toContain('nk-v2-mascot-hit');
  });

  it('reserves the scene layer with its intrinsic size (NK 2.0)', () => {
    // The production export reserves its own box (720×720 derivative recorded
    // in the registry), so the device pixel ratio decides the download instead
    // of five hand-written `sizes` steps.
    expect(HOMEPAGE_ART['mascot-hero-v2'].width).toBe(720);
    expect(HOMEPAGE_ART['mascot-hero-v2'].height).toBe(720);
    expect(HOMEPAGE_ART['mascot-hero-v2'].src.startsWith('/brand/homepage/')).toBe(true);
  });
});

describe('CR-01B — one brand lockup everywhere', () => {
  it('renders the shared lockup in header, drawer and footer', () => {
    expect(NAVBAR).toContain('<BrandLockup');
    expect(SIDEBAR).toContain('<BrandLockup');
    expect(FOOTER).toContain('<BrandLockup');
    expect(LOCKUP).toContain('<NavBrandMark />');
    expect(LOCKUP).toContain('nav-brand-lockup');
    expect(LOCKUP).toContain('nav-brand-wordmark');
  });

  it('drops the drawer’s alternate mark and label', () => {
    const drawer = stripComments(SIDEBAR);
    // The drawer used to draw HamsterFace in a shadowed circle beside a
    // `text-lg` label — a second brand identity one tap from the header.
    expect(drawer).not.toContain('HamsterFace');
    expect(drawer).not.toContain('text-lg');
  });

  it('steps 38/19 → 44/22 at 390 and nowhere else', () => {
    expect(GLOBALS).toMatch(/\.nav-brand-mark\s*\{[^}]*width: 38px/);
    expect(GLOBALS).toMatch(/\.nav-brand-wordmark\s*\{[^}]*font-size: 19px/);
    // Anchored on the brand rules: the hero grid has its own 390px block.
    const step = GLOBALS.match(
      /@media \(min-width: 390px\)\s*\{\s*\.nav-brand-mark[\s\S]*?\n\}/,
    )?.[0] ?? '';
    expect(step).toContain('width: 44px');
    expect(step).toContain('font-size: 22px');
    expect(step).toContain('gap: 10px');
    // No leftover 31px/38px breakpoint from PA-R03.
    expect(GLOBALS).not.toMatch(/width: 31px/);
  });

  it('keeps the footer’s own brand colour and the header hover', () => {
    expect(FOOTER).toContain('wordmarkClassName="text-footer-brand"');
    expect(NAVBAR).toContain('group-hover:scale-105');
    // The header lockup is still one 44px-tall target.
    expect(NAVBAR).toMatch(/aria-label="Nong-Kati หน้าหลัก"[\s\S]*?min-h-\[44px\]/);
  });
});

describe('CR-01C — hero lettering', () => {
  it('renders the accepted GT-01 lettering with the Thai words still in the DOM', () => {
    // NK 2.0 supersedes the CSS-stroke headline: the accepted graphic lettering
    // (the production package's GT-01) IS the visual, so no ordinary text is
    // substituted for it. The two words stay as a real `<h1>` for search
    // engines and screen readers, and the scene tokens that painted the old
    // sticker remain the night-safe palette for the rest of the stage.
    expect(STAGE).toContain('asset="gt-01-hero-headline-desktop-r2"');
    expect(STAGE).toContain('asset="gt-01-hero-headline-mobile-r2"');
    expect(STAGE).toContain('<h1 className="sr-only">');
    expect(STAGE).toContain('น้องกะทิ แอพพรีเมียม');
    expect(TOKENS).toContain('--stage-headline-cocoa: #5b3726');
    expect(TOKENS).toContain('--stage-headline-pink: #c73c64');
    expect(TOKENS).toContain('--stage-headline-outline: #fffaf0');
  });

  it('scales the lettering with the panel instead of a text utility chain', () => {
    // 472px desktop and a 176px phone lockup (narrowed in correction 01 so the
    // lettering clears the phone's protected column), both from the scene CSS.
    expect(GLOBALS).toMatch(/\.nk-hero-copy \.nk-hero-headline--desktop \{[^}]*width: 472px/);
    expect(GLOBALS).toMatch(/\.nk-hero-copy \.nk-hero-headline--mobile \{[^}]*width: 176px/);
    expect(GLOBALS).toContain('.nk-hero-copy .nk-hero-headline--desktop {\n  display: none;');
  });

  it('gives night its own fills and shadow', () => {
    const dark = TOKENS.match(/\[data-theme='dark'\] \.storefront-stage\s*\{[^}]*\}/)?.[0] ?? '';
    expect(dark).toContain('--stage-headline-cocoa: #f0cfa6');
    expect(dark).toContain('--stage-headline-pink: #f78aa8');
    expect(dark).toContain('--stage-headline-outline: #fff4e6');
    expect(dark).toContain('--stage-headline-shadow');
  });
});

describe('CR-01D — drawer app shortcuts', () => {
  const drawer = stripComments(SIDEBAR);

  it('reads eight real apps from the catalogue response', () => {
    expect(drawer).toContain("const SHORTCUT_ROOT = 'streaming-app'");
    expect(drawer).toContain('SHORTCUT_LIMIT = 8');
    expect(drawer).toContain('productCount ?? 0) > 0');
    expect(drawer).toContain('Boolean(c.imageUrl)');
    expect(drawer).toContain('.slice(0, SHORTCUT_LIMIT)');
    // No hand-written app list: the strip follows the admin's catalogue.
    expect(drawer).not.toMatch(/iQIYI|WeTV|OneD|Youku|HBO|MangoTV|GagaOOLala|Monomax/);
  });

  it('scrolls with the existing navigation instead of pinning itself', () => {
    const scrollStart = drawer.indexOf('drawer-scroll flex-1 overflow-y-auto');
    const strip = drawer.indexOf('aria-label="แอพยอดนิยม"');
    const nav = drawer.indexOf('<nav className="space-y-1"');
    expect(scrollStart).toBeGreaterThan(-1);
    expect(strip).toBeGreaterThan(scrollStart);
    expect(strip).toBeLessThan(nav);
  });

  it('keeps 44px targets and the approved 4 × 2 grid', () => {
    expect(drawer).toContain('grid grid-cols-4');
    // A literal DOM id in a reusable component is the duplicate-ID bug (R6).
    expect(drawer).not.toMatch(/id="drawer-/);
    expect(drawer).toMatch(/inline-flex min-h-\[44px\] items-center px-2 text-xs/);
    expect(drawer).toContain('min-h-[88px]');
    expect(drawer).toContain('line-clamp-2');
  });

  it('keeps every existing drawer destination intact', () => {
    // The eight static rows and their hrefs are untouched; the strip is an
    // addition above them, not a replacement.
    expect(drawer).toContain("label: 'หน้าหลัก'");
    expect(drawer).toContain("label: 'สินค้าทั้งหมด'");
    expect(drawer).toContain("href: '/orders/lookup'");
    expect(drawer).toContain('ดูเพิ่มเติม');
  });
});

describe('CR-01E — protected category text region', () => {
  it('turns the admin image into a corner badge inside the new card', () => {
    // Thresholds are CONTENT-BOX values: 148 − 20px phone padding and
    // 208 − 32px md padding. They produce the approved outcomes at every
    // measured tile width (hidden at 320, 40px at 360–430, 48px on desktop).
    // NK 2.0 moves the card into `CategoryShowcase`; the rule, the class and
    // the thresholds are the same, and an administrator upload still renders
    // as the badge instead of a full-bleed picture under the copy.
    const block = GLOBALS.slice(GLOBALS.indexOf('@container (min-width: 130px)'));
    expect(block).toContain('width: 40px');
    expect(block).toContain('height: 40px');
    expect(block).toContain('right: 8px');
    expect(block).toContain('bottom: 8px');
    expect(GLOBALS).toMatch(/@container \(min-width: 130px\)[\s\S]*?\.category-tile \.category-badge/);
    expect(GLOBALS).toMatch(/@container \(min-width: 176px\)[\s\S]*?width: 48px/);
    expect(CATEGORY).toContain('className="category-badge');
    expect(CATEGORY).toContain('category-tile');
    // The 96px disc classes are gone.
    expect(CATEGORY).not.toContain('h-24 w-24');
    expect(PAGE).not.toContain('h-24 w-24');
  });

  it('keeps the whole live region in its own protected column', () => {
    // Correction 01 replaced the corner-badge reservation with one protected
    // copy column that owns the icon, the name and the count together.
    // Correction 03 widened the phone column from 68% to 74% (and raised it
    // above the decoration) so the Thai names and counts clear the mascot on
    // the 390 px tile. Correction 13 kept 74% on the phone and narrowed the
    // desktop column to 60% so the targeted-v1 scenes' clear left 60 % holds
    // the badge, title and count together.
    expect(CATEGORY).toContain('nk-cat-copy');
    expect(CATEGORY).toContain('nk-cat-name');
    expect(CATEGORY).toContain('nk-cat-count');
    const contentCss = read('src/styles/storefront-content.css');
    expect(contentCss).toMatch(/\.nk-category-banner-art \{\s*grid-area: art/);
    expect(contentCss).toMatch(/\.nk-category-banner-copy \{\s*grid-area: copy/);
  });

  it('hides both badges until the approved width', () => {
    expect(GLOBALS).toMatch(/\.category-art,\s*\.category-badge\s*\{\s*display: none/);
    // NK 2.0: the built-in category art is the card's own composition (a
    // background layer, not a sized badge), so only an administrator upload
    // renders through `.category-badge`; the hide-until-width rule still owns it.
    expect(CATEGORY).toContain('className="category-badge');
  });
});

describe('CR-01 — mascot greeting bubble', () => {
  const poke = stripComments(POKE);

  it('follows the art box instead of a fixed offset', () => {
    // `top-full` anchors to the (now responsive) art box, so the bubble cannot
    // drift into the mascot or off the stage when the art grows.
    expect(poke).toContain('top-full');
    expect(poke).not.toContain('-bottom-4');
    expect(poke).toContain('z-20');
  });

  it('stays legible, centred and non-blocking', () => {
    expect(poke).toMatch(/role="status"/);
    expect(poke).toContain('bg-surface/95');
    expect(poke).toContain('max-w-full');
    expect(poke).toContain('mx-auto');
    expect(poke).toMatch(/text-\[11px\] font-semibold/);
  });

  it('exists only while shown and keeps the press affordance', () => {
    expect(poke).toMatch(/\{greeting && \(/);
    expect(poke).toContain('aria-label="ลูบหัวน้องกะทิ"');
    expect(poke).toContain('type="button"');
  });
});
