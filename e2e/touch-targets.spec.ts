import { test, expect } from '@playwright/test';

import { seedConsentCookie, setTheme } from './helpers';

/**
 * 44px minimum touch targets (WCAG 2.5.8 AAA / Apple HIG, audit #6).
 * Runs at 390×844 (iPhone 14-ish) where the fixed taskbar, header cart and
 * consent actions are the primary tap surfaces.
 *
 * Buttons rendered smaller than 44px are still compliant when their
 * effective hit area reaches 44px (padding expands the target); we measure
 * the ELEMENT box here and require ≥40px, while dedicated controls that
 * were explicitly sized in the audit remediation (taskbar, cart, password
 * toggle, consent actions) must be ≥44px.
 */
// Separate top-level describe (uses default viewport) — audit #12: the
// homepage stats band must never contradict the visible catalogue. If the
// app-tile grid shows products, the "สินค้า" stat must be non-zero; if the
// stats band shows a value it must not be a frozen count-up zero.
test.describe('homepage stats consistency', () => {
  test('stats do not show fabricated zeros while the catalogue has products', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Does the storefront render any product/app tiles?
    const tileCount = await page.locator('a[href^="/product/"], a[href^="/category/"]').count();
    const statLabels = page.locator('section', { hasText: 'สต๊อก' }).locator('p.text-xs');

    if (tileCount > 0) {
      // Read the rendered numbers next to the สินค้า/สต๊อก labels.
      const productStat = await page
        .locator('div', { hasText: /^\s*สินค้า\s*$/ })
        .locator('p.text-2xl')
        .first()
        .textContent()
        .catch(() => null);
      if (productStat !== null) {
        expect(
          parseInt(productStat.replace(/[^0-9]/g, ''), 10),
          'catalogue has products — the stats band must not claim 0 สินค้า',
        ).toBeGreaterThan(0);
      }
    }
    void statLabels;
  });
});

