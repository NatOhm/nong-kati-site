// @vitest-environment jsdom
/**
 * PF-R05 — the Product Frame preview must follow the theme it says it shows.
 *
 * The admin Product Frame Manager renders both approved frames side by side at
 * all times. The overlay already took a `themeOverride`, but the backing plate
 * and the logo plate were plain `dark:` utilities, which follow the ADMIN
 * page's theme: in a light admin the "โหมดมืด" preview showed a dark overlay
 * over a pale peach plate, so the approved dark composition was never actually
 * previewed. The storefront path (no override) must keep the CSS pair — that is
 * what prevents a wrong-colour flash before hydration — so both branches are
 * pinned here.
 */
import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const themeState = vi.hoisted(() => ({ current: 'light' as 'light' | 'dark' }));

vi.mock('@/providers/ThemeProvider', () => ({
  useTheme: () => ({ theme: themeState.current, setTheme: vi.fn() }),
}));

import { ProductFrame } from '@/components/product/ProductFrame';

function renderFrame(themeOverride?: 'light' | 'dark') {
  return render(
    <ProductFrame
      presetId="product-frame-pf-01"
      imageUrl="/brand/test-logo.webp"
      alt="โลโก้ทดสอบ"
      sizes="200px"
      {...(themeOverride ? { themeOverride } : {})}
    />,
  );
}

describe('ProductFrame preview theme independence (PF-R05)', () => {
  it('paints the dark plate behind a dark preview inside a light admin', async () => {
    themeState.current = 'light';
    const { container } = renderFrame('dark');
    const frame = container.querySelector('[data-product-frame="product-frame-pf-01"]');

    expect(frame).not.toBeNull();
    expect(frame?.getAttribute('data-product-frame-theme')).toBe('dark');
    expect(frame?.className).toContain('bg-[#493326]');
    expect(frame?.className).not.toContain('bg-peach-50');

    // The overlay is the dark derivative, not the light one.
    await waitFor(() => {
      const overlay = frame?.querySelector('img[srcset]');
      expect(overlay?.getAttribute('srcset')).toContain('-dark-');
    });
  });

  it('paints the light plate behind a light preview inside a dark admin', () => {
    themeState.current = 'dark';
    const { container } = renderFrame('light');
    const frame = container.querySelector('[data-product-frame="product-frame-pf-01"]');

    expect(frame?.getAttribute('data-product-frame-theme')).toBe('light');
    expect(frame?.className).toContain('bg-peach-50');
    expect(frame?.className).not.toContain('bg-[#493326]');
  });

  it('keeps the CSS light/dark pair on the storefront path', () => {
    themeState.current = 'light';
    const { container } = renderFrame();
    const frame = container.querySelector('[data-product-frame="product-frame-pf-01"]');

    // No override: the plate is still resolved by CSS, so a storefront visit
    // cannot flash the wrong colour while the theme provider hydrates.
    expect(frame?.className).toContain('bg-peach-50');
    expect(frame?.className).toContain('dark:bg-[#493326]');
  });
});
