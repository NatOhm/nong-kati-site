/**
 * The raster brand registry is evidence, not a wish list.
 *
 * Every entry names a file that must exist under `public/brand/`, weigh exactly
 * the bytes the registry records, decode as the format it claims, and carry the
 * SHA-256 prefix in its own filename. The protected masters are never copied
 * into the public tree (a 1.1–1.4 MB PNG in `public/` would be shipped to every
 * visitor and would bypass the optimization record entirely).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { BRAND_ASSETS, brandFallback, brandSrcSet, type BrandAssetId } from '@/lib/brandAssets';
import { BRAND_ILLUSTRATIONS, type BrandIllustrationId } from '@/lib/brandIllustrations';
import { HOMEPAGE_ART } from '@/lib/homepageArt';

const ROOT = path.join(__dirname, '..');
const PUBLIC_BRAND = path.join(ROOT, 'public', 'brand');
const IDS = Object.keys(BRAND_ASSETS) as BrandAssetId[];

describe('brand asset registry', () => {
  it('declares the four approved illustrations and nothing else', () => {
    expect(IDS.sort()).toEqual(['celebrate', 'hero', 'payment', 'shopping']);
    expect(BRAND_ASSETS.hero.revision).toBe(2);
    expect(BRAND_ASSETS.shopping.revision).toBe(2);
    expect(BRAND_ASSETS.payment.revision).toBe(7);
    expect(BRAND_ASSETS.celebrate.revision).toBe(5);
  });

  it('every source file exists, weighs what the registry says, and is AVIF or WebP', async () => {
    for (const id of IDS) {
      for (const source of BRAND_ASSETS[id].sources) {
        const file = path.join(ROOT, 'public', source.path.replace(/^\//, ''));
        expect(existsSync(file), `${id}: missing ${source.path}`).toBe(true);
        expect(statSync(file).size, `${id}: ${source.path} byte count`).toBe(source.bytes);

        const meta = await sharp(readFileSync(file)).metadata();
        // libvips reports AVIF as `heif`; the container is still AVIF (and the
        // extension/Content-Type the browser sees says so).
        expect(meta.format, `${source.path} format`).toBe(
          source.format === 'avif' ? 'heif' : source.format,
        );
        expect(meta.width, `${source.path} width`).toBe(source.width);
        expect(meta.height, `${source.path} height`).toBe(source.height);
        expect(meta.hasAlpha, `${source.path} keeps a transparent channel`).toBe(true);
      }
    }
  });

  it('names every file by the SHA-256 prefix of its own bytes', () => {
    for (const id of IDS) {
      for (const source of BRAND_ASSETS[id].sources) {
        const file = path.join(ROOT, 'public', source.path.replace(/^\//, ''));
        const hash = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
        expect(source.path, `${id}: content-hashed filename`).toContain(`.${hash}.`);
      }
    }
  });

  it('offers the same widths in both formats and never enlarges beyond the crop', () => {
    for (const id of IDS) {
      const asset = BRAND_ASSETS[id];
      const avif = asset.sources.filter((s) => s.format === 'avif').map((s) => s.width);
      const webp = asset.sources.filter((s) => s.format === 'webp').map((s) => s.width);
      expect(avif).toEqual(webp);
      for (const source of asset.sources) {
        expect(source.width).toBeLessThanOrEqual(asset.crop.width);
        // Aspect ratio of the derivative is the crop's, not a re-crop per size.
        const expected = Math.round((source.width * asset.crop.height) / asset.crop.width);
        expect(Math.abs(source.height - expected)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('srcset and fallback point only at derivative paths', () => {
    for (const id of IDS) {
      const asset = BRAND_ASSETS[id];
      expect(brandSrcSet(asset, 'avif')).toMatch(/^\/brand\/.+\.avif \d+w(, \/brand\/.+\.avif \d+w)*$/);
      expect(brandSrcSet(asset, 'webp')).toContain('.webp');
      const fallback = brandFallback(asset);
      expect(fallback.format).toBe('webp');
      expect(fallback.path.startsWith('/brand/')).toBe(true);
      expect(asset.sources.some((s) => s.width > fallback.width)).toBe(false);
    }
  });

  it('serves no PNG (and therefore no protected master) from public/brand', () => {
    // Directories are the isolated namespaces (`brand/homepage/` holds the
    // NK 2.0 reference artwork); only FILES are held to the naming rule.
    const files = readdirSync(PUBLIC_BRAND).filter((f) =>
      statSync(path.join(PUBLIC_BRAND, f)).isFile(),
    );
    expect(files.filter((f) => /\.png$/i.test(f))).toEqual([]);
    // Ids are kebab-case (`category-streaming`, `decor-vol1-01`, `sleep`), then
    // the display width, then the content hash.
    for (const file of files)
      expect(file).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-\d+\.[0-9a-f]{12}\.(avif|webp)$/);
  });
});

describe('NK 2.0 homepage artwork namespace', () => {
  const IDS = Object.keys(HOMEPAGE_ART) as Array<keyof typeof HOMEPAGE_ART>;
  const HOMEPAGE_BRAND = path.join(PUBLIC_BRAND, 'homepage');

  it('registers the accepted production set in an isolated namespace', () => {
    expect(IDS.length).toBe(80);
    for (const id of IDS) {
      const art = HOMEPAGE_ART[id];
      expect(art.src.startsWith('/brand/homepage/')).toBe(true);
      expect(art.master.length).toBeGreaterThan(0);
      expect(art.masterSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(['webp', 'svg']).toContain(art.format);
    }
    // Lettering ships as outlined vector; illustration as WebP.
    expect(HOMEPAGE_ART['gt-10-thank-you'].format).toBe('svg');
    expect(HOMEPAGE_ART['mascot-hero-v2'].format).toBe('webp');
    expect(HOMEPAGE_ART['gt-02-brand-wordmark-r2'].format).toBe('webp');
  });

  it('serves every registered file, weighs what the registry says, and is content hashed', async () => {
    for (const id of IDS) {
      const art = HOMEPAGE_ART[id];
      const file = path.join(ROOT, 'public', art.src.replace(/^\//, ''));
      expect(existsSync(file), `${id}: missing ${art.src}`).toBe(true);
      const bytes = readFileSync(file);
      expect(statSync(file).size, `${id}: byte count`).toBe(art.bytes);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
      expect(art.src, `${id}: content-hashed filename`).toContain(`.${hash}.`);

      if (art.format === 'webp') {
        const meta = await sharp(bytes).metadata();
        expect(meta.format, `${id}: format`).toBe('webp');
        expect(meta.width, `${id}: width`).toBe(art.width);
        expect(meta.height, `${id}: height`).toBe(art.height);
        expect(meta.hasAlpha, `${id}: keeps the transparent channel`).toBe(true);
      } else {
        expect(bytes.toString('utf8', 0, 200)).toContain('<svg');
      }
    }
  });

  it('keeps protected masters out of the public tree and out of PNG format', () => {
    const files = readdirSync(HOMEPAGE_BRAND);
    expect(files.filter((f) => /\.png$/i.test(f))).toEqual([]);
    for (const file of files)
      expect(file).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-\d+\.[0-9a-f]{12}\.(webp|svg)$/);
    // The whole above-the-fold scene stays inside a small payload budget.
    const heroFamily = IDS.filter((id) => /^he-0[1-6]-|^mascot-hero-v2$/.test(id));
    const bytes = heroFamily.reduce((sum, id) => sum + HOMEPAGE_ART[id].bytes, 0);
    expect(bytes).toBeLessThan(1_600_000);
  });
});

const ILLUSTRATION_IDS = Object.keys(BRAND_ILLUSTRATIONS) as BrandIllustrationId[];

describe('brand illustration registry (the assets outside Sprint 01)', () => {
  it('covers every approved asset: 4 mascots + base + sleep + 4 categories + 10 decor + the PA-03 bank = 21', () => {
    expect(ILLUSTRATION_IDS.sort()).toEqual(
      [
        'cloud-bank-v3',
        'category-editing',
        'category-music',
        'category-streaming',
        'category-tools',
        'decor-vol1-01',
        'decor-vol1-02',
        'decor-vol1-03',
        'decor-vol1-04',
        'decor-vol1-05',
        'decor-vol1-06',
        'decor-vol2-01',
        'decor-vol2-02',
        'decor-vol2-03',
        'decor-vol2-04',
        'mascot-base',
        'sleep',
      ].sort(),
    );
    expect(IDS.length + ILLUSTRATION_IDS.length).toBe(21);
  });

  it('every source file exists, weighs what the registry says, and decodes at its declared size', async () => {
    for (const id of ILLUSTRATION_IDS) {
      for (const source of BRAND_ILLUSTRATIONS[id].sources) {
        const file = path.join(ROOT, 'public', source.path.replace(/^\//, ''));
        expect(existsSync(file), `${id}: missing ${source.path}`).toBe(true);
        expect(statSync(file).size, `${id}: ${source.path} byte count`).toBe(source.bytes);

        const meta = await sharp(readFileSync(file)).metadata();
        expect(meta.format, `${source.path} format`).toBe(source.format === 'avif' ? 'heif' : source.format);
        expect(meta.width, `${source.path} width`).toBe(source.width);
        expect(meta.height, `${source.path} height`).toBe(source.height);
        expect(meta.hasAlpha, `${source.path} keeps a transparent channel`).toBe(true);
      }
    }
  });

  it('names every file by the SHA-256 prefix of its own bytes', () => {
    for (const id of ILLUSTRATION_IDS) {
      for (const source of BRAND_ILLUSTRATIONS[id].sources) {
        const file = path.join(ROOT, 'public', source.path.replace(/^\//, ''));
        const hash = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
        expect(source.path, `${id}: content-hashed filename`).toContain(`.${hash}.`);
      }
    }
  });

  it('offers the same widths in both formats and keeps each derivative aspect', () => {
    for (const id of ILLUSTRATION_IDS) {
      const asset = BRAND_ILLUSTRATIONS[id];
      const avif = asset.sources.filter((s) => s.format === 'avif').map((s) => s.width);
      const webp = asset.sources.filter((s) => s.format === 'webp').map((s) => s.width);
      expect(avif).toEqual(webp);
      for (const source of asset.sources) {
        expect(source.width).toBeLessThanOrEqual(asset.crop.width);
        const expected = Math.round((source.width * asset.crop.height) / asset.crop.width);
        expect(Math.abs(source.height - expected)).toBeLessThanOrEqual(1);
      }
    }
  });
});
