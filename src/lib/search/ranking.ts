/**
 * Storefront search — normalization, query parsing and relevance scoring.
 *
 * Pure functions only (no Prisma, no React) so the behaviour can be unit
 * tested directly. The data layer fetches active products and calls
 * `rankSearchProducts`; visibility rules (isActive, category subtree,
 * available-only) stay in the data layer, not here.
 *
 * Design goals:
 *  1. Thai and English customers find the same product:
 *     - Unicode NFC, lowercase, Thai digits, tone marks and karan removed so
 *       "เน็ตฟลิกซ์" and "เน็ตฟลิก" normalize to the same text.
 *     - Common Thai transliterations and alternative names map to one
 *       canonical product token (netflix, hbomax, youtube, ...). Product
 *       aliases from ProductAlias are indexed the same way.
 *  2. Typo tolerance and partial words: per-token prefix, substring and
 *     bounded Damerau-Levenshtein matching. A token that matches nothing
 *     rejects the product completely — no misleading fallback matches.
 *  3. Subscription duration and package recognition: a query duration
 *     (1 เดือน, 30 วัน, 1 ปี, 12m, 7d, ...) must equal a duration found in the
 *     product name, variant label or description (1 เดือน == 30 วัน,
 *     1 ปี == 12 เดือน). Seat counts (4 จอ, แชร์ 4 คน, ÷4) work the same way.
 *  4. Exact matches outrank partial and fuzzy matches; available products
 *     are ordered first by the caller (existing storefront policy).
 */

export interface SearchableVariant {
  label: string;
}

export interface SearchableProduct {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  aliases: string[];
  categoryName: string;
  categorySlug: string;
  variants: SearchableVariant[];
}

export interface ParsedSearchQuery {
  /** Normalized query, aliases replaced by canonical tokens. */
  canonical: string;
  /** Canonical tokens left after duration/seat/stop words are removed. */
  tokens: string[];
  /** Durations in days (1 month = 30, 1 year = 12 months = 360). */
  durations: number[];
  /** Seat / screen counts (÷4, แชร์ 4 คน, 4 จอ). */
  seats: number[];
}

export interface RankedSearchResult {
  id: string;
  score: number;
}

/**
 * Canonical product names. Each alias is normalized with the same function
 * as customer input. Add names here only when they refer to the same
 * product line — never unrelated products.
 */
const PLATFORM_ALIASES: Record<string, string[]> = {
  netflix: ['netflix', 'netflx', 'netflex', 'netflick', 'เน็ตฟลิกซ์', 'เน็ตฟลิก', 'เน็ตฟริก', 'เนทฟลิก', 'เน็ตฟีลิกซ์', 'nf'],
  hbomax: ['hbo max', 'hbo', 'hbomax', 'hbo go', 'เอชบีโอ', 'เอชบีโอแม็กซ์', 'เอชบีโอ แม็กซ์'],
  youtube: ['youtube', 'youtube premium', 'yt', 'ยูทูป', 'ยูทูบ', 'ยูทูปพรีเมียม', 'ยูทูบพรีเมียม'],
  spotify: ['spotify', 'spotify premium', 'สปอตติฟาย', 'สปอตฟาย', 'สปอติฟาย', 'สปอตีฟาย', 'สปอตีไฟว์'],
  primevideo: ['prime video', 'prime', 'amazon prime', 'แอมะซอน', 'ไพรม์', 'ไพรม์วิดีโอ'],
  microsoft365: ['microsoft 365', 'microsoft', 'microsoft365', 'ms365', 'office 365', 'office365', 'ไมโครซอฟต์', 'ไมโครซอฟท์', 'ออฟฟิศ 365'],
  capcut: ['capcut', 'capcut pro', 'แคปคัต', 'แคปคัท', 'แคปคัตโปร'],
  iqiyi: ['iqiyi', 'อ้ายฉีอี้', 'ไอคิวอี้', 'ไอคิวอี'],
  wetv: ['wetv', 'we tv', 'วีทีวี', 'เวทีวี'],
  youku: ['youku', 'ยูกุ', 'ยูคู'],
  oned: ['oned', 'one d', 'วันดี'],
  monomax: ['monomax', 'โมโนแมกซ์', 'โมโนแม็กซ์'],
  bilibili: ['bilibili', 'ปีลีปีลี', 'บิลิบิลิ', 'บิลิบิลี'],
  disney: ['disney', 'disney plus', 'disney+', 'ดิสนีย์', 'ดิสนีย์พลัส'],
};

