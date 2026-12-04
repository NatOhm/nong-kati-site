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
 * The 2026-12-03 supplement added five publisher-issued **upright cards**
 * (Prime Video, WeTV, Bilibili, YOUKU, Viu). They are 16:9 with a transparent
 * outer gutter and the square app icon centred on the canvas, so they fill the
 * card's wide media slot with the normal `object-cover` treatment instead of the
 * `object-contain` used for the square marks. `isCatalogueMark()` therefore
 * answers only for the square files; the cards are listed in
 * `CATALOGUE_CARD_MARKS` so the binding stays explicit.
 *
 * Gaps are deliberate and documented in `UNVERIFIED_SERVICE_MARKS`: HBO GO
 * (Thai HBO GO migrated to Max in 2024 and no clean standalone mark is
 * authorised) and Apple Music (Apple's guidelines do not cover reseller card
 * artwork). Those two products keep the approved category illustration — the
 * shop's existing fallback — rather than a redrawn or fabricated logo.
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

/**
 * Supplemental 16:9 publisher cards (2026-12-03 supplement). Same folder, same
 * explicit service keys; the card slot fills them with `object-cover`.
 */
export const CATALOGUE_CARD_MARKS = {
  'prime-video': 'prime-video-card-512.webp',
  wetv: 'wetv-card-512.webp',
  bilibili: 'bilibili-card-512.webp',
  youku: 'youku-card-512.webp',
  viu: 'viu-card-512.webp',
} as const;

export type CatalogueCardKey = keyof typeof CATALOGUE_CARD_MARKS;

/** Every 16:9 card URL the registry can produce. */
export const CATALOGUE_CARD_URLS: readonly string[] = Object.values(CATALOGUE_CARD_MARKS).map(
  (file) => `${CATALOGUE_MARK_DIR}${file}`,
);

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
  'apple-music',
] as const;

/**
 * True when `url` is one of the reviewed mark files. Used by the product card
 * to choose `object-contain` (marks have transparent padding) over
 * `object-cover` (photography fills its frame). Query strings and absolute
 * origins are tolerated; the pathname decides.
 */
export function isCatalogueCard(url: string | null | undefined): boolean {
  if (!url) return false;
  let path = url;
  try {
    path = new URL(url, 'http://local').pathname;
  } catch {
    return false;
  }
  return path.startsWith(CATALOGUE_MARK_DIR) && CATALOGUE_CARD_URLS.includes(path);
}

/**
 * Optical normalisation (2026-12-04), measured from the reviewed files' alpha
 * bounds: every square mark is a full-bleed tile (100% of its canvas), while each
 * 16:9 publisher card is an icon inside a transparent gutter — 214 px of a 512 px
 * canvas, 74.3% of its height. One CSS height for both therefore rendered a card
 * icon 33% taller than a mark. The card box is sized by that 0.743 factor (76 px
 * icon → 104 px box), so all twelve service logos share one optical height
 * without the artwork being resized, distorted or regenerated.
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
