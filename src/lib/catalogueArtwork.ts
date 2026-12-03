/**
 * Catalogue artwork — verified service marks for product cards.
 *
 * NK 2.0 catalogue integration (2026-12-03), from Codex's
 * `Nong-Kati-Catalogue-Artwork` package (`product-mapping.csv`,
 * `category-mapping.csv`, `asset-manifest.csv`). Only the marks the package
 * marks as *clean reuse* or *newly sourced* are listed here; every one of them
 * is a square, whole-tile export with its own transparent padding, so the card
 * renders it `object-contain` instead of the `object-cover` used for
 * photography. Everything else keeps the existing fallback chain:
 *
 *   product.imageUrl (administrator override, authoritative)
 *     → ProductFrame (seasonal preset, unchanged)
 *     → ProductArt (approved category illustration → mascot-base)
 *
 * Why a registry rather than a naming convention: Codex's handoff is explicit
 * that a preview slug or a database id must never be treated as a production
 * identifier:
 *
 *   “Use a reviewed stable service key, bound explicitly per product.
 *    product-mapping.csv gives the exact safe bindings for this preview.”
 *
 * So the bindings live in the preview seed (`tmp/nk2-demo-db.mjs`), which sets
 * `Product.imageUrl` to the file below for exactly those products, and this
 * module only answers "is this URL one of the reviewed mark files?" so the
 * card can present it correctly. No substring/keyword matching, no guessing.
 *
 * Gaps are deliberate and documented in `UNVERIFIED_SERVICE_MARKS`: HBO GO,
 * VIU and Apple Music have no verified mark, and Prime Video, WeTV, Bilibili
 * and Youku only exist as seasonal promotional cards. Those products keep the
 * approved category illustration — the shop's existing fallback — rather than
 * a redrawn or fabricated logo.
 */

/** Public path every verified mark is served from. */
export const CATALOGUE_MARK_DIR = '/brand/catalogue/';

/**
 * Reviewed service key → package file. Keys are the `Suggested stable artwork
 * key` column of Codex's mapping, so the seed and any future admin tool speak
 * the same language.
 */
export const CATALOGUE_MARKS = {
  netflix: 'netflix-90.webp',
  'disney-plus-hotstar': 'disney-plus-hotstar-256.webp',
  spotify: 'spotify-90.webp',
  youtube: 'youtube-82.webp',
  iqiyi: 'iqiyi-86.webp',
} as const;

export type CatalogueMarkKey = keyof typeof CATALOGUE_MARKS;

/** Every mark URL the registry can produce. */
export const CATALOGUE_MARK_URLS: readonly string[] = Object.values(CATALOGUE_MARKS).map(
  (file) => `${CATALOGUE_MARK_DIR}${file}`,
);

/**
 * Services with no verified product mark. Listed so the gap is explicit and
 * testable: these keys must never gain a mark without a new, reviewed package.
 */
export const UNVERIFIED_SERVICE_MARKS = [
  'hbo-go',
  'viu',
  'apple-music',
  'prime-video', // seasonal card exists, neutral mark does not
  'wetv',
  'bilibili',
  'youku',
] as const;

/**
 * True when `url` is one of the reviewed mark files. Used by the product card
 * to choose `object-contain` (marks have transparent padding) over
 * `object-cover` (photography fills its frame). Query strings and absolute
 * origins are tolerated; the pathname decides.
 */
export function isCatalogueMark(url: string | null | undefined): boolean {
  if (!url) return false;
  let path = url;
  try {
    path = new URL(url, 'http://local').pathname;
  } catch {
    return false;
  }
  return path.startsWith(CATALOGUE_MARK_DIR) && CATALOGUE_MARK_URLS.includes(path);
}
