import { test, expect } from '@playwright/test';

import { seedConsentCookie } from './helpers';

/**
 * Build 732 acceptance finding (2026-12-05) — desktop dropdown keyboard access.
 *
 * The panel claimed `role="menu"` / `role="menuitem"` / `aria-haspopup` but only
 * implemented half the pattern, so at 732 ArrowDown opened it without moving
 * focus, Tab walked past the open panel into the hero, and tabbing away left the
 * overlay open over the page. The corrected build implements a disclosure
 * (expanded state + focus management) and drops the menu semantics.
 *
 * Every gate below is keyboard-only: no pointer is used to reach a destination
 * or to dismiss the panel.
 */

const TRIGGER = 'เมนูเพิ่มเติม';
const PANEL = '#nk-overflow-menu';

/** The secondary destinations, in the order the disclosure renders them. */
const DESTINATIONS = [
  '/recommended',
  '/account/wishlist',
  '/account/orders',
  '/orders/lookup',
  '/account/codes',
  '/account/support',
] as const;

test.describe('desktop overflow disclosure — keyboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('ArrowDown opens it and focus moves onto the first destination', async ({ page }) => {
    await seedConsentCookie(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: TRIGGER });
    await trigger.focus();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('ArrowDown');

    await expect(page.locator(PANEL)).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger).toHaveAttribute('aria-controls', 'nk-overflow-menu');

    // Focus is IN the disclosure, not parked on the trigger — the 732 defect.
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('href') ?? null))
      .toBe(DESTINATIONS[0]);
  });

  test('Tab reaches every secondary destination, then leaves a closed panel', async ({ page }) => {
    await seedConsentCookie(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: TRIGGER });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(PANEL)).toBeVisible();

    const reached: string[] = [];
    for (let i = 0; i < DESTINATIONS.length; i += 1) {
      reached.push(
        (await page.evaluate(() => document.activeElement?.getAttribute('href') ?? '')) ?? '',
      );
      if (i < DESTINATIONS.length - 1) await page.keyboard.press('Tab');
    }
    expect(reached).toEqual([...DESTINATIONS]);

    // One step past the last destination: the panel closes and focus lands on
    // the next real control after the trigger instead of dead-ending on <body>.
    // That next control is the hero CTA — legitimate here, because the panel was
    // walked first. At 732 it was reached *instead of* the panel, which is the
    // assertion the loop above now guards.
    await page.keyboard.press('Tab');
    await expect(page.locator(PANEL)).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    const after = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return {
        isBody: el === document.body || el === null,
        tag: el?.tagName ?? null,
        inPanel: !!document.querySelector('#nk-overflow-menu')?.contains(el ?? null),
      };
    });
    expect(after.isBody, 'focus fell to the document instead of the next control').toBe(false);
    expect(['A', 'BUTTON']).toContain(after.tag);
    expect(after.inPanel, 'focus is still on a destination after the panel closed').toBe(false);
  });

  test('Arrow keys and Home/End walk the destinations', async ({ page }) => {
    await seedConsentCookie(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: TRIGGER });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('href') ?? '')).toBe(DESTINATIONS[0]);

    await page.keyboard.press('ArrowDown');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('href') ?? '')).toBe(DESTINATIONS[1]);

    await page.keyboard.press('End');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('href') ?? '')).toBe(DESTINATIONS[5]);

    await page.keyboard.press('Home');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('href') ?? '')).toBe(DESTINATIONS[0]);

    // Wraps rather than sticking at the first item.
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('href') ?? '')).toBe(DESTINATIONS[5]);
  });

  test('Escape closes it and restores focus to the trigger', async ({ page }) => {
    await seedConsentCookie(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: TRIGGER });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(PANEL)).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(page.locator(PANEL)).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.activeElement?.getAttribute('aria-label') === 'เมนูเพิ่มเติม',
        ),
      )
      .toBe(true);
  });

  test('focus moving outside closes the panel instead of leaving it open', async ({ page }) => {
    await seedConsentCookie(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: TRIGGER });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(PANEL)).toBeVisible();

    // Focus the hero CTA the way a keyboard user would reach it from the page.
    await page.getByRole('link', { name: /ช้อปเลย/ }).first().focus();

    await expect(page.locator(PANEL)).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.classList.contains('nk-hero-cta')))
      .toBe(true);
  });

  test('the panel is a disclosure, not a half-implemented ARIA menu', async ({ page }) => {
    await seedConsentCookie(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: TRIGGER });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    // No menu semantics: the trigger does not promise a menu and the panel is a
    // labelled list of links.
    expect(await trigger.getAttribute('aria-haspopup')).toBeNull();

    await trigger.click();
    await expect(page.locator(PANEL)).toBeVisible();
    expect(await page.getByRole('menu').count()).toBe(0);
    expect(await page.getByRole('menuitem').count()).toBe(0);
    await expect(page.getByRole('list', { name: TRIGGER })).toBeVisible();
  });
});

test.describe('no navigation link points at the deferred coupon page', () => {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ] as const) {
    test(`${label}: /account/coupons is not linked from visible navigation`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await seedConsentCookie(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const chrome = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            'header a[href], nav a[href], footer a[href], [data-mobile-taskbar] a[href]',
          ),
        ].map((a) => a.getAttribute('href') ?? ''),
      );
      expect(chrome.filter((href) => href.includes('/account/coupons'))).toEqual([]);

      // …including inside the opened panels, where the stale row lived.
      if (viewport.width < 768) {
        await page.getByRole('button', { name: 'เปิดเมนู' }).click();
      } else {
        await page.getByRole('button', { name: TRIGGER }).click();
      }
      const panelLinks = await page.evaluate(() =>
        [...document.querySelectorAll('.drawer-panel-right a[href], #nk-overflow-menu a[href]')].map(
          (a) => a.getAttribute('href') ?? '',
        ),
      );
      expect(panelLinks.length).toBeGreaterThan(0);
      expect(panelLinks.filter((href) => href.includes('/account/coupons'))).toEqual([]);
    });
  }
});
