/**
 * Catalogue artwork integration (2026-12-03).
 *
 * Codex's `Nong-Kati-Catalogue-Artwork` package delivered five verified service
 * marks (Netflix, Disney+ Hotstar, Spotify, YouTube, iQIYI); the 2026-12-03
 * supplement added five publisher-issued 16:9 cards (Prime Video, WeTV,
 * Bilibili, YOUKU, Viu). HBO GO and Apple Music keep the approved fallback.
 * This suite pins the parts that a later edit can silently undo:
 *
 *   A — the registry lists exactly the verified marks and cards, every file
 *       exists, and nothing from the unverified list leaks into either.
 *   B — a square mark is presented `object-contain` (it is a tile with its own
 *       padding) while a 16:9 card, photography and administrator uploads keep
 *       `cover` — the cards must not inherit the square-mark treatment.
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
  CATALOGUE_CARD_MARKS,
  CATALOGUE_CARD_URLS,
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
      expect(Object.keys(CATALOGUE_CARD_MARKS)).not.toContain(key);
    }
    // Only these two keep the approved category illustration.
    expect([...UNVERIFIED_SERVICE_MARKS].sort()).toEqual(['apple-music', 'hbo-go']);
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

describe('A2 · the supplemental publisher cards', () => {
  it('lists exactly the five reviewed services', () => {
    expect(Object.keys(CATALOGUE_CARD_MARKS).sort()).toEqual([
      'bilibili',
      'prime-video',
      'viu',
      'wetv',
      'youku',
    ]);
  });

  it('serves every card from the public catalogue folder, non-empty', () => {
    for (const file of Object.values(CATALOGUE_CARD_MARKS)) {
      const abs = path.join(ROOT, 'public', CATALOGUE_MARK_DIR.replace(/^\//, ''), file);
      expect(existsSync(abs), `${file} exists`).toBe(true);
      expect(statSync(abs).size, `${file} is not empty`).toBeGreaterThan(5000);
      // The reviewed export is the 512 × 288 upright card, not a square mark.
      expect(file).toMatch(/-card-512\.webp$/);
    }
    expect(new Set(CATALOGUE_CARD_URLS).size).toBe(CATALOGUE_CARD_URLS.length);
  });

  it('keeps cards on the cover treatment instead of the square-mark one', () => {
    for (const url of CATALOGUE_CARD_URLS) {
      expect(isCatalogueMark(url), `${url} must not be contained`).toBe(false);
    }
    expect(CATALOGUE_MARK_URLS.filter((url) => CATALOGUE_CARD_URLS.includes(url))).toEqual([]);
  });
});

describe('B · card presentation', () => {
  it('contains a mark but covers photography and admin uploads', () => {
    expect(CARD).toContain('isCatalogueMark');
    expect(CARD).toContain('isCatalogueCard');
    // Correction 14 (2026-12-04): the mark keeps `object-contain` (never a
    // crop) in one optical box, so a wide wordmark cannot outscale an icon mark
    // on the same row. Correction 18 raised that box to 76 px (62 px on the
    // short phone stage) and gave the 16:9 publisher cards their own contained
    // box: their icon fills 74.3 % of a 512x288 canvas, so 104 px renders the
    // icon at the same 76 px optical height as a mark instead of the 96 px a
    // `cover` fill produced. Artwork, proportions and fallbacks are untouched.
    expect(CARD).toContain(
      'product-logo max-h-[62px] max-w-[86%] object-contain group-hover:scale-105 md:max-h-[76px]',
    );
    expect(CARD).toContain(
      "'max-h-[84px] max-w-[90%] object-contain group-hover:scale-105 md:max-h-[104px]'",
    );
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

  it('uses a dedicated responsive V2 scene and verified mark for each featured category', () => {
    expect(SHOWCASE).toContain("streaming: { scene: 'category-streaming' }");
    expect(SHOWCASE).toContain("music: { scene: 'category-music' }");
    expect(SHOWCASE).toContain("chinese: { scene: 'category-chinese-apps' }");
    expect(SHOWCASE).toContain("return 'he-05-spotify-badge'");
    // The Bilibili plate replaced the old YouTube fallback, and the lantern is
    // decoration inside the scene instead of the chip mark.
    expect(SHOWCASE).not.toMatch(/group === 'chinese'\) return null/);
    expect(SHOWCASE).toMatch(/group === 'chinese'\) return 'he-05-bilibili-badge'/);
  });
});
