// @vitest-environment jsdom
/**
 * MascotArt must degrade, not break.
 *
 * Raster illustrations are decoration next to a heading, so a missing or
 * corrupt derivative may cost the picture and nothing else: the component
 * swaps to the functional SVG that used to render there, inside the same
 * box. The admin's uploaded mascot still wins over both.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const override = vi.hoisted(() => ({ url: null as string | null }));
vi.mock('@/providers/MascotProvider', () => ({ useMascotUrl: () => override.url }));

import { MascotArt } from '@/components/brand/MascotArt';

describe('MascotArt', () => {
  it('renders AVIF and WebP sources plus a sized, decoded image', () => {
    override.url = null;
    const { container } = render(
      <MascotArt asset="hero" sizes="96px" priority className="h-24 w-24" />,
    );
    const sources = container.querySelectorAll('picture > source');
    expect([...sources].map((s) => s.getAttribute('type'))).toEqual(['image/avif', 'image/webp']);
    expect(sources[0]?.getAttribute('srcset')).toMatch(/\/brand\/hero-\d+\.[0-9a-f]{12}\.avif \d+w/);

    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(img.getAttribute('alt')).toBe('');
    // Intrinsic size is declared, so the browser reserves the box before decode.
    expect(Number(img.getAttribute('width'))).toBeGreaterThan(0);
    expect(Number(img.getAttribute('height'))).toBeGreaterThan(0);
  });

  it('falls back to the SVG when the raster fails to load', () => {
    override.url = null;
    const { container } = render(<MascotArt asset="shopping" sizes="56px" />);
    const img = container.querySelector('img') as HTMLImageElement;
    fireEvent.error(img);
    expect(container.querySelector('picture')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('lets the admin-uploaded mascot win over the raster and over the fallback', () => {
    override.url = '/api/v1/images/custom-mascot';
    const { container } = render(<MascotArt asset="hero" sizes="96px" fallbackSize={40} />);
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/v1/images/custom-mascot');
    expect(container.querySelector('picture')).toBeNull();
  });

  it('is decorative: no accessible name and hidden from assistive tech', () => {
    override.url = null;
    render(<MascotArt asset="celebrate" sizes="56px" />);
    const img = screen.getByRole('presentation', { hidden: true });
    expect(img.getAttribute('aria-hidden')).toBe('true');
  });
});
