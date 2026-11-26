import type { BrandIllustrationId } from '@/lib/brandIllustrations';

/**
 * Category slug → approved category illustration.
 *
 * The catalogue's real slugs (`streaming`, `video-streaming`, `asian-streaming`,
 * `music`, `tools`, `editing`, plus children such as `chinese-miniseries` and
 * `workspace`) are matched to the four illustrations the artwork set ships.
 * Matching is on purpose keyword-based rather than exact: the shop owner can add
 * a streaming child category without a code change, and an unknown slug falls
 * back to no artwork rather than putting a music note on a tool.
 */
const RULES: Array<{ test: RegExp; asset: BrandIllustrationId }> = [
  { test: /music|spotify|song/i, asset: 'category-music' },
  { test: /edit|cut|movie-maker|premiere|capcut/i, asset: 'category-editing' },
  { test: /tool|workspace|design|vpn|office/i, asset: 'category-tools' },
  { test: /stream|netflix|hbo|disney|video|anime|series|miniseries/i, asset: 'category-streaming' },
];

export function categoryIllustration(slug: string | null | undefined): BrandIllustrationId | null {
  if (!slug) return null;
  return RULES.find((rule) => rule.test.test(slug))?.asset ?? null;
}
