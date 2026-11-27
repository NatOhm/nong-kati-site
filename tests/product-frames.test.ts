/**
 * Product-frame overlay assets are evidence, not a wish list (P1).
 *
 * The forty owner-approved lossless WebP derivatives must exist under
 * `public/brand-frames/`, weigh exactly the bytes the registry records, decode
 * as square WebP with a transparent channel, and carry their own SHA-256 prefix
 * in the filename. The native 1254 px masters must never reach `public/` — they
 * are the source of record, not something to ship to a visitor.
 *
 * The set is deliberately separate from the twenty-artwork collection:
 * `tests/brand-assets.test.ts` enumerates `public/brand` and would reject these
 * filenames (and any subdirectory) outright.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  PRODUCT_FRAME_BACKGROUND_CLASS,
  PRODUCT_FRAME_INTRINSIC_SIZE,
  PRODUCT_FRAME_PRESETS,
  PRODUCT_FRAME_PRESET_IDS,
  PRODUCT_FRAME_TOTAL_BYTES,
  PRODUCT_FRAME_WIDTHS,
  frameFallbackSource,
  frameSrcSet,
} from '@/lib/productFrames';

const ROOT = path.join(__dirname, '..');
const PUBLIC_FRAMES = path.join(ROOT, 'public', 'brand-frames');

/** Byte totals from the approved inventory, per requested width. */
const EXPECTED_TOTAL_BY_WIDTH: Record<number, number> = {
  96: 35_456,
  128: 53_890,
  192: 96_180,
  256: 145_066,
  512: 419_812,
};

/**
 * Refinement 01 gate (PF-R3). Every preset used to inherit `dark:bg-clay-900`,
 * so all four resolved to the same #4D371F cocoa and the approved seasonal
 * distinction disappeared. A shared dark value is the regression, so the gate
 * is distinctness, not a specific list of hexes: a future preset may change a
 * hue, but it may not collapse two presets onto one matte.
 */
