/**
 * Product-frame overlay registry — GENERATED, do not hand-edit.
 *
 * `node tmp/make-frame-registry.mjs` reads the owner-approved inventory at
 * `assets-source/brand/provenance/review/product-frames-export-v3/asset-inventory.json`,
 * copies the forty lossless WebP derivatives into `public/brand-frames/` and
 * writes this file. Bytes and hashes are the inventory's; the filenames are
 * content-hashed by the creative pipeline, so an edited overlay is a new file
 * and a new entry — never a silent swap.
 *
 * Deliberately separate from `brandAssets.ts` / `brandIllustrations.ts`: those
 * are the twenty-artwork collection, these are the four seasonal frame presets.
 * `tests/product-frames.test.ts` pins every number below against the bytes on
 * disk and against the inventory.
 *
 * Native 1254 px masters stay in `assets-source/` and are never served.
 */

export const PRODUCT_FRAME_WIDTHS = [96, 128, 192, 256, 512] as const;
export type ProductFrameWidth = (typeof PRODUCT_FRAME_WIDTHS)[number];

export type ProductFrameTheme = 'light' | 'dark';

export interface ProductFrameSource {
  width: ProductFrameWidth;
  height: number;
  /** Content-hashed public path, e.g. `/brand-frames/product-frame-pf-01-v3-light-96w.5c5195087c12.webp`. */
  path: string;
  bytes: number;
  /** First twelve hex characters of the file's SHA-256, as carried by the filename. */
  sha256: string;
}

export interface ProductFramePresetEntry {
  /** Stable logical id — the only value an administrator may submit. */
  id: ProductFramePresetId;
  slug: string;
  englishName: string;
  thaiName: string;
  family: 'everyday' | 'festival-holiday' | 'festival-thai';
  revision: number;
  masters: Record<ProductFrameTheme, { file: string; sha256: string }>;
  themes: Record<ProductFrameTheme, ProductFrameSource[]>;
}

export type ProductFramePresetId =
  | 'product-frame-pf-01'
  | 'product-frame-pf-02'
  | 'product-frame-pf-03'
  | 'product-frame-pf-04';