const STOP_WORDS = new Set(['ราคา', 'ขอ', 'ซื้อ', 'buy', 'price', 'ของ', 'for', 'the', 'a', 'an']);

const TONE_AND_KARAN = /[\u0E48-\u0E4C]/g;
const THAI_DIGITS = /[\u0E50-\u0E59]/g;
const INVISIBLE = /[\u200B-\u200D\uFEFF\u00AD]/g;
const THAI_RANGE = /[\u0E00-\u0E7F]/;

/** Normalize customer text and catalogue text into one comparable form. */
export function normalizeSearchText(raw: string): string {
  let s = (raw ?? '').normalize('NFC').toLowerCase();
  s = s.replace(INVISIBLE, '');
  s = s.replace(TONE_AND_KARAN, '');
  s = s.replace(THAI_DIGITS, (ch) => String(ch.charCodeAt(0) - 0x0e50));
  // "30วัน" -> "30 วัน" so Thai runs do not swallow numbers.
  s = s.replace(/([0-9])(?=[\u0E00-\u0E7F])/g, '$1 ');
  s = s.replace(/([\u0E00-\u0E7F])(?=[0-9])/g, '$1 ');
  // (÷4) is a seat count in the real catalogue (written in normalized form).
  s = s.replace(/[÷]/g, ' แชร ');
  s = s.replace(/[^a-z0-9\u0E00-\u0E7F]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

const ALIAS_ENTRIES: Array<[alias: string, canonical: string]> = Object.entries(PLATFORM_ALIASES)
  .flatMap(([canonical, aliases]) => aliases.map((alias) => [normalizeSearchText(alias), canonical] as [string, string]))
  .sort((a, b) => b[0].length - a[0].length);

function replaceAliases(normalized: string): string {
  let out = ` ${normalized} `;
  for (const [alias, canonical] of ALIAS_ENTRIES) {
    if (!alias) continue;
    const needle = ` ${alias} `;
    if (out.includes(needle)) out = out.split(needle).join(` ${canonical} `);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Replace known Thai/English aliases with one canonical token. */
export function canonicalizeSearchText(normalized: string): string {
  if (!normalized) return '';
  const direct = replaceAliases(normalized);
  if (direct !== normalized) return direct;
  // Thai customers sometimes type a space inside a word ("เน็ต ฟลิก");
  // retry alias matching with Thai-only spaces removed before giving up.
  const compact = normalized.replace(/([\u0E00-\u0E7F])\s+(?=[\u0E00-\u0E7F])/g, '$1');
  if (compact !== normalized) {
    const viaCompact = replaceAliases(compact);
    if (viaCompact !== compact) return viaCompact;
  }
  return direct;
}

function durationDays(count: number, unit: 'day' | 'month' | 'year' | 'week'): number {
  if (unit === 'month') return count * 30;
  if (unit === 'year') return count * 360;
  if (unit === 'week') return count * 7;
  return count;
}

/** Calendar-equivalent duration: 1 ปี (360) and 365 วัน mean the same. */
function normalizeDurationDays(days: number): number {
  return days >= 360 && days <= 366 ? 360 : days;
}

function parseDurations(normalized: string): number[] {
  const found = new Set<number>();
  const patterns: Array<[RegExp, 'day' | 'month' | 'year' | 'week']> = [
    [/(\d+)\s*วัน/g, 'day'],
    [/(\d+)\s*เดือน/g, 'month'],
    [/(\d+)\s*ปี/g, 'year'],
    [/(\d+)\s*(?:สัปดาห|อาทิตย)/g, 'week'],
    [/(\d+)\s*(?:days?|d)\b/g, 'day'],
    [/(\d+)\s*(?:months?|mos?|m)\b/g, 'month'],
    [/(\d+)\s*(?:years?|yrs?|y)\b/g, 'year'],
    [/(\d+)\s*(?:weeks?|wks?|w)\b/g, 'week'],
  ];
  for (const [re, unit] of patterns) {
    for (const m of normalized.matchAll(re)) {
      const count = Number(m[1]);
      if (Number.isFinite(count) && count > 0) {
        found.add(normalizeDurationDays(durationDays(count, unit)));
      }
    }
  }
  if (/รายเดือน|เดือนละ|\bmonthly\b/.test(normalized)) found.add(30);
  if (/รายปี|ปีละ|\b(?:annual|yearly)\b/.test(normalized)) found.add(360);
  if (/รายสัปดาห|\bweekly\b/.test(normalized)) found.add(7);
  return [...found].sort((a, b) => a - b);
}

function stripDurations(normalized: string): string {
  return normalized
    .replace(/(\d+)\s*วัน/g, ' ')
    .replace(/(\d+)\s*เดือน/g, ' ')
    .replace(/(\d+)\s*ปี/g, ' ')
    .replace(/(\d+)\s*(?:สัปดาห|อาทิตย)/g, ' ')
    .replace(/(\d+)\s*(?:days?|d)\b/g, ' ')
    .replace(/(\d+)\s*(?:months?|mos?|m)\b/g, ' ')
    .replace(/(\d+)\s*(?:years?|yrs?|y)\b/g, ' ')
    .replace(/(\d+)\s*(?:weeks?|wks?|w)\b/g, ' ')
    .replace(/รายเดือน|เดือนละ|\bmonthly\b/g, ' ')
    .replace(/รายปี|ปีละ|\b(?:annual|yearly)\b/g, ' ')
    .replace(/รายสัปดาห|\bweekly\b/g, ' ');
}

const SEAT_PATTERNS = [
  /(?:แชร|ใช้|ได้|สำหรับ)?\s*(\d+)\s*(?:คน|จอ|เครื่อง|อุปกรณ์|บัญชี|profiles?|users?|devices?|screens?)/g,
  /แชร\s*(\d+)/g,
  /(\d+)\s*(?:profiles?|users?|devices?|screens?)\b/g,
];

function parseSeats(normalized: string): number[] {
  const found = new Set<number>();
  for (const re of SEAT_PATTERNS) {
    for (const m of normalized.matchAll(re)) {
      const count = Number(m[1]);
      if (Number.isFinite(count) && count > 0 && count <= 10) found.add(count);
    }
  }
  return [...found].sort((a, b) => a - b);
}

function stripSeats(normalized: string): string {
  return normalized
    .replace(/(?:แชร|ใช้|ได้|สำหรับ)?\s*(\d+)\s*(?:คน|จอ|เครื่อง|อุปกรณ์|บัญชี|profiles?|users?|devices?|screens?)/g, ' ')
    .replace(/แชร\s*(\d+)/g, ' ');
}

function tokenize(canonical: string): string[] {
  return canonical.split(' ').filter(Boolean);
}

export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const normalized = normalizeSearchText(raw);
  const durations = parseDurations(normalized);
  const seats = parseSeats(normalized);
  const withoutMeasurements = stripSeats(stripDurations(normalized));
  const canonical = canonicalizeSearchText(withoutMeasurements);
  let tokens = tokenize(canonical);
  const filtered = tokens.filter((t) => !STOP_WORDS.has(t));
  if (filtered.length > 0) tokens = filtered;
  return { canonical: tokens.join(' '), tokens, durations, seats };
}

/** Optimal string alignment distance (Damerau-Levenshtein, adjacent swaps). */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1);
      }
      dp[i]![j] = best;
    }
  }
  return dp[m]![n]!;
}

