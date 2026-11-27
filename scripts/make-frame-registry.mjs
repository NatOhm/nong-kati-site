/**
 * P1 · Product-frame asset integration.
 *
 * Copies the forty owner-approved lossless WebP derivatives out of
 * `assets-source/brand/generated/product-frames/optimized/v3/` into the app's
 * own public namespace and emits `src/lib/productFrameAssets.ts` from the
 * supplied inventory — bytes and SHA-256 come from the inventory, never from
 * this file, so the registry cannot disagree with the shipped files.
 *
 * Deliberate choices:
 *  - Target is `public/brand-frames/`, NOT `public/brand/`. tests/brand-assets
 *    enumerates every entry in `public/brand` and demands `<slug>-<digits>.<hash>.<ext>`;
 *    a `frames` subdirectory (or the `-96w` names) would fail that gate.
 *  - Native masters are never copied: 1254² PNGs in `public/` would ship ~4 MB
 *    to every visitor and bypass the optimization record.
 *  - Bytes are copied verbatim. No re-encode, no resize, no crop.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const APP = path.resolve(import.meta.dirname, '..');
const SRC = path.resolve(APP, '../../..', 'assets-source/brand/generated/product-frames/optimized/v3');
const INVENTORY = path.resolve(
  APP,
  '../../..',
  'assets-source/brand/provenance/review/product-frames-export-v3/asset-inventory.json',
);
const OUT_DIR = path.join(APP, 'public', 'brand-frames');
const OUT_TS = path.join(APP, 'src', 'lib', 'productFrameAssets.ts');

const PRESETS = {
  'product-frame-pf-01': { englishName: 'Everyday', thaiName: 'กรอบประจำวัน', family: 'everyday' },
  'product-frame-pf-02': { englishName: 'Christmas', thaiName: 'กรอบคริสต์มาส', family: 'festival-holiday' },
  'product-frame-pf-03': { englishName: 'Songkran', thaiName: 'กรอบสงกรานต์', family: 'festival-thai' },
  'product-frame-pf-04': { englishName: 'Loy Krathong', thaiName: 'กรอบลอยกระทง', family: 'festival-thai' },
};

const inventory = JSON.parse(readFileSync(INVENTORY, 'utf8'));
const records = inventory.records;
if (records.length !== 40) throw new Error(`expected 40 derivative records, saw ${records.length}`);

const mastersByKey = new Map(
  inventory.masterInventory.map((m) => [`${m.id}:${m.theme}`, m]),
);

mkdirSync(OUT_DIR, { recursive: true });

const presets = new Map();
let copied = 0;
let totalBytes = 0;

for (const record of records) {
  const preset = PRESETS[record.assetId];
  if (!preset) throw new Error(`unknown assetId ${record.assetId}`);
  const file = path.basename(record.file);
  const from = path.join(SRC, file);
  if (!existsSync(from)) throw new Error(`missing derivative ${file}`);

  // Verify before copying: the inventory is the contract.
  const buf = readFileSync(from);
  const hash = createHash('sha256').update(buf).digest('hex');
  if (hash !== record.sha256) throw new Error(`${file}: sha256 ${hash} != inventory ${record.sha256}`);
  if (buf.length !== record.bytes) throw new Error(`${file}: ${buf.length} bytes != inventory ${record.bytes}`);

  copyFileSync(from, path.join(OUT_DIR, file));
  copied += 1;
  totalBytes += buf.length;

  if (!presets.has(record.assetId)) {
    const masterKey = `${record.preset}:${record.theme}`;
    const master = mastersByKey.get(masterKey);
    if (!master) throw new Error(`no master for ${masterKey}`);
    presets.set(record.assetId, { ...preset, revision: record.revision, masters: {} , themes: { light: [], dark: [] } });
  }
  const entry = presets.get(record.assetId);
  entry.masters[record.theme] = { file: record.sourceMaster, sha256: record.sourceMasterSHA256 };
  entry.themes[record.theme].push({
    width: record.width,
    height: record.height,
    path: `/brand-frames/${file}`,
    bytes: record.bytes,
    sha256: record.sha256.slice(0, 12),
  });
}

for (const entry of presets.values()) {
  for (const theme of ['light', 'dark']) {
    entry.themes[theme].sort((a, b) => a.width - b.width);
    if (entry.themes[theme].length !== 5) throw new Error(`${entry.englishName} ${theme}: expected 5 widths`);
  }
}

const body = `/**
 * Product-frame overlay registry — GENERATED, do not hand-edit.
 *
 * \`node tmp/make-frame-registry.mjs\` reads the owner-approved inventory at
 * \`assets-source/brand/provenance/review/product-frames-export-v3/asset-inventory.json\`,
 * copies the forty lossless WebP derivatives into \`public/brand-frames/\` and
 * writes this file. Bytes and hashes are the inventory's; the filenames are
 * content-hashed by the creative pipeline, so an edited overlay is a new file
 * and a new entry — never a silent swap.
 *
 * Deliberately separate from \`brandAssets.ts\` / \`brandIllustrations.ts\`: those
 * are the twenty-artwork collection, these are the four seasonal frame presets.
 * \`tests/product-frames.test.ts\` pins every number below against the bytes on
 * disk and against the inventory.
 *
 * Native 1254 px masters stay in \`assets-source/\` and are never served.
 */

export const PRODUCT_FRAME_WIDTHS = [96, 128, 192, 256, 512] as const;
export type ProductFrameWidth = (typeof PRODUCT_FRAME_WIDTHS)[number];

export type ProductFrameTheme = 'light' | 'dark';

export interface ProductFrameSource {
  width: ProductFrameWidth;
  height: number;
  /** Content-hashed public path, e.g. \`/brand-frames/product-frame-pf-01-v3-light-96w.5c5195087c12.webp\`. */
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
${[...presets.keys()].map((id) => `  | '${id}'`).join('\n')};

export const PRODUCT_FRAME_PRESETS: Record<ProductFramePresetId, ProductFramePresetEntry> = {
${[...presets.entries()]
  .map(([id, p]) => {
    const src = (theme) =>
      p.themes[theme]
        .map(
          (s) =>
            `        { width: ${s.width}, height: ${s.height}, path: '${s.path}', bytes: ${s.bytes}, sha256: '${s.sha256}' },`,
        )
        .join('\n');
    return `  '${id}': {
    id: '${id}',
    slug: '${id.replace('product-frame-', '')}',
    englishName: '${p.englishName}',
    thaiName: '${p.thaiName}',
    family: '${p.family}',
    revision: ${p.revision},
    masters: {
      light: { file: '${p.masters.light.file}', sha256: '${p.masters.light.sha256}' },
      dark: { file: '${p.masters.dark.file}', sha256: '${p.masters.dark.sha256}' },
    },
    themes: {
      light: [
${src('light')}
      ],
      dark: [
${src('dark')}
      ],
    },
  },`;
  })
  .join('\n')}
};

/** The four approved presets, in campaign order. Only these are selectable. */
export const PRODUCT_FRAME_PRESET_IDS = Object.keys(PRODUCT_FRAME_PRESETS) as ProductFramePresetId[];

/** Total bytes of the approved derivative set — pinned by the integrity test. */
export const PRODUCT_FRAME_TOTAL_BYTES = ${totalBytes};
`;

writeFileSync(OUT_TS, body, 'utf8');
console.log(
  `copied ${copied} files (${totalBytes} bytes) -> public/brand-frames; wrote ${path.relative(APP, OUT_TS)}`,
);
console.log(`presets: ${[...presets.keys()].join(', ')}`);