export const PRODUCT_FRAME_PRESETS: Record<ProductFramePresetId, ProductFramePresetEntry> = {
  'product-frame-pf-01': {
    id: 'product-frame-pf-01',
    slug: 'pf-01',
    englishName: 'Everyday',
    thaiName: 'กรอบประจำวัน',
    family: 'everyday',
    revision: 3,
    masters: {
      light: { file: 'pf-01-light-spacing-v3.png', sha256: '91d64c2016701f691318708eb12fbd4e3595db2d99af4c926c22df387db7ad85' },
      dark: { file: 'pf-01-dark-spacing-v3.png', sha256: '2aa08c582a03e94a825003d5a9b9b0f179b8b5aea56b4dedbdc944270ace902c' },
    },
    themes: {
      light: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-01-v3-light-96w.5c5195087c12.webp', bytes: 5494, sha256: '5c5195087c12' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-01-v3-light-128w.9c0bfa0a32c1.webp', bytes: 8138, sha256: '9c0bfa0a32c1' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-01-v3-light-192w.dfe051b7599f.webp', bytes: 14046, sha256: 'dfe051b7599f' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-01-v3-light-256w.16999ac7f746.webp', bytes: 21218, sha256: '16999ac7f746' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-01-v3-light-512w.81441e6180fa.webp', bytes: 61928, sha256: '81441e6180fa' },
      ],
      dark: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-01-v3-dark-96w.e44d688c8896.webp', bytes: 5370, sha256: 'e44d688c8896' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-01-v3-dark-128w.22c5dc9680e5.webp', bytes: 7998, sha256: '22c5dc9680e5' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-01-v3-dark-192w.761c347ac963.webp', bytes: 13796, sha256: '761c347ac963' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-01-v3-dark-256w.dbca36f0a5c5.webp', bytes: 20860, sha256: 'dbca36f0a5c5' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-01-v3-dark-512w.7ac6944eaa2c.webp', bytes: 60442, sha256: '7ac6944eaa2c' },
      ],
    },
  },
  'product-frame-pf-02': {
    id: 'product-frame-pf-02',
    slug: 'pf-02',
    englishName: 'Christmas',
    thaiName: 'กรอบคริสต์มาส',
    family: 'festival-holiday',
    revision: 3,
    masters: {
      light: { file: 'pf-02-light-spacing-v3.png', sha256: 'ec02a5fbaac74a9b0db6a3e1fbd1a92144221e0b2b4fc7685faf3e931114f7ec' },
      dark: { file: 'pf-02-dark-spacing-v3.png', sha256: 'c6df350e4ca01cd400748c6ac44371318d34c287b1c6678960d93e8bb9d49da6' },
    },
    themes: {
      light: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-02-v3-light-96w.5426a0111a8e.webp', bytes: 3758, sha256: '5426a0111a8e' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-02-v3-light-128w.3f5e176bdb54.webp', bytes: 5708, sha256: '3f5e176bdb54' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-02-v3-light-192w.e04dc0752e0b.webp', bytes: 10130, sha256: 'e04dc0752e0b' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-02-v3-light-256w.c6283ec4f596.webp', bytes: 15254, sha256: 'c6283ec4f596' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-02-v3-light-512w.d470fab745f2.webp', bytes: 43224, sha256: 'd470fab745f2' },
      ],
      dark: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-02-v3-dark-96w.ccf88fdfd253.webp', bytes: 3656, sha256: 'ccf88fdfd253' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-02-v3-dark-128w.62dd7850c1f1.webp', bytes: 5664, sha256: '62dd7850c1f1' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-02-v3-dark-192w.383ef4b7584e.webp', bytes: 10024, sha256: '383ef4b7584e' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-02-v3-dark-256w.24f0e27de45b.webp', bytes: 14944, sha256: '24f0e27de45b' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-02-v3-dark-512w.d73521a1931c.webp', bytes: 42380, sha256: 'd73521a1931c' },
      ],
    },
  },
  'product-frame-pf-03': {
    id: 'product-frame-pf-03',
    slug: 'pf-03',
    englishName: 'Songkran',
    thaiName: 'กรอบสงกรานต์',
    family: 'festival-thai',
    revision: 3,
    masters: {
      light: { file: 'pf-03-light-spacing-v3.png', sha256: 'ecf45c6df5cc094078910b2aa712b8e234dc72852dfd0c08ba619844d59af2da' },
      dark: { file: 'pf-03-dark-spacing-v3.png', sha256: '72de7534731eac12fca3cd06c04740f3f0f47d151a4cc9a9054986af40ec5067' },
    },
    themes: {
      light: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-03-v3-light-96w.19b64ce42e04.webp', bytes: 4678, sha256: '19b64ce42e04' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-03-v3-light-128w.01db9b95e21b.webp', bytes: 7192, sha256: '01db9b95e21b' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-03-v3-light-192w.fac197e47e9d.webp', bytes: 13422, sha256: 'fac197e47e9d' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-03-v3-light-256w.92aa672ae413.webp', bytes: 20224, sha256: '92aa672ae413' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-03-v3-light-512w.e637d6e43d4f.webp', bytes: 59186, sha256: 'e637d6e43d4f' },
      ],
      dark: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-03-v3-dark-96w.dc774f6be303.webp', bytes: 4596, sha256: 'dc774f6be303' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-03-v3-dark-128w.d87f92ea473f.webp', bytes: 7124, sha256: 'd87f92ea473f' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-03-v3-dark-192w.dfa5c3f79a95.webp', bytes: 13134, sha256: 'dfa5c3f79a95' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-03-v3-dark-256w.e38b2a44cafd.webp', bytes: 19880, sha256: 'e38b2a44cafd' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-03-v3-dark-512w.e487ab3bd925.webp', bytes: 57898, sha256: 'e487ab3bd925' },
      ],
    },
  },
  'product-frame-pf-04': {
    id: 'product-frame-pf-04',
    slug: 'pf-04',
    englishName: 'Loy Krathong',
    thaiName: 'กรอบลอยกระทง',
    family: 'festival-thai',
    revision: 3,
    masters: {
      light: { file: 'pf-04-light-spacing-v3.png', sha256: 'e0e876c3fae2480d42aa3da2e32c98370724e0adaec408101bf13a16b5f62909' },
      dark: { file: 'pf-04-dark-spacing-v3.png', sha256: 'ab5b2a44e99136acf066f5b0bf1d12f3101dcbfae4f7d1541c55566c50d98d89' },
    },
    themes: {
      light: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-04-v3-light-96w.10ce55464664.webp', bytes: 4006, sha256: '10ce55464664' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-04-v3-light-128w.93fa1ea2d82b.webp', bytes: 6082, sha256: '93fa1ea2d82b' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-04-v3-light-192w.f3f238bbe239.webp', bytes: 10940, sha256: 'f3f238bbe239' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-04-v3-light-256w.872db47978e8.webp', bytes: 16548, sha256: '872db47978e8' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-04-v3-light-512w.7074ce7669e3.webp', bytes: 48142, sha256: '7074ce7669e3' },
      ],
      dark: [
        { width: 96, height: 96, path: '/brand-frames/product-frame-pf-04-v3-dark-96w.a4083a51c6e3.webp', bytes: 3898, sha256: 'a4083a51c6e3' },
        { width: 128, height: 128, path: '/brand-frames/product-frame-pf-04-v3-dark-128w.895c8978c311.webp', bytes: 5984, sha256: '895c8978c311' },
        { width: 192, height: 192, path: '/brand-frames/product-frame-pf-04-v3-dark-192w.d3ea75405a81.webp', bytes: 10688, sha256: 'd3ea75405a81' },
        { width: 256, height: 256, path: '/brand-frames/product-frame-pf-04-v3-dark-256w.71977ca9c686.webp', bytes: 16138, sha256: '71977ca9c686' },
        { width: 512, height: 512, path: '/brand-frames/product-frame-pf-04-v3-dark-512w.b5c2ccf254eb.webp', bytes: 46612, sha256: 'b5c2ccf254eb' },
      ],
    },
  },
};

/** The four approved presets, in campaign order. Only these are selectable. */
export const PRODUCT_FRAME_PRESET_IDS = Object.keys(PRODUCT_FRAME_PRESETS) as ProductFramePresetId[];

/** Total bytes of the approved derivative set — pinned by the integrity test. */
export const PRODUCT_FRAME_TOTAL_BYTES = 750404;