function typoTolerance(token: string): number {
  if (token.length >= 8) return 2;
  if (token.length >= 4) return 1;
  return 0;
}

/**
 * How well one query token matches a field. 0 = no match.
 * 4 exact token, 3 prefix, 2 substring, 1 fuzzy.
 */
function tokenLevel(token: string, fieldTokens: string[], fieldText: string): number {
  if (token.length === 0) return 0;
  if (fieldTokens.includes(token)) return 4;
  if (token.length >= 2 && fieldTokens.some((t) => t.startsWith(token) && t !== token)) return 3;
  if (token.length >= 3 || (token.length >= 2 && THAI_RANGE.test(token))) {
    if (fieldText.includes(token)) return 2;
  }
  const tolerance = typoTolerance(token);
  if (tolerance > 0) {
    for (const t of fieldTokens) {
      if (Math.abs(t.length - token.length) > tolerance) continue;
      if (editDistance(token, t) <= tolerance) return 1;
    }
  }
  return 0;
}

const FIELD_WEIGHTS = {
  name: [0, 70, 80, 110, 140] as const,
  alias: [0, 60, 75, 105, 130] as const,
  variant: [0, 45, 60, 80, 100] as const,
  description: [0, 15, 20, 25, 30] as const,
  category: [0, 8, 10, 12, 15] as const,
};

