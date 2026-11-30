// @vitest-environment jsdom
/**
 * NavBrandMark is the ONE mark the header and the footer render, so the two
 * behaviours that must survive any future edit are pinned here:
 *
 * 1. **The shop owner's upload wins.** An `appearance.mascotUrl` replaces the
 *    approved illustration at the same box, in both surfaces — the footer used
 *    to resolve this through `SiteMascot`, and moving it into the shared
 *    component must not drop it.
 * 2. **A failed decode degrades, never blanks.** The lockup can lose the
 *    raster; it must still show the clay face.
 *
 * The footer's pinned box is asserted too: `size={38}` exists to keep PA-R03's
 * measured signature while the header keeps its 38/31px responsive CSS.
 */
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NavBrandMark } from '@/components/brand/NavBrandMark';
import { brandFallback } from '@/lib/brandAssets';
import { BRAND_ILLUSTRATIONS } from '@/lib/brandIllustrations';
import { MascotProvider } from '@/providers/MascotProvider';

const base = () => brandFallback(BRAND_ILLUSTRATIONS['mascot-base']);

function renderMark(mascotUrl: string | null, size?: number) {
  return render(
    <MascotProvider mascotUrl={mascotUrl}>
      <NavBrandMark size={size} />
    </MascotProvider>,
  );
}

describe('NavBrandMark (header and footer brand mark)', () => {
  it('draws the approved mascot-base derivative when nothing is uploaded', () => {
    const { container } = renderMark(null);
    const mark = container.querySelector('.nav-brand-mark');
    expect(mark?.tagName).toBe('PICTURE');
    expect(mark?.getAttribute('class')).toContain('nav-brand-optical');
    expect(container.querySelector('img')?.getAttribute('src')).toBe(base().path);
    // Camera-ready AVIF/WebP pair, decorative alt.
    expect(container.querySelectorAll('source').length).toBe(2);
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
  });

  it('lets the admin upload win, at the same box and its own orientation', () => {
    const url = '/api/v1/images/owner-mascot.png';
    const { container } = renderMark(url);
    const mark = container.querySelector('.nav-brand-mark') as HTMLImageElement;
    expect(mark.tagName).toBe('IMG');
    expect(mark.getAttribute('src')).toBe(url);
    // No presentational flip: an uploaded mark keeps the orientation the owner
    // drew, exactly like MascotArt's override branch.
    expect(mark.getAttribute('class')).not.toContain('scale-x');
  });

  it('pins the footer signature at 38px while the header keeps the CSS box', () => {
    const pinned = renderMark(null, 38).container.querySelector('.nav-brand-mark');
    expect((pinned as HTMLElement).style.width).toBe('38px');
    expect((pinned as HTMLElement).style.height).toBe('38px');

    const responsive = renderMark(null).container.querySelector('.nav-brand-mark');
    expect((responsive as HTMLElement).style.width).toBe('');
  });

  it('degrades to the clay face if the illustration cannot decode', () => {
    const { container } = renderMark(null);
    fireEvent.error(container.querySelector('img')!);
    const mark = container.querySelector('.nav-brand-mark');
    expect(mark?.tagName).toBe('svg');
    expect(mark?.getAttribute('class')).toContain('nav-brand-mark');
  });
});
