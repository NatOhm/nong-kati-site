/**
 * Approved storefront typography (2026-12-03) — Playpen Sans Thai + Anuphan.
 *
 * Codex's `typography/production-v1` package ships two self-hosted variable
 * WOFF2 faces (Playpen 600–700 for expressive copy, Anuphan 400–700 for the
 * functional UI and the ฿ fallback) plus the owner-selected CTA colour tokens.
 * This suite pins what a later edit can quietly undo:
 *
 *   A — exactly one @font-face per family, `swap`, the shipped weight ranges,
 *       and the two vendored files match the package digests;
 *   B — the SIL OFL notices stay next to the files (self-hosting without them
 *       is a licence defect);
 *   C — storefront-only scope: `.nk-type` is on the storefront shell, never on
 *       <body> or the management tree, so the admin UI keeps Mitr + Noto;
 *   D — the role split: prices/product names stay in Anuphan, hero/step/
 *       category/CTA copy is Playpen, prices never use the display stack;
 *   E — the verified CTA tokens: golden-orange with #421f17 labels for
 *       shopping/promo, strawberry-pink with #381b14 labels for purchase.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = path.join(__dirname, '..');
const read = (p: string): string => readFileSync(path.join(ROOT, p), 'utf8');

const CSS = read('src/app/nk-typography.css');
const LAYOUT = read('src/app/layout.tsx');
const ADMIN_LAYOUT = read('src/app/management/layout.tsx');
const SHELL = read('src/components/layout/FacebookLayout.tsx');
const HERO = read('src/components/home/HeroStage.tsx');
const PROMO = read('src/components/home/PromoBanner.tsx');
const CARD = read('src/components/product/ProductCard.tsx');
const STEPS = read('src/components/home/StepsSection.tsx');
const CATEGORY = read('src/components/home/CategoryShowcase.tsx');

const FONTS_DIR = 'public/brand/fonts/nk2/v1';

const PACKAGE_DIGESTS: Record<string, string> = {
  'playpen-sans-thai-600-700.woff2':
    'c20c1f75b716999327cc39f5e00bdaaf7f67bea6ae1fb48faeb8b41b29ed3261',
  'anuphan-400-700.woff2': '57744c928dbb5bfdd932783f2f5d6b83c74091d71c929d3e99e79b4e25e55ea6',
};

describe('A · the two self-hosted faces', () => {
  it('declares exactly one webfont face per family, with the shipped axes', () => {
    const faces = CSS.match(/@font-face \{[\s\S]*?\n\}/g) ?? [];
    // 2026-12-03 (CLS): loading-time stand-ins were added for the same two
    // families. They are local-only and carry no url, so they cost no request;
    // the count below pins the DOWNLOADED faces at one per family.
    const downloaded = faces.filter((face) => /src: url\(/.test(face));
    expect(downloaded).toHaveLength(2);
    expect(downloaded.join('\n')).toContain("font-family: 'NK Playpen Thai'");
    expect(downloaded.join('\n')).toContain('font-weight: 600 700');
    expect(downloaded.join('\n')).toContain("font-family: 'NK Anuphan'");
    expect(downloaded.join('\n')).toContain('font-weight: 400 700');
    const standIns = faces.filter((face) => /src: local\(/.test(face));
    for (const face of standIns) {
      expect(face).not.toMatch(/url\(/);
      expect(face).toMatch(/size-adjust: \d+(\.\d+)?%/);
    }
    // A second copy of either family would be a duplicate download.
    expect(CSS.match(/font-display: swap/g)).toHaveLength(4);
    expect(CSS).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
  });

  it('resolves each src to a vendored woff2 that matches the package digest', () => {
    const urls = [...CSS.matchAll(/src: url\('([^']+)'\) format\('woff2'\)/g)].map((m) => m[1]!);
    expect(urls).toHaveLength(2);
    for (const url of urls) {
      const file = path.join(ROOT, 'public', url.replace(/^\//, ''));
      expect(existsSync(file), `missing vendored font: ${url}`).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.subarray(0, 4).toString('latin1'), `${url} is a woff2`).toBe('wOF2');
      const name = path.basename(url);
      const digest = createHash('sha256').update(bytes).digest('hex');
      expect(digest, `${name} drifted from the approved package`).toBe(PACKAGE_DIGESTS[name]);
    }
  });
});

describe('B · licences travel with the files', () => {
  it('keeps both SIL OFL notices and names them', () => {
    for (const file of ['licenses/playpensansthai-OFL.txt', 'licenses/anuphan-OFL.txt']) {
      const abs = path.join(ROOT, FONTS_DIR, file);
      expect(existsSync(abs), `${file} exists`).toBe(true);
      expect(readFileSync(abs, 'utf8')).toContain('SIL OPEN FONT LICENSE');
    }
    expect(read(`${FONTS_DIR}/README.md`)).toMatch(/SIL Open Font License 1\.1/);
  });
});

describe('C · storefront-only scope', () => {
  it('puts the type class on the storefront shell, not on the document body', () => {
    expect(SHELL).toContain('nk-type relative min-w-0 flex-1');
    // Navbar + drawer + announcement strip are storefront chrome.
    expect(read('src/components/layout/FacebookNavbar.tsx')).toContain('nk-type sticky top-0');
    expect(read('src/components/layout/FacebookSidebar.tsx')).toContain('nk-type drawer-scroll');
    expect(read('src/components/home/AnnouncementBar.tsx')).toContain('nk-type relative bg-gradient-to-r');
  });

  it('leaves the administrative interface on its existing stack', () => {
    expect(ADMIN_LAYOUT).not.toContain('nk-type');
    expect(LAYOUT).not.toMatch(/<body[^>]*nk-type/);
    // The management tree never receives a role class.
    const adminSidebar = read('src/components/admin3/Admin3Sidebar.tsx');
    expect(adminSidebar).not.toContain('nk-t-');
  });

  it('imports the stylesheet once, after the legacy vendored faces', () => {
    expect(LAYOUT.match(/import '\.\/nk-typography\.css';/g)).toHaveLength(1);
    expect(LAYOUT.indexOf("import './fonts.css';")).toBeLessThan(
      LAYOUT.indexOf("import './nk-typography.css';"),
    );
  });
});

describe('D · the role split', () => {
  it('sets expressive roles in the display stack', () => {
    expect(CSS).toMatch(/\.nk-t-hero-lead \{[\s\S]*?font-family: var\(--nk-font-display\)/);
    expect(CSS).toMatch(/\.nk-t-step \{[\s\S]*?font-family: var\(--nk-font-display\)/);
    expect(CSS).toMatch(/\.nk-t-category \{[\s\S]*?font-family: var\(--nk-font-display\)/);
    expect(CSS).toMatch(/\.nk-t-cta \{[\s\S]*?font-family: var\(--nk-font-display\)/);
    // The display stack falls through to Anuphan for ฿ (Playpen lacks U+0E3F),
    // then to the metric stand-ins while the woff2 files are still arriving.
    expect(CSS).toMatch(
      /--nk-font-display:\s*'NK Playpen Thai', 'NK Anuphan', 'NK Playpen Fallback',\s*'NK Anuphan Fallback', Tahoma,\s*sans-serif;/,
    );
    expect(CSS).toMatch(/--nk-font-ui:\s*'NK Anuphan', 'NK Anuphan Fallback', Tahoma, sans-serif;/);
  });

  it('keeps product names, prices and body copy in Anuphan', () => {
    expect(CSS).toMatch(/\.nk-t-product \{[\s\S]*?font-family: var\(--nk-font-ui\)/);
    expect(CSS).toMatch(/\.nk-t-price,\n\.nk-type \.product-price \{[\s\S]*?font-family: var\(--nk-font-ui\)/);
    expect(CSS).toMatch(/\.nk-t-body \{[\s\S]*?font-family: var\(--nk-font-ui\)/);
    expect(CSS).toMatch(/font-variant-numeric: lining-nums tabular-nums/);
  });

  it('carries the classes on the real storefront surfaces', () => {
    expect(HERO).toContain('nk-hero-lead nk-t-hero-lead');
    expect(HERO).toContain('nk-hero-copy nk-t-hero-copy');
    expect(HERO).toContain('nk-hero-trust-title nk-t-trust');
    expect(HERO).toContain('nk-hero-cta nk-t-cta nk-cta-orange');
    expect(STEPS).toContain('nk-t-step');
    expect(CATEGORY).toContain('nk-cat-name nk-t-category');
    expect(CARD).toContain('nk-t-product');
    expect(CARD).toContain('nk-t-cta nk-cta-pink');
    expect(PROMO).toContain('nk-t-cta nk-cta-orange');
  });

  it('keeps the approved hero copy and its clause-level wrapping', () => {
    // Literal spaces survive hiding the desktop break, so "ฟังเพลง และอีก" never
    // becomes "ฟังเพลงและอีก", and only the short phrases are unbreakable.
    expect(HERO).toContain('<span className="nk-t-keep">ดูหนัง</span>{\' \'}');
    expect(HERO).toContain('<span className="nk-t-keep">ฟังเพลง</span>{\' \'}');
    expect(HERO).toContain('<br className="nk-t-hero-break" />');
    expect(HERO).toContain('และอีกมากมายในที่เดียว!');
  });
});

describe('E · the verified CTA tokens', () => {
  it('uses golden-orange with chocolate labels for shopping and promo', () => {
    expect(CSS).toContain('--nk-cta-orange-ink: #421f17;');
    expect(CSS).toMatch(/--nk-cta-orange-fill: linear-gradient\(180deg, #ffb648, #f79a2b, #ef8a18\)/);
    expect(CSS).toMatch(/--nk-cta-orange-hover: linear-gradient\(180deg, #ffc45a, #faaa38, #f39722\)/);
  });

  it('uses strawberry-pink with chocolate labels for purchase', () => {
    expect(CSS).toContain('--nk-cta-pink-ink: #381b14;');
    expect(CSS).toContain('--nk-cta-pink-fill: #f2557d;');
    expect(CSS).toContain('--nk-cta-pink-hover: #fb6d91;');
    // The pink token owns the label colour, so a stale `text-white` utility
    // cannot leave a white label on the pastel fill.
    expect(CSS).toMatch(
      /\.nk-type \.nk-cta-pink,[\s\S]*?\{[^}]*color: var\(--nk-cta-pink-ink\)/,
    );
  });
});