test.describe('touch targets (390×844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /**
   * Close the banner from the SERVER's point of view so the taskbar is shown.
   *
   * The banner is server-rendered from the consent cookie (`layout.tsx`), so a
   * localStorage-only seed left `data-consent-open="1"` on <html> and the
   * taskbar hidden — the safe-area test then measured a transition to a box
   * that had no height. The cookie makes the initial state deterministic.
   */
  async function withConsent(page: import('@playwright/test').Page): Promise<void> {
    await seedConsentCookie(page);
  }

  test('mobile taskbar items are ≥44px tall', async ({ page }) => {
    // Audit round 2 #5: while consent is open the taskbar steps aside —
    // grant consent up front so the persistent taskbar is under test.
    await withConsent(page);
    await page.goto('/');
    const taskbar = page.locator('nav.fixed.bottom-0');
    await expect(taskbar).toBeVisible();
    const items = taskbar.locator('a, button');
    const count = await items.count();
    expect(count).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < count; i++) {
      const box = await items.nth(i).boundingBox();
      expect(box, `taskbar item ${i} missing`).not.toBeNull();
      expect(
        box!.height,
        `taskbar item ${i} ("${await items.nth(i).textContent()}") is ${box!.height}px`,
      ).toBeGreaterThanOrEqual(44);
    }
  });

  test('header cart button is ≥44px on mobile', async ({ page }) => {
    await page.goto('/');
    // Cart trigger in the top navbar (CartIcon renders a <button> with an
    // aria-label like "ตะกร้าสินค้า (N รายการ)").
    const cart = page.getByRole('button', { name: /ตะกร้าสินค้า/ }).first();
    await expect(cart).toBeVisible();
    const box = await cart.boundingBox();
    expect(box, 'header cart button missing').not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test('login password toggle is ≥44px with accessible name', async ({ page }) => {
    await page.goto('/account/login');
    const toggle = page.getByRole('button', { name: /แสดงรหัสผ่าน|ซ่อนรหัสผ่าน/ });
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAttribute('aria-pressed', /^(true|false)$/);
    const box = await toggle.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  });

  test('login inputs have associated labels', async ({ page }) => {
    await page.goto('/account/login');
    for (const id of ['login-email', 'login-password']) {
      const input = page.locator(`#${id}`);
      await expect(input).toHaveCount(1);
      // htmlFor association (audit #2).
      const labelled = await page.locator(`label[for="${id}"]`).count();
      expect(labelled, `#${id} has no <label for="${id}">`).toBe(1);
    }
  });

  test('announcement close + mobile menu button are ≥44px (audit round 4 #8)', async ({ page }) => {
    await withConsent(page);
    await page.goto('/');

    // Announcement bar close control — previously p-2.5 on a 16px icon (36px).
    const close = page.getByRole('button', { name: 'ปิดประกาศ' });
    if (await close.isVisible().catch(() => false)) {
      const box = await close.boundingBox();
      expect(box, 'announcement close must exist').not.toBeNull();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    }

    // Mobile hamburger — the audit's 38px offender.
    const menu = page.getByRole('button', { name: 'เปิดเมนู' });
    const menuBox = await menu.boundingBox();
    expect(menuBox, 'mobile menu button must exist').not.toBeNull();
    expect(Math.min(menuBox!.width, menuBox!.height)).toBeGreaterThanOrEqual(44);
  });

  test('cookie consent actions are ≥44px when visible (mobile)', async ({ page }) => {
    await page.goto('/');
    // Fresh consent state so the banner renders.
    await page.evaluate(() => localStorage.removeItem('nk_cookie_consent'));
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    // The banner is IN FLOW on phones and only `md:fixed` on desktop (it used to
    // float over the buy box at 390 px). Locating `div.fixed` therefore missed
    // it on every phone project and the skip below silently swallowed this
    // assertion — it never ran on mobile. Anchor on the consent buttons instead,
    // which exist in both layouts.
    const banner = page
      .locator('div')
      .filter({ has: page.getByRole('button', { name: 'ยอมรับ', exact: true }) })
      .last();
    // The banner appears in an effect AFTER hydration, so an immediate
    // `isVisible()` was a race: it saw nothing, the skip fired, and the 44 px
    // assertion never ran. Give the banner a bounded moment, then only skip if
    // it genuinely never renders (consent already stored, or the feature off).
    const visible = await banner
      .waitFor({ state: 'visible', timeout: 8_000 })
      .then(() => true)
      .catch(() => false);
    test.skip(!visible, 'consent banner not rendered (already accepted or feature off)');

    const buttons = banner.locator('button');
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box, `consent button ${i} missing`).not.toBeNull();
      expect(
        box!.height,
        `consent button ${i} ("${(await buttons.nth(i).textContent())?.trim()}") is ${box!.height}px`,
      ).toBeGreaterThanOrEqual(44);
    }

    // Audit round 2 #5: banner and taskbar are mutually exclusive on mobile —
    // together they covered ~18% of the first viewport. Taskbar must yield.
    const taskbar = page.locator('nav.fixed.bottom-0');
    await expect(taskbar).toBeHidden();
  });

  test('audit round 5: breadcrumb, chips, availability filter and auth links are ≥44px', async ({
    page,
  }) => {
    await withConsent(page);

    // Search: breadcrumb home link (was 32px), category chips (35px) and the
    // "เฉพาะที่มีของ" filter (40px).
    await page.goto('/search?q=netflix');
    const crumb = page.locator('nav[aria-label="Schema.org breadcrumb"] a').first();
    await expect(crumb).toBeVisible();
    expect((await crumb.boundingBox())!.height, 'breadcrumb link').toBeGreaterThanOrEqual(44);

    const available = page.getByRole('link', { name: 'เฉพาะที่มีของ' }).first();
    await expect(available).toBeVisible();
    expect((await available.boundingBox())!.height, 'availability filter').toBeGreaterThanOrEqual(
      44,
    );

    const chip = page.getByRole('link', { name: 'ทั้งหมด', exact: true }).first();
    if (await chip.isVisible().catch(() => false)) {
      expect((await chip.boundingBox())!.height, 'category chip').toBeGreaterThanOrEqual(44);
    }

    // Login: back button (36px), signup link (23px) and the magic-link button.
    await page.goto('/account/login');
    const back = page.getByRole('button', { name: 'กลับ', exact: true });
    await expect(back).toBeVisible();
    expect((await back.boundingBox())!.height, 'login back').toBeGreaterThanOrEqual(44);

    const signup = page
      .locator('p', { hasText: 'ยังไม่มีบัญชี?' })
      .getByRole('link', { name: 'สมัครสมาชิก' });
    await expect(signup).toBeVisible();
    expect((await signup.boundingBox())!.height, 'signup link').toBeGreaterThanOrEqual(44);

    const magic = page.getByRole('link', { name: /ลิงก์อีเมล/ });
    await expect(magic).toBeVisible();
    expect((await magic.boundingBox())!.height, 'magic-link button').toBeGreaterThanOrEqual(44);
  });

  test('safe-area plumbing pads fixed chrome on notched phones', async ({ page }) => {
    await withConsent(page);
    await page.goto('/');

    // viewport-fit=cover is what makes iOS report non-zero env(safe-area-inset-*)
    // and lets the taskbar paint under the home indicator instead of on a strip.
    // `/theme-init.js` adds the Chromium-only `interactive-widget` hint and
    // removes the tag React inserts during hydration in a load-time task, so a
    // read taken the instant `goto` resolves can catch both tags. Assert the
    // settled invariant instead — exactly one viewport tag, carrying cover.
    const meta = page.locator('meta[name="viewport"]');
    await expect(meta, 'the duplicate viewport tag must be removed').toHaveCount(1);
    expect(await meta.getAttribute('content')).toContain('viewport-fit=cover');

    const nav = page.locator('nav.fixed.bottom-0');
    const navBefore = (await nav.boundingBox())!.height;
    /**
     * The space reserved under the last content for the fixed taskbar.
     *
     * On the standard layout it is `main#main-content`'s own padding; the
     * homepage renders the `stage` surface, where main carries no padding and
     * the footer carries `calc(4rem + var(--nk-safe-bottom))` instead (measured
     * 64px → 98px). Both are the same reservation, so the gate sums them; a
     * homepage that reserved nothing at all still fails.
     */
    const reserved = () =>
      page.evaluate(() => {
        const pad = (sel: string) => {
          const el = document.querySelector(sel);
          return el ? parseFloat(getComputedStyle(el).paddingBottom) : 0;
        };
        return pad('main#main-content') + pad('footer');
      });
    const reservedBefore = await reserved();

    // Chromium has no notch, so the inset is 0 here. Drive the same custom
    // property a notched browser would and assert every consumer follows it —
    // this is the plumbing, not the physical inset itself.
    await page.evaluate(() =>
      document.documentElement.style.setProperty('--nk-safe-bottom', '34px'),
    );
    const navAfter = (await nav.boundingBox())!.height;
    const reservedAfter = await reserved();
    expect(navAfter - navBefore, 'taskbar absorbs the home-indicator inset').toBeCloseTo(34, 0);
    expect(
      reservedAfter - reservedBefore,
      'content spacer clears the grown taskbar',
    ).toBeCloseTo(34, 0);
    expect(await nav.evaluate((el) => getComputedStyle(el).paddingBottom)).toBe('34px');

    await page.evaluate(() => document.documentElement.style.removeProperty('--nk-safe-bottom'));
    expect((await nav.boundingBox())!.height).toBeCloseTo(navBefore, 0);
  });

  test('touch targets hold in both themes', async ({ page }) => {
    await withConsent(page);
    await page.goto('/');
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      const taskbar = page.locator('nav.fixed.bottom-0');
      const first = taskbar.locator('a, button').first();
      const box = await first.boundingBox();
      expect(box, `${theme}: taskbar first item missing`).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