interface IndexedProduct {
  product: SearchableProduct;
  nameCanon: string;
  nameTokens: string[];
  aliasesCanon: string[];
  aliasTokens: string[];
  variantTexts: string[];
  variantTokens: string[];
  descriptionCanon: string;
  descriptionTokens: string[];
  categoryCanon: string;
  categoryTokens: string[];
  durations: Set<number>;
  variantDurations: Set<number>;
  seats: Set<number>;
}

function indexProduct(product: SearchableProduct): IndexedProduct {
  const nameNorm = normalizeSearchText(product.name);
  const nameCanon = canonicalizeSearchText(nameNorm);
  const nameTokens = tokenize(nameCanon);

  const aliases = product.aliases.map((alias) => canonicalizeSearchText(normalizeSearchText(alias)));
  const aliasTokens = aliases.flatMap(tokenize);

  const rawVariants = product.variants.map((v) => normalizeSearchText(v.label));
  // Derive explicit package words so "4 จอ" matches "(÷4)" / "แชร์ 4 คน".
  const variantTexts = rawVariants.map((raw) => {
    const seats = parseSeats(raw);
    const derived = seats.length ? ` แชร์ ${seats.join(' ')} คน ${seats.join(' ')} จอ` : '';
    return canonicalizeSearchText(raw + derived);
  });
  const variantTokens = variantTexts.flatMap(tokenize);

  const descriptionNorm = normalizeSearchText(product.description ?? '');
  const descriptionCanon = canonicalizeSearchText(descriptionNorm);
  const descriptionTokens = tokenize(descriptionCanon);

  const categoryCanon = canonicalizeSearchText(
    normalizeSearchText(`${product.categoryName} ${product.categorySlug}`),
  );
  const categoryTokens = tokenize(categoryCanon);

  const durations = new Set<number>();
  const variantDurations = new Set<number>();
  for (const d of parseDurations(nameNorm)) {
    durations.add(d);
    variantDurations.add(d);
  }
  for (const raw of rawVariants) {
    for (const d of parseDurations(raw)) {
      durations.add(d);
      variantDurations.add(d);
    }
  }
  for (const d of parseDurations(descriptionNorm)) durations.add(d);

  const seats = new Set<number>([...parseSeats(nameNorm), ...parseSeats(descriptionNorm)]);
  for (const raw of rawVariants) for (const s of parseSeats(raw)) seats.add(s);

  return {
    product,
    nameCanon,
    nameTokens,
    aliasesCanon: aliases,
    aliasTokens,
    variantTexts,
    variantTokens,
    descriptionCanon,
    descriptionTokens,
    categoryCanon,
    categoryTokens,
    durations,
    variantDurations,
    seats,
  };
}

