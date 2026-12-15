/**
 * Storefront search refinement — pure ranking engine.
 *
 * Covers the behaviours the customer asked for: Thai/English normalization,
 * common Thai transliterations, product aliases, typo tolerance, partial
 * words, exact-match priority, duration and package recognition, and strict
 * rejection of unknown tokens (no misleading matches).
 */
import { describe, expect, it } from 'vitest';

import {
  canonicalizeSearchText,
  editDistance,
  normalizeSearchText,
  parseSearchQuery,
  rankSearchProducts,
  type SearchableProduct,
} from '@/lib/search/ranking';

const product = (
  id: string,
  name: string,
  extra: Partial<SearchableProduct> = {},
): SearchableProduct => ({
  id,
  name,
  slug: id,
  description: null,
  aliases: [],
  categoryName: '',
  categorySlug: '',
  variants: [],
  ...extra,
});

const CATALOGUE: SearchableProduct[] = [
  product('netflix-30', 'Netflix 30 วัน', {
    description: 'Netflix จอส่วนตัว ระยะเวลา 30 วัน',
    variants: [{ label: '30 วัน แบบจอ' }],
    categoryName: 'วิดีโอสตรีมมิ่ง',
  }),
  product('netflix-12m', 'Netflix 12 เดือน', {
    description: 'Netflix ระยะเวลา 12 เดือน',
    variants: [{ label: '12 เดือน' }],
    categoryName: 'วิดีโอสตรีมมิ่ง',
  }),
  product('hbo-7-4k', 'HBO Max 7 วัน 4K', {
    description: 'HBO Max จอส่วนตัว 4K ระยะเวลา 7 วัน',
    variants: [{ label: '7 วัน 4K (÷4)' }],
  }),
  product('hbo-30-4', 'HBO Max 30 วัน HD', {
    description: 'HBO Max แชร์ 4 คน ระยะเวลา 30 วัน',
    variants: [{ label: '30 วัน HD (÷4)' }],
  }),
  product('spotify-store', 'Spotify Premium ร้าน', {
    description: 'Spotify Premium เมลร้าน ระยะเวลา 30 วัน',
    variants: [{ label: '30 วัน เมลร้าน' }],
    categoryName: 'เพลง',
  }),
  product('youtube-customer', 'YouTube Premium ลูกค้า', {
    description: 'YouTube Premium เมลลูกค้า ระยะเวลา 30 วัน',
    variants: [{ label: '30 วัน เมลลค' }],
    categoryName: 'เพลง',
  }),
  product('capcut-7', 'CapCut 7 วัน', {
    description: 'CapCut Pro จอส่วนตัว ระยะเวลา 7 วัน',
    variants: [{ label: '7 วัน ส่วนตัว' }],
  }),
  product('m365', 'Microsoft 365 ร้าน', {
    description: 'Microsoft 365 เมลร้าน ใช้งานได้ทั้ง Word, Excel, PowerPoint',
    variants: [{ label: 'เมลร้าน' }],
  }),
  product('sold-out', 'E2E สินค้าหมด (ทดสอบ)', {
    aliases: ['e2e-sold-out'],
  }),
];

const ids = (query: string, options?: { relaxed?: boolean }): string[] =>
  rankSearchProducts(CATALOGUE, query, options).map((r) => r.id);

