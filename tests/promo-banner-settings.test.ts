/**
 * Promo banner settings (D16 / nk-04 §2.1) — parse, normalize, fail closed.
 *
 * The section must not exist until an operator turns it on, and it must never
 * become a link to an unvalidated destination. Every refusal below is a rule
 * the storefront relies on, so each one is a test rather than a comment.
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PROMO_BANNER,
  hasPromoBannerCta,
  normalizePromoBannerBody,
  parsePromoBanner,
  promoBannerVisible,
  safeCtaHref,
  type PromoBannerSettings,
} from '@/lib/promoBanner';

describe('promo banner defaults', () => {
  it('is disabled by default — no section until an operator turns it on', () => {
    expect(DEFAULT_PROMO_BANNER.enabled).toBe(false);
    expect(promoBannerVisible(DEFAULT_PROMO_BANNER)).toBe(false);
  });

  it('falls back to the disabled default for malformed or non-object rows', () => {
    for (const raw of ['', 'not json', 'null', '[]', '"x"', '42']) {
      expect(parsePromoBanner(raw)).toEqual(DEFAULT_PROMO_BANNER);
    }
  });
});

describe('parsePromoBanner', () => {
  it('reads a full row and trims/clamps the copy', () => {
    const parsed = parsePromoBanner(
      JSON.stringify({
        enabled: true,
        headline: `  ${'ห'.repeat(120)}  `,
        body: 'b'.repeat(400),
        ctaLabel: 'c'.repeat(60),
        ctaHref: '  /search  ',
        tone: 'peach',
      }),
    );
    expect(parsed.enabled).toBe(true);
    expect(parsed.headline).toHaveLength(80);
    expect(parsed.body).toHaveLength(200);
    expect(parsed.ctaLabel).toHaveLength(24);
    expect(parsed.ctaHref).toBe('/search');
    expect(parsed.tone).toBe('peach');
  });

  it('only `true` enables the banner; unknown tones fall back to coral', () => {
    expect(parsePromoBanner(JSON.stringify({ enabled: 'yes' })).enabled).toBe(false);
    expect(parsePromoBanner(JSON.stringify({ enabled: 1 })).enabled).toBe(false);
    expect(parsePromoBanner(JSON.stringify({ tone: 'neon' })).tone).toBe('coral');
  });

  it('an enabled banner with no headline is not visible (fail closed)', () => {
    const settings: PromoBannerSettings = { ...DEFAULT_PROMO_BANNER, enabled: true };
    expect(promoBannerVisible(settings)).toBe(false);
    expect(promoBannerVisible({ ...settings, headline: '   ' })).toBe(false);
    expect(promoBannerVisible({ ...settings, headline: 'โปรโมชัน' })).toBe(true);
  });
});

describe('safeCtaHref', () => {
  it('accepts internal paths and absolute http(s) URLs', () => {
    expect(safeCtaHref('/search')).toBe('/search');
    expect(safeCtaHref('/category/streaming?x=1')).toBe('/category/streaming?x=1');
    expect(safeCtaHref('https://example.com/promo')).toBe('https://example.com/promo');
    expect(safeCtaHref('http://example.com/')).toBe('http://example.com/');
  });

  it('rejects protocol-relative, javascript:, data: and relative values', () => {
    for (const raw of [
      '//evil.example/x',
      'javascript:alert(1)',
      'data:text/html,<script>',
      'ftp://example.com',
      'search',
      'mailto:a@b.c',
    ]) {
      expect(safeCtaHref(raw)).toBe('');
    }
  });

  it('a CTA needs both a label and a validated destination', () => {
    const base = { ...DEFAULT_PROMO_BANNER };
    expect(hasPromoBannerCta({ ...base, ctaLabel: 'ช้อปเลย' })).toBe(false);
    expect(hasPromoBannerCta({ ...base, ctaHref: '/search' })).toBe(false);
    expect(hasPromoBannerCta({ ...base, ctaLabel: 'ช้อปเลย', ctaHref: '/search' })).toBe(true);
  });
});

describe('normalizePromoBannerBody', () => {
  const current: PromoBannerSettings = {
    enabled: true,
    headline: 'หัวข้อเดิม',
    body: 'ข้อความเดิม',
    ctaLabel: 'ช้อปเลย',
    ctaHref: '/search',
    tone: 'coral',
  };

  it('keeps stored values for fields the body omits (a partial save cannot blank copy)', () => {
    expect(normalizePromoBannerBody({}, current)).toEqual(current);
  });

  it('applies only valid incoming fields', () => {
    const next = normalizePromoBannerBody(
      { enabled: false, ctaHref: 'javascript:alert(1)', tone: 'peach' },
      current,
    );
    expect(next.enabled).toBe(false);
    expect(next.headline).toBe(current.headline);
    expect(next.ctaHref).toBe('');
    expect(next.tone).toBe('peach');
  });

  it('never stores HTML-bearing destinations', () => {
    const next = normalizePromoBannerBody(
      { ctaHref: 'https://example.com/"><script>alert(1)</script>' },
      current,
    );
    expect(next.ctaHref.startsWith('https://example.com/')).toBe(true);
    expect(next.ctaHref).not.toContain('<script>');
  });
});
