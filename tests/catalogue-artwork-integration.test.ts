/**
 * Catalogue artwork integration (2026-12-03).
 *
 * Codex's `Nong-Kati-Catalogue-Artwork` package delivered five verified service
 * marks (Netflix, Disney+ Hotstar, Spotify, YouTube, iQIYI), four seasonal-only
 * cards and three gaps (HBO GO, VIU, Apple Music). This suite pins the parts
 * that a later edit can silently undo:
 *
 *   A — the registry lists exactly the verified marks and every file exists;
 *       nothing from the unverified list leaks into it.
 *   B — a mark is presented `object-contain` (it is a square tile with its own
 *       padding), while photography and administrator uploads keep `cover`.
 *   C — the fallback chain still ends at the approved category illustration,
 *       and ProductFrame still wraps a real `imageUrl`.
 *   D — a category inherits its first product's image for the drawer, and that
 *       inherited value must NOT be read as "an administrator replaced the
 *       category artwork". Codex's warning: assigning product images used to
 *       blank the designed environment.
 *   E — the semantic category mapping: movie-series → strawberry playback,
 *       music → golden-peach headphones-and-note, chinese-apps → lantern.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CATALOGUE_MARKS,
  CATALOGUE_MARK_URLS,
  CATALOGUE_MARK_DIR,
  UNVERIFIED_SERVICE_MARKS,
  isCatalogueMark,
} from '@/lib/catalogueArtwork';
import { categoryArtGroup } from '@/lib/categoryArt';

const ROOT = path.join(__dirname, '..');
const read = (p: string): string => readFileSync(path.join(ROOT, p), 'utf8');

const CARD = read('src/components/product/ProductCard.tsx');
const GLOBALS = read('src/app/globals.css');
const SHOWCASE = read('src/components/home/CategoryShowcase.tsx');
const PAGE = read('src/app/page.tsx');

describe('A · the reviewed mark registry', () => {
  it('lists exactly the five verified services', () => {
    expect(Object.keys(CATALOGUE_MARKS).sort()).toEqual([
      'disney-plus-hotstar',
      'iqiyi',
      'netflix',
      'spotify',
      'youtube',
    ]);
  });

  it('serves every mark from the public catalogue folder, non-empty', () => {
    for (const file of Object.values(CATALOGUE_MARKS)) {
      const abs = path.join(ROOT, 'public', CATALOGUE_MARK_DIR.replace(/^\//, ''), file);
      expect(existsSync(abs), `${file} exists`).toBe(true);
      expect(statSync(abs).size, `${file} is not empty`).toBeGreaterThan(1000);
    }
    expect(new Set(CATALOGUE_MARK_URLS).size).toBe(CATALOGUE_MARK_URLS.length);
  });

  it('keeps the documented gaps out of the registry', () => {
    for (const key of UNVERIFIED_SERVICE_MARKS) {
      expect(Object.keys(CATALOGUE_MARKS)).not.toContain(key);
    }
    expect([...UNVERIFIED_SERVICE_MARKS]).toEqual(
      expect.arrayContaining(['hbo-go', 'viu', 'apple-music']),
    );
  });

  it('matches only exact reviewed paths', () => {
    expect(isCatalogueMark('/brand/catalogue/netflix-90.webp')).toBe(true);
    expect(isCatalogueMark('https://cdn.example/brand/catalogue/spotify-90.webp?v=2')).toBe(true);
    // A lookalike filename, another folder, null and empty all fall through to
    // the category-artwork fallback.
    expect(isCatalogueMark('/brand/catalogue/netflix-90-evil.webp')).toBe(false);
    expect(isCatalogueMark('/products/netflix-90.webp')).toBe(false);
    expect(isCatalogueMark(null)).toBe(false);
    expect(isCatalogueMark('')).toBe(false);
  });
});

describe('B · card presentation', () => {
  it('contains a mark but covers photography and admin uploads', () => {
    expect(CARD).toContain('isCatalogueMark');
    expect(CARD).toContain("object-contain p-2 group-hover:scale-105");
    expect(CARD).toContain("'group-hover:scale-105'");
  });

  it('keeps ProductFrame and the approved fallback ahead of nothing else', () => {
    // imageUrl → ProductFrame (admin override + seasonal preset), else ProductArt.
    expect(CARD).toMatch(/\{imageUrl \?[\s\S]*?<ProductFrame[\s\S]*?: \([\s\S]*?<ProductArt/);
  });
});

describe('C · category artwork cannot be suppressed by product artwork', () => {
  it('never reads the inherited product image as an override', () => {
    expect(SHOWCASE).not.toContain('item.imageUrl');
    expect(SHOWCASE).not.toContain('group.imageUrl');
    expect(SHOWCASE).toContain('item.artworkUrl');
    expect(PAGE).not.toContain('imageUrl: group.imageUrl');
  });

  it('always plans an environment, whatever the catalogue images are', () => {
    // The plan used to short-circuit to `null` when a category carried an
    // image, which is how binding product images blanked the band.
    expect(SHOWCASE).not.toMatch(/if \(item\.imageUrl\) return null/);
    expect(SHOWCASE).toContain('const plan = items.map((item, i) => {');
    expect(SHOWCASE).toContain('const detected = categoryArtGroup(item.slug);');
  });

  it('keeps a genuine administrator artwork slot, rendered as the badge', () => {
    expect(SHOWCASE).toContain('{item.artworkUrl && (');
    expect(SHOWCASE).toContain('src={item.artworkUrl}');
  });
});

describe('D · semantic category mapping', () => {
  it('routes the three real catalogue slugs to their own environments', () => {
    expect(categoryArtGroup('movie-series')).toBe('streaming');
    expect(categoryArtGroup('music')).toBe('music');
    expect(categoryArtGroup('chinese-apps')).toBe('chinese');
  });

  it('keeps the keyword rules for renamed and child categories', () => {
    expect(categoryArtGroup('apple-music')).toBe('music');
    expect(categoryArtGroup('spotify-thailand')).toBe('music');
    expect(categoryArtGroup('chinese-miniseries')).toBe('chinese');
    expect(categoryArtGroup('productivity-tools')).toBe('productivity');
    expect(categoryArtGroup('netflix-series')).toBe('streaming');
    expect(categoryArtGroup('unclassified')).toBeNull();
  });

  it('gives music the golden-peach ground and the approved headphones motif', () => {
    const musicBlock = SHOWCASE.slice(
      SHOWCASE.indexOf('music: {'),
      SHOWCASE.indexOf('productivity: {'),
    );
    expect(musicBlock).toContain("brandMotif: 'category-music'");
    expect(musicBlock).toContain('#ffeacb 0%, #ffd9a6 55%, #ffc98c 100%');
    // A whole illustration gets its own scale, not the 182% character bleed.
    expect(SHOWCASE).toContain('nk-cat-brandart');
    expect(GLOBALS).toMatch(/\.nk-cat-brandart \{[^}]*height: 74%/);
    // The Productivity calendar must not be reused for music any more.
    expect(musicBlock).not.toContain('cat-02');
  });

  it('keeps CAT-01 for movie-series and CAT-03 for chinese-apps', () => {
    expect(SHOWCASE).toMatch(/streaming: \{[\s\S]*?cat-01-streaming-desktop-art-only[\s\S]*?cat-01-streaming-motif/);
    expect(SHOWCASE).toMatch(/chinese: \{[\s\S]*?cat-03-chinese-series-desktop-art-only[\s\S]*?cat-03-chinese-series-motif/);
  });
});
