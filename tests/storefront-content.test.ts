import { describe, expect, it } from 'vitest';

import {
  EMPTY_STOREFRONT_CONTENT, normalizeStorefrontContent, parseStorefrontContent, popupReady,
} from '@/lib/storefrontContent';

const media = '/api/v1/images/storefront-0123456789abcdef0123456789abcdef-webp';

describe('storefront artwork and announcement data', () => {
  it('defaults to approved artwork and a disabled popup', () => {
    expect(parseStorefrontContent(undefined)).toEqual(EMPTY_STOREFRONT_CONTENT);
    expect(parseStorefrontContent('{')).toEqual(EMPTY_STOREFRONT_CONTENT);
    expect(popupReady(EMPTY_STOREFRONT_CONTENT.popup)).toBe(false);
  });

  it('takes only media paths from the storefront upload namespace', () => {
    const actual = normalizeStorefrontContent({
      categoryImages: { valid: media, arbitrary: '/api/v1/images/not-a-storefront-image-png' },
      heroImage: 'https://example.test/mascot.png',
      promoImage: 'data:image/svg+xml,<svg/>',
    });
    expect(actual.categoryImages).toEqual({ valid: media });
    expect(actual.heroImage).toBeNull();
    expect(actual.promoImage).toBeNull();
  });

  it.each(['javascript:alert(1)', '//example.test/shop', '/\\example.test/shop', 'https://user@example.test/shop'])('discards unsafe action destinations %s', (actionHref) => {
    expect(normalizeStorefrontContent({ popup: { actionHref } }).popup.actionHref).toBe('');
  });

  it.each(['/search?q=movie', 'https://example.test/promo'])('keeps safe action destinations %s', (actionHref) => {
    expect(normalizeStorefrontContent({ popup: { actionHref } }).popup.actionHref).toBe(actionHref);
  });

  it('supports text-only, image-only with a description, and combined content', () => {
    for (const popup of [
      { text: 'ประกาศ' },
      { image: media, imageAlt: 'รายละเอียดในรูป' },
      { title: 'โปรโมชั่น', text: 'พบกันวันศุกร์', image: media },
    ]) {
      expect(popupReady(normalizeStorefrontContent({ popup }).popup)).toBe(true);
    }
    expect(popupReady(normalizeStorefrontContent({ popup: { image: media } }).popup)).toBe(false);
  });
});
