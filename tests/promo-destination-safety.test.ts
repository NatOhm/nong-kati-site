/**
 * Promotional CTA destination safety (2026-12-03).
 *
 * The preview's CTA was saved as `/promotions`: the admin page lives at
 * `/management/promotions` and the storefront has no sibling route, so the
 * button rendered and answered 404. Two things are pinned here:
 *
 *   · the classifier knows which internal paths this build serves, including
 *     dynamic segments and query strings, and treats external http(s) links as
 *     out of scope instead of failing them;
 *   · the resolution stays non-blocking — the PUT handler and the editor both
 *     WARN about an unknown internal path and still save it, because a shop may
 *     legitimately point at a page added later. No production data is
 *     rewritten and no custom destination is overridden.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkCtaDestination, isKnownStorefrontPath } from '@/lib/storefrontRoutes';

const ROOT = path.join(__dirname, '..');
const read = (p: string): string => readFileSync(path.join(ROOT, p), 'utf8');

describe('destination classifier', () => {
  it('accepts the storefront routes that exist', () => {
    for (const href of [
      '/',
      '/search',
      '/search?category=music&sort=price-asc',
      '/recommended',
      '/checkout',
      '/product/netflix-premium-1-เดือน',
      '/category/chinese-apps',
      '/orders/lookup',
      '/legal/refund-policy',
    ]) {
      expect(isKnownStorefrontPath(href), href).toBe(true);
    }
    expect(checkCtaDestination('/search')?.kind).toBe('known');
  });

  it('flags the path that caused the preview 404', () => {
    expect(checkCtaDestination('/promotions')).toEqual({ kind: 'unknown', path: '/promotions' });
    expect(isKnownStorefrontPath('/promotions')).toBe(false);
    // The admin page is a different app surface, not a storefront destination.
    expect(isKnownStorefrontPath('/management/promotions')).toBe(false);
  });

  it('does not try to judge external destinations', () => {
    expect(checkCtaDestination('https://example.com/sale')?.kind).toBe('external');
    expect(isKnownStorefrontPath('https://example.com/sale')).toBe(true);
  });

  it('rejects what safeCtaHref already refuses', () => {
    expect(checkCtaDestination('')?.kind).toBe('invalid');
    expect(checkCtaDestination('javascript:alert(1)')?.kind).toBe('invalid');
    expect(checkCtaDestination('//evil.example/path')?.kind).toBe('invalid');
    expect(isKnownStorefrontPath('javascript:alert(1)')).toBe(false);
  });

  it('ignores query strings, hashes and a trailing slash', () => {
    expect(checkCtaDestination('/search/?q=netflix#top')).toEqual({ kind: 'known', path: '/search' });
    expect(checkCtaDestination('/promotions/?x=1')).toEqual({
      kind: 'unknown',
      path: '/promotions',
    });
  });
});

describe('the warning is wired, and stays a warning', () => {
  const ROUTE = read('src/app/api/v1/admin/settings/promo-banner/route.ts');
  const EDITOR = read('src/app/management/promo-banner/page.tsx');

  it('the PUT handler reports an unknown destination without refusing it', () => {
    expect(ROUTE).toContain('checkCtaDestination');
    expect(ROUTE).toContain("code: 'CTA_DESTINATION_UNKNOWN'");
    expect(ROUTE).toContain('ctaWarning');
    // No 400 for an unknown-but-well-formed internal path: only the existing
    // HEADLINE_REQUIRED refusal may appear.
    expect(ROUTE).not.toMatch(/CTA_DESTINATION_UNKNOWN[\s\S]{0,200}status: 400/);
  });

  it('the editor shows the warning inline', () => {
    expect(EDITOR).toContain('checkCtaDestination');
    expect(EDITOR).toContain('ctaWarning');
    expect(EDITOR).toContain('404');
  });
});
