import { test, expect, type Page } from '@playwright/test';

import { seedConsentCookie, setTheme } from './helpers';

/**
 * Build 732 acceptance finding (2026-12-05) — Movie Night mobile hero.
 *
 * At 390 and 430 px the trust strip painted over the bottom 11 px of the YouTube
 * tile. The composition layer is absolute, so it contributes no height to the
 * section: the strip was laid out directly under the copy column and therefore
 * began part-way up the painting whenever the painting was taller than the copy
 * (every phone width). The strip owns `z-index: 20` and the tiles `z-index: 7`,
 * so the strip simply covered them.
 *
 * The strip overlapping the painting's own foreground band is the approved look
 * (desktop does it with a negative margin); covering an app tile is not. These
 * gates assert the outcome the owner asked for, not the mechanism: every
 * approved app tile is fully painted inside the artwork, and no tile intersects
 * the trust strip at any supported width in either theme — `build 732` fails
 * both loops, the corrected build passes.
 */

const TILES = ['netflix', 'spotify', 'disney', 'youtube'] as const;

/** The nine widths the responsive sweep covers (e2e/responsive-a11y). */
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920] as const;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface HeroGeometry {
  art: Box | null;
  trust: Box | null;
  tiles: Partial<Record<(typeof TILES)[number], Box | null>>;
}

/** Intersection area of two boxes, in px² (0 when they are disjoint). */
function intersectionArea(a: Box, b: Box): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? Math.round(w * h) : 0;
}

async function heroGeometry(page: Page): Promise<HeroGeometry> {
  return page.evaluate<HeroGeometry>(() => {
    const box = (el: Element | null): Box | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    };
    // The four approved marks. Listed here because `page.evaluate` runs in the
    // browser and cannot see this file's constants.
    const wanted = ['netflix', 'spotify', 'disney', 'youtube'];
    const tiles: Record<string, Box | null> = {};
    for (const el of document.querySelectorAll('.nk-hero-tile')) {
      const key = [...el.classList]
        .find((c) => c.startsWith('nk-hero-tile-'))
        ?.replace('nk-hero-tile-', '');
      if (key && wanted.includes(key)) tiles[key] = box(el);
    }
    return {
      art: box(document.querySelector('.nk-hero-art')),
      trust: box(document.querySelector('.nk-hero-trust')),
      tiles,
    };
  });
}

async function expectTilesClear(page: Page, where: string): Promise<void> {
  const geo = await heroGeometry(page);

  expect(geo.art, `${where}: the hero composition layer is missing`).not.toBeNull();
  expect(
    geo.trust,
    `${where}: the hero trust strip must be rendered for this gate`,
  ).not.toBeNull();

  expect(Object.keys(geo.tiles).sort(), `${where}: all four app tiles render`).toEqual([
    ...TILES,
  ].sort());

  for (const name of TILES) {
    const tile = geo.tiles[name];
    expect(tile, `${where}: ${name} tile missing`).toBeTruthy();
    if (!tile || !geo.art || !geo.trust) continue;

    // Complete visibility: a real box, painted inside the approved artwork it
    // was placed on (nothing clipped by the composition layer or the section).
    expect(tile.width, `${where}: ${name} has no width`).toBeGreaterThan(12);
    expect(tile.height, `${where}: ${name} has no height`).toBeGreaterThan(12);
    expect(tile.left, `${where}: ${name} is clipped at the art's left edge`).toBeGreaterThanOrEqual(
      geo.art.left - 1,
    );
    expect(tile.right, `${where}: ${name} is clipped at the art's right edge`).toBeLessThanOrEqual(
      geo.art.right + 1,
    );
    expect(tile.top, `${where}: ${name} is clipped at the art's top edge`).toBeGreaterThanOrEqual(
      geo.art.top - 1,
    );
    expect(tile.bottom, `${where}: ${name} is clipped at the art's bottom edge`).toBeLessThanOrEqual(
      geo.art.bottom + 1,
    );

    // The trust strip must never cover a tile — no raising of z-index, no clip.
    expect(
      intersectionArea(tile, geo.trust),
      `${where}: ${name} intersects the trust strip`,
    ).toBe(0);
  }
}

async function openHero(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await seedConsentCookie(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await setTheme(page, theme);
  await page.locator('.nk-hero-tile-youtube').first().waitFor({ state: 'visible' });
  // Tiles hold `opacity: 0` until `data-theme` exists; setTheme already waited
  // for the attribute, so the artwork is settled here.
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const tile = document.querySelector('.nk-hero-tile-youtube');
        return tile ? getComputedStyle(tile).opacity : '0';
      }),
    )
    .toBe('1');
}

for (const theme of ['light', 'dark'] as const) {
  // Movie Night specifically: 750/780 is the taller phone painting, so the
  // strip had the least room and covered the YouTube tile at both widths.
  for (const width of [390, 430] as const) {
    test(`${theme} ${width}px: all four app tiles are clear of the trust strip`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await openHero(page, theme);
      await expectTilesClear(page, `${theme} ${width}px`);
    });
  }

  test(`${theme}: every supported width keeps the tiles clear of the trust strip`, async ({
    page,
  }) => {
    await openHero(page, theme);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.waitForTimeout(150);
      await expectTilesClear(page, `${theme} ${width}px`);
    }
  });
}
