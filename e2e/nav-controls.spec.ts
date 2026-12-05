import { test, expect } from '@playwright/test';

import { seedConsentCookie } from './helpers';

/**
 * Owner feedback round (2026-12-05) — navigation, account and coupon controls.
 *
 * These are interaction gates, not snapshots: each one clicks (or presses) the
 * control a customer actually sees and then asserts the outcome the owner asked
 * for. They exist because the previous suite only proved the controls existed —
 * the drawer's coupon row rendered perfectly and landed on the 404 page.
 */

/**
 * Seed the consent cookie so the banner never covers a control under test.
 * Reuses the suite's own helper: it resolves the origin from the target the run
 * actually uses, so the gate works against 4200, 4300 or CI without edits.
 */
async function withConsent(page: import('@playwright/test').Page): Promise<void> {
  await seedConsentCookie(page);
}

test.describe('desktop overflow menu (replaces the left-hand drawer)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('opens an anchored dropdown with the secondary destinations only', async ({ page }) => {
    await withConsent(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: 'เมนูเพิ่มเติม' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.click();

    // The panel is a disclosure (a labelled list of links), not an ARIA menu —
    // see e2e/overflow-keyboard.spec.ts for the keyboard contract.
    const menu = page.locator('#nk-overflow-menu');
    await expect(menu).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // Every secondary destination the draft moved off the bar is reachable.
    const hrefs = await menu.locator('a').evaluateAll((els) =>
      els.map((e) => e.getAttribute('href') ?? ''),
    );
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/recommended',
        '/account/wishlist',
        '/account/orders',
        '/orders/lookup',
        '/account/codes',
        '/account/support',
      ]),
    );

    // …and the five main destinations are not duplicated inside it.
    const labels = (await menu.locator('a').allInnerTexts()).map((t) => t.trim());
    for (const main of ['หน้าหลัก', 'สินค้าทั้งหมด', 'วิธีการสั่งซื้อ', 'คำถามที่พบบ่อย', 'ติดต่อเรา']) {
      expect(labels).not.toContain(main);
    }

    // Anchored to its trigger on the right-hand side of the bar, and fully
    // inside the viewport (the old panel slid in from x=0).
    const triggerBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.x).toBeGreaterThan(triggerBox!.x - 240);
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(1441);

    // Escape closes it and hands focus back to the trigger.
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);

    // It never opens the phone drawer.
    await expect(page.getByRole('dialog', { name: 'เมนูนำทาง' })).toHaveCount(0);
  });

  test('closes on an outside click', async ({ page }) => {
    await withConsent(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const trigger = page.getByRole('button', { name: 'เมนูเพิ่มเติม' });
    await trigger.click();
    await expect(page.locator('#nk-overflow-menu')).toBeVisible();
    await page.mouse.click(120, 500);
    await expect(page.locator('#nk-overflow-menu')).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('phone drawer', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('enters from the same edge as the hamburger, Escape closes and restores focus', async ({
    page,
  }) => {
    await withConsent(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const trigger = page.getByRole('button', { name: 'เปิดเมนู' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.click();

    const drawer = page.getByRole('dialog', { name: 'เมนูนำทาง' });
    await expect(drawer).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // The panel slides in over 550 ms, so the measurement has to wait for the
    // entrance to settle — reading the box mid-animation reported the panel
    // 23 px past the right edge when it was simply still off-screen.
    await expect
      .poll(
        async () => {
          const b = await drawer.boundingBox();
          return b ? Math.round(b.x + b.width) : -1;
        },
        { timeout: 5_000 },
      )
      .toBe(390);

    const box = await drawer.boundingBox();
    expect(box).not.toBeNull();
    // Right edge flush with the viewport, left edge nowhere near 0.
    expect(box!.x).toBeGreaterThan(0);

    // Scroll lock while it is open.
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');

    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(true);
    await expect
      .poll(async () => page.evaluate(() => getComputedStyle(document.body).overflow))
      .not.toBe('hidden');
  });

  test('the codes row lands on a real route instead of the 404 page', async ({ page }) => {
    await withConsent(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'เปิดเมนู' }).click();

    // The row used to read โค้ดส่วนลด… and link /account/coupons (a 404). No
    // customer-facing coupon page exists, so the row now names the page it
    // opens; coupon codes surface in the notification bell and at checkout.
    const row = page.getByRole('link', { name: 'โค้ดที่ซื้อ' });
    await expect(row).toHaveAttribute('href', '/account/codes');

    await row.click();
    // Guests are sent through authentication with a return destination — the
    // page exists and is guarded, which is the opposite of a 404.
    await expect.poll(() => page.url()).toContain('/account/login');
    expect(page.url()).toContain('next=');
    await expect(page.locator('h1')).toBeVisible();
  });
});

test.describe('visible controls always have an action or a destination', () => {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ] as const) {
    test(`${label}: no dead control in the storefront chrome`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await withConsent(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const dead = await page.evaluate(() => {
        const problems: string[] = [];
        const chrome = [
          ...document.querySelectorAll('nav a, nav button, footer a, [data-mobile-taskbar] a'),
        ];
        for (const el of chrome) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
          if (!name) problems.push(`unnamed ${el.tagName.toLowerCase()}`);
          if (el.tagName === 'A') {
            const href = el.getAttribute('href');
            if (!href || href === '#' || href === 'javascript:void(0)') {
              problems.push(`dead link: ${name} (${href})`);
            }
          }
        }
        return problems;
      });
      expect(dead, dead.join('\n')).toEqual([]);
    });
  }
});

test.describe('guest account entry points', () => {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ] as const) {
    test(`${label}: account control reaches the sign-in page`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await withConsent(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const account =
        viewport.width < 768
          ? page.locator('[data-mobile-taskbar]').getByRole('link', { name: 'บัญชี' })
          : page.getByRole('link', { name: 'เข้าสู่ระบบ' }).first();

      await expect(account).toBeVisible();
      await account.click();
      await expect.poll(() => page.url()).toContain('/account/login');
      await expect(page.locator('h1')).toBeVisible();
      // The approved pairing must be in force on the account surface too.
      const family = await page
        .locator('h1')
        .evaluate((el) => getComputedStyle(el).fontFamily);
      expect(family).toContain('NK Anuphan');
    });
  }
});