describe('search normalization and aliases', () => {
  it('normalizes Thai tone marks, karan, digits and spacing', () => {
    expect(normalizeSearchText('เน็ตฟลิกซ์')).toBe('เน็ตฟลิกซ');
    expect(normalizeSearchText('Netflix ๓๐ วัน')).toBe('netflix 30 วัน');
    expect(normalizeSearchText('30วัน')).toBe('30 วัน');
    expect(normalizeSearchText('  NETFLIX  ')).toBe('netflix');
  });

  it('maps Thai transliterations and abbreviations to the same product', () => {
    expect(ids('Netflix').sort()).toEqual(['netflix-12m', 'netflix-30']);
    expect(ids('เน็ตฟลิกซ์').sort()).toEqual(['netflix-12m', 'netflix-30']);
    expect(ids('เน็ต ฟลิก').sort()).toEqual(['netflix-12m', 'netflix-30']);
    expect(ids('สปอตติฟาย')).toEqual(['spotify-store']);
    expect(ids('ยูทูป')).toEqual(['youtube-customer']);
    expect(ids('yt')).toEqual(['youtube-customer']);
    expect(ids('เอชบีโอ').sort()).toEqual(['hbo-30-4', 'hbo-7-4k']);
    expect(ids('ไมโครซอฟท์')).toEqual(['m365']);
    expect(ids('แคปคัต')).toEqual(['capcut-7']);
  });

  it('uses product aliases from the database index', () => {
    expect(ids('e2e-sold-out')).toEqual(['sold-out']);
  });

  it('canonicalizes only matching aliases', () => {
    expect(canonicalizeSearchText('hbo max')).toBe('hbomax');
    expect(canonicalizeSearchText('prime video')).toBe('primevideo');
    expect(canonicalizeSearchText('ไม่มีคำนี้')).toBe('ไม่มีคำนี้');
  });
});

describe('search matching and ranking', () => {
  it('tolerates misspellings and partial words', () => {
    expect(ids('netflx').sort()).toEqual(['netflix-12m', 'netflix-30']);
    expect(ids('netfl').sort()).toEqual(['netflix-12m', 'netflix-30']);
    expect(ids('spotfy')).toEqual(['spotify-store']);
    expect(ids('capcu')).toEqual(['capcut-7']);
    expect(editDistance('netflx', 'netflix')).toBe(1);
  });

  it('prioritizes an exact product name over a partial match', () => {
    const ranked = rankSearchProducts(
      [
        product('a', 'Netflix 30 วัน'),
        product('b', 'Netflix 30 วัน แพ็กคู่'),
        product('c', 'Netflix Plus'),
      ],
      'Netflix 30 วัน',
    );
    expect(ranked[0]?.id).toBe('a');
  });

  it('recognizes subscription duration equivalents', () => {
    expect(parseSearchQuery('Netflix 1 เดือน').durations).toEqual([30]);
    expect(parseSearchQuery('Netflix 1 เดือน').tokens).toEqual(['netflix']);
    expect(ids('Netflix 1 เดือน')).toEqual(['netflix-30']);
    expect(ids('netflix 30 วัน')).toEqual(['netflix-30']);
    expect(ids('netflix 1 ปี')).toEqual(['netflix-12m']);
    expect(ids('netflix 12 เดือน')).toEqual(['netflix-12m']);
    expect(ids('Netflix 1m')).toEqual(['netflix-30']);
    expect(ids('CapCut 7d')).toEqual(['capcut-7']);
    expect(ids('HBO 1 สัปดาห์')).toEqual(['hbo-7-4k']);
  });

  it('rejects a duration the product does not offer', () => {
    expect(ids('Netflix 7 วัน')).toEqual([]);
    expect(ids('netflix 3 เดือน')).toEqual([]);
  });

  it('relaxed mode finds near matches without claiming the duration matches', () => {
    expect(ids('Netflix 7 วัน')).toEqual([]);
    expect(ids('Netflix 7 วัน', { relaxed: true }).sort()).toEqual(['netflix-12m', 'netflix-30']);
    // A duration-only query has no product relation to relax to.
    expect(ids('7 ปี', { relaxed: true })).toEqual([]);
  });

  it('recognizes seat / package variants', () => {
    expect(parseSearchQuery('4 จอ').seats).toEqual([4]);
    expect(parseSearchQuery('แชร์ 4 คน').seats).toEqual([4]);
    expect(ids('HBO 4 จอ').sort()).toEqual(['hbo-30-4', 'hbo-7-4k']);
    expect(ids('HBO 4k')).toEqual(['hbo-7-4k']);
    expect(ids('HBO ส่วนตัว')).toEqual(['hbo-7-4k']);
  });

  it('supports package words from descriptions (CapCut Pro)', () => {
    expect(ids('capcut pro')).toEqual(['capcut-7']);
  });

  it('rejects unknown tokens instead of returning misleading matches', () => {
    expect(ids('Netflixxyz')).toEqual([]);
    expect(ids('Netflix 7 วัน')).toEqual([]);
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
    expect(ids('ไม่มีสินค้านี้ในร้าน')).toEqual([]);
  });
});