function scoreIndexed(indexed: IndexedProduct, query: ParsedSearchQuery, relaxed: boolean): number {
  const { product, nameCanon, nameTokens, aliasesCanon, aliasTokens, variantTexts, variantTokens } = indexed;
  const queryDurations = query.durations;
  const querySeats = query.seats;
  let score = 0;

  // Hard duration filter: when the customer asks for a duration, a product
  // without that duration must not be shown as if it matched (relaxed=true
  // is only used for the "near matches" panel on an empty result page).
  if (queryDurations.length > 0) {
    const hasDuration = queryDurations.some((d) => indexed.durations.has(d));
    if (!hasDuration) {
      if (!relaxed) return 0;
    } else {
      const inNameOrVariant = queryDurations.some((d) => indexed.variantDurations.has(d));
      score += inNameOrVariant ? 220 : 60;
    }
  }

  if (querySeats.length > 0) {
    const hasSeats = querySeats.some((s) => indexed.seats.has(s));
    if (!hasSeats) {
      if (!relaxed) return 0;
    } else {
      score += 90;
    }
  }

  const { tokens, canonical } = query;

  if (tokens.length === 0) {
    // Measurement-only query (e.g. "30 วัน" or "4 จอ"). There are no text
    // tokens to relate products, so a non-matching duration/seat is always a
    // miss — even in relaxed mode.
    if (queryDurations.length === 0 && querySeats.length === 0) return 0;
    if (queryDurations.length > 0 && !queryDurations.some((d) => indexed.durations.has(d))) {
      return 0;
    }
    if (querySeats.length > 0 && !querySeats.some((s) => indexed.seats.has(s))) return 0;
    return score + 50;
  }

  // Every query token must match somewhere. Unknown tokens reject the product.
  let tokenScore = 0;
  for (const token of tokens) {
    const nameLevel = tokenLevel(token, nameTokens, nameCanon);
    const aliasLevel = tokenLevel(token, aliasTokens, aliasesCanon.join(' '));
    const variantLevel = tokenLevel(token, variantTokens, variantTexts.join(' '));
    const descriptionLevel = tokenLevel(token, indexed.descriptionTokens, indexed.descriptionCanon);
    const categoryLevel = tokenLevel(token, indexed.categoryTokens, indexed.categoryCanon);
    const best = Math.max(
      FIELD_WEIGHTS.name[nameLevel] ?? 0,
      FIELD_WEIGHTS.alias[aliasLevel] ?? 0,
      FIELD_WEIGHTS.variant[variantLevel] ?? 0,
      FIELD_WEIGHTS.description[descriptionLevel] ?? 0,
      FIELD_WEIGHTS.category[categoryLevel] ?? 0,
    );
    if (best <= 0) return 0;
    tokenScore += best;
  }
  score += tokenScore;

  if (canonical) {
    // Exact-match prioritization.
    if (nameCanon === canonical) score += 1000;
    else if (nameCanon.startsWith(canonical)) score += 450;
    else if (nameCanon.includes(canonical)) score += 320;

    if (aliasesCanon.some((a) => a === canonical)) score += 900;
    else if (aliasesCanon.some((a) => a.startsWith(canonical) || a.includes(canonical))) score += 260;

    if (variantTexts.some((v) => v === canonical)) score += 200;
    else if (variantTexts.some((v) => v.includes(canonical))) score += 150;

    if (indexed.descriptionCanon.includes(canonical)) score += 40;
    if (indexed.categoryCanon.includes(canonical)) score += 20;
  }

  // Small tie-break in favour of shorter names so "Netflix 30 วัน" is not
  // buried under a long product that happens to mention the same words.
  score -= Math.min(40, Math.floor(product.name.length / 5));
  return score;
}

/**
 * Rank active products against a customer query. Products with no match are
 * omitted. Scores are deterministic; equal scores keep the caller's order
 * (the caller applies the final tie-breakers).
 */
export function rankSearchProducts(
  products: SearchableProduct[],
  rawQuery: string,
  options: { relaxed?: boolean } = {},
): RankedSearchResult[] {
  const query = parseSearchQuery(rawQuery);
  const relaxed = options.relaxed === true;
  if (
    query.tokens.length === 0 &&
    query.durations.length === 0 &&
    query.seats.length === 0
  ) {
    return [];
  }
  const ranked: RankedSearchResult[] = [];
  for (const product of products) {
    const indexed = indexProduct(product);
    const score = scoreIndexed(indexed, query, relaxed);
    if (score > 0) ranked.push({ id: product.id, score });
  }
  return ranked.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
