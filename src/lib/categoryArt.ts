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

/**
 * NK 2.0 reference compositions. The production package ships three category
 * card sets (CAT-01 streaming, CAT-02 productivity, CAT-03 Chinese series), so
 * a catalogue slug is grouped by meaning rather than by exact slug: the shop
 * owner can rename or add a child category and the right card art still
 * follows, while an unknown slug falls back to a plain tinted card.
 *
 * Order matters — a Chinese-series child of a streaming group must match
 * `chinese` before the generic streaming test.
 */
export type CategoryArtGroup = 'streaming' | 'music' | 'productivity' | 'chinese';

/**
 * Exact, semantic slugs first (the three real NK 2.0 categories), then the
 * keyword rules for renamed or child categories. `music` has its own group so
 * the shop's music category stops being dealt the Productivity calendar: the
 * approved category-music headphones-and-note artwork is the music motif, on
 * the golden-peach environment.
 */
const EXACT_GROUPS: Record<string, CategoryArtGroup> = {
  'movie-series': 'streaming',
  music: 'music',
  'chinese-apps': 'chinese',
};

const GROUP_RULES: Array<{ test: RegExp; group: CategoryArtGroup }> = [
  { test: /chinese|miniseries|mini-series|cdrama|asian|จีน/i, group: 'chinese' },
  { test: /music|spotify|song|เพลง/i, group: 'music' },
  { test: /tool|workspace|productiv|design|vpn|office|micro|canva|ทำงาน/i, group: 'productivity' },
  { test: /stream|netflix|hbo|disney|video|anime|series|สตรีม/i, group: 'streaming' },
];

export function categoryArtGroup(slug: string | null | undefined): CategoryArtGroup | null {
  if (!slug) return null;
  const exact = EXACT_GROUPS[slug.trim().toLowerCase()];
  if (exact) return exact;
  return GROUP_RULES.find((rule) => rule.test.test(slug))?.group ?? null;
}