describe('product-frame surfaces (Refinement 01)', () => {
  it('gives every preset its own dark matte', () => {
    const mats = PRODUCT_FRAME_PRESET_IDS.map((id) => {
      const match = /dark:bg-\[(#[0-9a-f]{6})\]/.exec(PRODUCT_FRAME_BACKGROUND_CLASS[id]);
      expect(match, `${id}: dark matte`).not.toBeNull();
      return match![1];
    });
    expect(new Set(mats).size).toBe(PRODUCT_FRAME_PRESET_IDS.length);
  });
});

describe('product-frame registry (P1)', () => {
  it('declares exactly the four approved presets with their Thai and English names', () => {
    expect(PRODUCT_FRAME_PRESET_IDS).toEqual([
      'product-frame-pf-01',
      'product-frame-pf-02',
      'product-frame-pf-03',
      'product-frame-pf-04',
    ]);
    expect(PRODUCT_FRAME_PRESET_IDS.map((id) => PRODUCT_FRAME_PRESETS[id].englishName)).toEqual([
      'Everyday',
      'Christmas',
      'Songkran',
      'Loy Krathong',
    ]);
    for (const id of PRODUCT_FRAME_PRESET_IDS) {
      const preset = PRODUCT_FRAME_PRESETS[id];
      expect(preset.thaiName.length, `${id}: Thai name`).toBeGreaterThan(0);
      expect(preset.revision, `${id}: revision`).toBe(3);
      expect(preset.themes.light).toHaveLength(5);
      expect(preset.themes.dark).toHaveLength(5);
      expect(preset.themes.light.map((s) => s.width)).toEqual([...PRODUCT_FRAME_WIDTHS]);
      expect(preset.themes.dark.map((s) => s.width)).toEqual([...PRODUCT_FRAME_WIDTHS]);
    }
  });

  it('pins the approved total and each width’s byte total', () => {
    expect(PRODUCT_FRAME_TOTAL_BYTES).toBe(750_404);

    const byWidth = new Map<number, number>();
    for (const id of PRODUCT_FRAME_PRESET_IDS) {
      for (const theme of ['light', 'dark'] as const) {
        for (const source of PRODUCT_FRAME_PRESETS[id].themes[theme]) {
          byWidth.set(source.width, (byWidth.get(source.width) ?? 0) + source.bytes);
        }
      }
    }
    for (const [width, total] of Object.entries(EXPECTED_TOTAL_BY_WIDTH)) {
      expect(byWidth.get(Number(width)), `${width}w total bytes`).toBe(total);
    }
    const sum = [...byWidth.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBe(750_404);
  });

  it('every source exists, weighs what the registry says, and decodes as square WebP with alpha', async () => {
    for (const id of PRODUCT_FRAME_PRESET_IDS) {
      for (const theme of ['light', 'dark'] as const) {
        for (const source of PRODUCT_FRAME_PRESETS[id].themes[theme]) {
          const file = path.join(ROOT, 'public', source.path.replace(/^\//, ''));
          expect(existsSync(file), `${id}/${theme}: missing ${source.path}`).toBe(true);
          expect(statSync(file).size, `${source.path} byte count`).toBe(source.bytes);

          const meta = await sharp(readFileSync(file)).metadata();
          expect(meta.format, `${source.path} format`).toBe('webp');
          expect(meta.width, `${source.path} width`).toBe(source.width);
          expect(meta.height, `${source.path} height`).toBe(source.width);
          expect(meta.hasAlpha, `${source.path} keeps a transparent channel`).toBe(true);
        }
      }
    }
  });

  it('names every file by the SHA-256 prefix of its own bytes', () => {
    for (const id of PRODUCT_FRAME_PRESET_IDS) {
      for (const theme of ['light', 'dark'] as const) {
        for (const source of PRODUCT_FRAME_PRESETS[id].themes[theme]) {
          const file = path.join(ROOT, 'public', source.path.replace(/^\//, ''));
          const hash = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
          expect(source.path, `${source.path}: content-hashed filename`).toContain(`.${hash}.`);
          expect(source.sha256).toBe(hash);
        }
      }
    }
  });

  it('keeps light and dark alpha masks paired (same width set, same canvas)', () => {
    for (const id of PRODUCT_FRAME_PRESET_IDS) {
      const preset = PRODUCT_FRAME_PRESETS[id];
      for (const width of PRODUCT_FRAME_WIDTHS) {
        const light = preset.themes.light.find((s) => s.width === width)!;
        const dark = preset.themes.dark.find((s) => s.width === width)!;
        expect(dark.path, `${id} ${width}w distinct files`).not.toBe(light.path);
        expect(dark.height).toBe(light.height);
      }
    }
  });

  it('serves only the forty derivatives — no PNG and no native master in public', () => {
    const files = readdirSync(PUBLIC_FRAMES);
    expect(files).toHaveLength(40);
    expect(files.filter((f) => /\.png$/i.test(f))).toEqual([]);
    for (const file of files) {
      expect(file, file).toMatch(/^product-frame-pf-0[1-4]-v3-(light|dark)-(96|128|192|256|512)w\.[0-9a-f]{12}\.webp$/);
    }
    // A 1254 px master would be ~460–660 KB; nothing in the public tree is that big.
    for (const file of files) {
      expect(statSync(path.join(PUBLIC_FRAMES, file)).size, `${file} is a derivative`).toBeLessThan(100_000);
    }
  });

  it('srcset lists the five widths once, narrowest first, and the fallback is 256 px', () => {
    for (const id of PRODUCT_FRAME_PRESET_IDS) {
      for (const theme of ['light', 'dark'] as const) {
        const srcSet = frameSrcSet(id, theme);
        const entries = srcSet.split(', ');
        expect(entries).toHaveLength(5);
        expect(entries.map((e) => Number(e.split(' ')[1]!.replace('w', '')))).toEqual([
          96, 128, 192, 256, 512,
        ]);
        for (const entry of entries) expect(entry).toMatch(/^\/brand-frames\/.+\.webp \d+w$/);

        const fallback = frameFallbackSource(id, theme);
        expect(fallback.width).toBe(256);
        expect(fallback.path).toContain(`-${theme}-256w.`);
      }
    }
    expect(PRODUCT_FRAME_INTRINSIC_SIZE).toBe(512);
  });
});
