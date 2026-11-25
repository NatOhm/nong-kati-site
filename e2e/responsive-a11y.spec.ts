import { test, expect } from '@playwright/test';

/**
 * Responsive & keyboard-only audit gate (2026-09-28 audit round):
 *
 * 1. 200% zoom reflow — WCAG 1.4.10. A real 200% browser zoom on a 1280×720
 *    window presents exactly 640×360 CSS pixels (zoom scales the CSS px, so
 *    media queries re-evaluate — the desktop layout reflows into the narrow
 *    one). The gate therefore simulates zoom by halving the viewport and
 *    demands what the criterion demands: no HORIZONTAL scrollbar. Vertical
 *    scrolling is the allowed dimension.
 * 2. Landscape phones — 667×375 (iPhone-class rotated): no horizontal
 *    overflow; content below the fold is reachable by (allowed) vertical
 *    scrolling, so the h1 must merely render, not sit in the first viewport.
 * 3. Tablet / laptop — 768×1024, 1024×768, 1366×768: h1 renders, the header
 *    cart trigger exists at every breakpoint, no horizontal overflow. This
 *    range caught a real bug on 2026-09-28: the md navbar's theme/motion
 *    toggles overflowed 768–1023px and forced a sideways scroll.
 * 4. Keyboard traversal — fully operable without a mouse: skip link first +
 *    functional (focus lands on <main>), global :focus-visible ring on
 *    stops, add-to-cart through Enter, the cart drawer focus-trapped and
 *    Escape-closable with focus restored to its trigger, search submits on
 *    Enter.
 *
 * Runs against the production build (`next start`) like the other e2e gates.
 */

/** Horizontal document overflow = the 2-D scroll WCAG 1.4.10 forbids. */
async function assertNoHorizontalOverflow(page: import('@playwright/test').Page): Promise<void> {
  const s = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    s.scrollWidth,
    `document scrollWidth ${s.scrollWidth} > viewport ${s.innerWidth} — horizontal scroll required`,
  ).toBeLessThanOrEqual(s.innerWidth + 1);
}

/**
 * The page's h1 is actually laid out (nonzero box, not display:none).
 * Position below the fold is NOT a violation — vertical scroll is allowed —
 * so visibility-in-viewport is deliberately not asserted here.
 */
async function h1Rendered(page: import('@playwright/test').Page): Promise<boolean> {
  return page
    .locator('h1')
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    });
}

/* ─── 1. 200% zoom reflow (WCAG 1.4.10) ─────────────────────────────────── */

test.describe('200% zoom reflow', () => {
  // 1280×720 at 200% browser zoom = 640×360 CSS px — the exact presentation
  // a zoomed desktop user gets (media queries re-evaluate; the layout that
  // must hold is the narrow one, without horizontal scrolling).
  test.use({ viewport: { width: 640, height: 360 } });

  for (const path of [
    '/',
    '/search',
    '/product/hbo-max-7-4k-4',
    '/account/login',
    '/legal/privacy-policy',
  ] as const) {
    test(`${path}: reflows without horizontal scroll at 200% zoom`, async ({ page }) => {
      await page.goto(path);
      await page.waitForTimeout(500); // images/layout settle before measuring

      await assertNoHorizontalOverflow(page);
      expect(await h1Rendered(page), `${path}: h1 does not render at 200% zoom`).toBe(true);
    });
  }
});

/* ─── 2. Landscape phone (667×375) ──────────────────────────────────────── */

test.describe('landscape phone (667×375)', () => {
  test.use({ viewport: { width: 667, height: 375 } });

  for (const path of ['/', '/search', '/product/hbo-max-7-4k-4'] as const) {
    test(`${path}: renders + no horizontal overflow`, async ({ page }) => {
      await page.goto(path);
      await page.waitForTimeout(400);

      expect(await h1Rendered(page), `${path}: h1 does not render in landscape`).toBe(true);
      await assertNoHorizontalOverflow(page);
    });
  }
});

/* ─── 3. Tablet & laptop viewports ──────────────────────────────────────── */

for (const vp of [
  { name: 'tablet portrait (768×1024)', width: 768, height: 1024 },
  { name: 'tablet landscape (1024×768)', width: 1024, height: 768 },
  { name: 'laptop (1366×768)', width: 1366, height: 768 },
] as const) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const path of ['/', '/search', '/product/hbo-max-7-4k-4'] as const) {
      test(`${path}: renders with chrome, h1 and no overflow`, async ({ page }) => {
        await page.goto(path);
        await page.waitForTimeout(400);

        expect(await h1Rendered(page), `${path}: h1 not visible at ${vp.name}`).toBe(true);

        // Persistent chrome: the header cart trigger must exist at every
        // breakpoint (desktop navbar, hamburger menu, or taskbar variant).
        await expect(
          page.getByRole('button', { name: /ตะกร้าสินค้า/ }).first(),
          `${path}: header cart trigger missing at ${vp.name}`,
        ).toBeVisible();

        await assertNoHorizontalOverflow(page);
      });
    }
  });
}

/* ─── 4. Keyboard-only traversal ────────────────────────────────────────── */

test.describe('keyboard-only traversal', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  interface FocusInfo {
    tag: string;
    text: string;
    label: string;
    id: string;
  }

  async function activeFocus(page: import('@playwright/test').Page): Promise<FocusInfo> {
    return page.evaluate(() => {
      const el = document.activeElement;
      return {
        tag: el?.tagName ?? '',
        text: (el?.textContent ?? '').trim().slice(0, 40),
        label: el?.getAttribute('aria-label') ?? '',
        id: el?.id ?? '',
      };
    });
  }

  /**
   * Tab-walk until the predicate matches. Bounded: a runaway focus order
   * (focus escaping the page or cycling without reaching the target) fails
   * the gate instead of hanging it.
   */
  async function tabUntil(
    page: import('@playwright/test').Page,
    match: (f: FocusInfo) => boolean,
    what: string,
    maxStops = 150,
  ): Promise<FocusInfo> {
    for (let i = 0; i < maxStops; i++) {
      await page.keyboard.press('Tab');
      const f = await activeFocus(page);
      if (f.tag !== 'BODY' && match(f)) return f;
      if (f.tag === 'BODY' && i > 40) {
        // Focus left the document mid-walk — the order is broken.
        throw new Error(`focus escaped <body> after ${i} Tabs while looking for ${what}`);
      }
    }
    throw new Error(
      `${what} not reachable within ${maxStops} Tab stops — keyboard trap or missing`,
    );
  }

  test.beforeEach(() => {
    // Tab-key traversal is a desktop-browser path. iOS Safari and mobile
    // Chrome have no Tab order (no focusable chrome without Full Keyboard
    // Access), and WebKit's sequential navigation ignores off-screen skip
    // links — the desktop Chromium project runs these three tests.
    test.skip(
      test.info().project.use.isMobile === true,
      'no Tab-key navigation on mobile browsers',
    );
  });

  test('skip link is first, visible on focus, and jumps to <main>', async ({ page }) => {
    await page.goto('/');

    await page.keyboard.press('Tab');
    const first = await activeFocus(page);
    expect(first.tag, 'first Tab must land on the skip link').toBe('A');
    expect(first.text).toContain('ข้าม');

    // Visible when focused (WCAG 2.4.7): the sr-only link materializes.
    const skipRect = await page.locator('a[href="#main-content"]').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    expect(skipRect.w, 'skip link has no visible box on focus').toBeGreaterThan(0);
    expect(skipRect.h, 'skip link has no visible box on focus').toBeGreaterThan(0);

    await page.keyboard.press('Enter');
    // The skip target must actually receive focus — this is why <main> is
    // tabIndex={-1} (fragment navigation alone doesn't move focus in an SPA).
    await page.waitForTimeout(300);
    const after = await activeFocus(page);
    expect(
      after.id === 'main-content' || after.tag === 'MAIN',
      `Enter on skip link must move focus to <main id="main-content">, got <${after.tag} id="${after.id}">`,
    ).toBe(true);
  });

  test('focus ring is visible on keyboard stops', async ({ page }) => {
    await page.goto('/');
    await tabUntil(page, (f) => f.label.includes('ตะกร้าสินค้า'), 'header cart button');

    const ring = await page.evaluate(() => {
      const s = getComputedStyle(document.activeElement as Element);
      return { outline: s.outlineWidth, style: s.outlineStyle, shadow: s.boxShadow };
    });
    const visibleRing =
      (ring.style !== 'none' && parseFloat(ring.outline) > 0) || ring.shadow !== 'none';
    expect(visibleRing, 'keyboard focus has neither outline nor shadow ring').toBe(true);
  });

  test('add to cart via Enter, then cart drawer: focus-trapped, Escape closes, focus restored', async ({
    page,
  }) => {
    await page.goto('/product/hbo-max-7-4k-4');

    // 1. The primary buy action must be reachable and triggerable by keyboard.
    const add = await tabUntil(page, (f) => f.text === 'เพิ่มลงตะกร้า', 'add-to-cart button');
    expect(add.tag, 'add-to-cart must be a button').toBe('BUTTON');
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('button', { name: 'เพิ่มลงตะกร้าแล้ว!' }),
      'Enter on add-to-cart must add the item',
    ).toBeVisible();

    // 2. Open the cart drawer the way a keyboard user does: Tab to the header
    //    cart trigger and press Enter (the add action deliberately does not
    //    open the drawer — it shows inline confirmation instead).
    await tabUntil(page, (f) => f.label.includes('ตะกร้าสินค้า'), 'header cart trigger');
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog', { name: 'ตะกร้าสินค้า' });
    await expect(drawer).toBeVisible();

    // 3. Focus trap: 40 Tabs later the focus must still be inside the dialog.
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
    }
    const trapped = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
    expect(trapped, 'Tab walks out of the cart drawer — focus trap broken').toBe(true);

    // 4. Escape closes, and focus returns to the drawer's trigger.
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0); // Escape closes the drawer
    const restored = await activeFocus(page);
    expect(
      restored.label.includes('ตะกร้าสินค้า'),
      `focus must return to the cart trigger after Escape, got <${restored.tag}> "${restored.label}"`,
    ).toBe(true);
  });

  test('search submits on Enter', async ({ page }) => {
    await page.goto('/search');
    await tabUntil(page, (f) => f.label === 'ค้นหาสินค้า', 'catalog search input');

    await page.keyboard.type('netflix');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/search\?q=netflix/, { timeout: 15_000 });
    expect(page.url()).toContain('/search?q=netflix');
  });
});

/* ─── 5. First-viewport contract, including the zero-slack first visit ─── */

/**
 * nk-01 §2.2/§2.3 budget, as a gate instead of a measurement note.
 *
 * The returning visitor has been measured repeatedly, but the FIRST visit
 * spends 124px of the fold on the consent strip and lands the first tile row
 * exactly on the 720px limit — zero slack, which is precisely the state a
 * later padding tweak breaks silently. No consent is seeded here, so the
 * banner is on screen and the test is measuring the real first-visit page.
 */
test.describe('first-viewport contract (nk-01 §2.2)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  type Fold = {
    consentHeight: number | null;
    heading: number | null;
    tile: number | null;
    navTop: number | null;
    viewport: number;
    heroTop: number | null;
    heroHeight: number | null;
    trustTop: number | null;
    trustHeight: number | null;
    howtoTop: number | null;
    docHeight: number;
    scrollY: number;
    announcementTop: number | null;
  };

  /**
   * The fold is only meaningful once the bands above it have stopped moving.
   * `AnnouncementBar` is client-rendered from a fetched setting, so a fixed
   * 400ms wait measured the page with and without its ~23px band depending on
   * timing — that is how a passing Chromium run and a failing WebKit run of the
   * same page differed by exactly one announcement strip. Sample the category
   * heading until two readings 250ms apart agree (5s cap).
   */
  const waitForStableHeading = async (page: import('@playwright/test').Page): Promise<void> => {
    let previous = -1;
    let previousSettled = false;
    for (let i = 0; i < 24; i += 1) {
      const sample = await page.evaluate(() => {
        const heading = [...document.querySelectorAll('h2')].find((h) =>
          h.textContent?.includes('หมวดหมู่สินค้า'),
        );
        if (!heading) return { top: -1, settled: false };
        // A ScrollReveal wrapper still entering the viewport sits at
        // opacity-0/translate-y-6, which moves its content 24px down. WebKit
        // fires its IntersectionObserver later than Chromium, so measuring
        // before the entrance ends read 585 instead of 559 — the contract is
        // about the settled page, so wait for opacity 1 / no transform on every
        // ancestor of the heading.
        let el: Element | null = heading;
        let settled = true;
        while (el && el !== document.body) {
          const cs = getComputedStyle(el);
          if (Number(cs.opacity) < 1 || cs.transform !== 'none') settled = false;
          el = el.parentElement;
        }
        return { top: Math.round(heading.getBoundingClientRect().top + window.scrollY), settled };
      });
      if (sample.settled && sample.top !== -1 && sample.top === previous && previousSettled) return;
      previous = sample.top;
      previousSettled = sample.settled;
      await page.waitForTimeout(250);
    }
  };

  const readFold = async (page: import('@playwright/test').Page): Promise<Fold> =>
    page.evaluate(() => {
      const top = (el: Element | null): number | null =>
        el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
      // Diagnostics for the fold numbers: engine, viewport and the band boxes
      // that decide the category heading's position.
      const hero = [...document.querySelectorAll('section')].find((s) => s.querySelector('h1')) ?? null;
      const heading =
        [...document.querySelectorAll('h2')].find((h) => h.textContent?.includes('หมวดหมู่สินค้า')) ?? null;
      const tile = document.querySelector('a[href^="/category/"]');
      const nav = [...document.querySelectorAll('body *')].find((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return (
          cs.position === 'fixed' && r.height > 40 && r.bottom >= window.innerHeight - 2 && el.querySelector('a[href="/cart"]')
        );
      }) ?? null;
      // The banner is NOT fixed on phones any more (it sits in flow at the top
      // so it can never cover the buy box), so it is found by its own copy and
      // walked up to the first ancestor that holds both the copy and the accept
      // button — that block is the banner.
      const acceptBtn = [...document.querySelectorAll('button')].find(
        (b) => (b.textContent ?? '').trim() === 'ยอมรับ',
      );
      let consent: Element | null = acceptBtn ?? null;
      while (consent && !/การใช้คุกกี้/.test(consent.textContent ?? '')) consent = consent.parentElement;
      const consentBox = consent ? consent.getBoundingClientRect() : null;
      return {
        consentHeight: consentBox ? Math.round(consentBox.height) : null,
        heroTop: top(hero),
        heroHeight: hero ? Math.round(hero.getBoundingClientRect().height) : null,
        trustTop: top(hero?.nextElementSibling ?? null),
        trustHeight: hero?.nextElementSibling ? Math.round(hero.nextElementSibling.getBoundingClientRect().height) : null,
        howtoTop: heading ? top(heading.closest('section')) : null,
        docHeight: document.documentElement.scrollHeight,
        scrollY: Math.round(window.scrollY),
        announcementTop: top(document.querySelector('section:first-of-type')),
        heading: top(heading),
        tile: top(tile),
        navTop: top(nav),
        viewport: window.innerHeight,
      };
    });

  test('first visit: consent strip in flow still leaves heading and first tile above the nav', async ({
    page,
  }) => {
    await page.goto('/');
    // The first-visit banner must actually be up, or this test would silently
    // measure the returning state and prove nothing about the zero-slack case.
    await expect(page.getByRole('button', { name: /ยอมรับ/ }).first()).toBeVisible();
    await waitForStableHeading(page);

    const fold = await readFold(page);
    expect(fold.consentHeight, 'consent strip missing from the first-visit fold').not.toBeNull();
    // 124px is the band the budget was drawn around; a taller banner would eat
    // the fold without anyone noticing until the tile slid under the nav.
    expect(fold.consentHeight as number, 'consent strip taller than the 124px budget').toBeLessThanOrEqual(140);
    expect(fold.heading, 'category heading not found').not.toBeNull();
    expect(fold.tile, 'first category tile not found').not.toBeNull();

    // The contract has two budgets and the first visit is the second one:
    // 562 is the RETURNING heading (no consent strip); with the 124px strip in
    // the flow the heading lands at 684 and only the tile row has to stay above
    // 720. Asserting 562 here would encode the wrong budget — the point of this
    // test is that the consent band costs exactly the strip, no more, so the
    // tile still fits.
    expect(fold.heading as number, 'category heading pushed past 700').toBeLessThanOrEqual(700);
    expect(fold.tile as number, 'first tile row pushed past 720').toBeLessThanOrEqual(720);
    if (fold.navTop !== null) {
      expect(
        fold.tile as number,
        `first tile row (${fold.tile}) must sit above the bottom nav (${fold.navTop})`,
      ).toBeLessThan(fold.navTop);
    }
  });

  test('returning visitor: heading ≤ 562 and first tile row ≤ 720', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'nk_cookie_consent',
        JSON.stringify({ version: '1.0', necessary: true, analytics: false, marketing: false, timestamp: new Date().toISOString() }),
      );
    });
    await page.goto('/');
    await waitForStableHeading(page);
    const fold = await readFold(page);
    expect(
      fold.heading as number,
      `category heading at ${fold.heading} (hero ${fold.heroTop} + ${fold.heroHeight}, trust ${fold.trustTop} + ${fold.trustHeight})`,
    ).toBeLessThanOrEqual(562);
    expect(fold.tile as number).toBeLessThanOrEqual(720);
  });
});

/* ─── 6. Category tiles: no clipping at the agreed phone widths ─────────── */

for (const width of [320, 360, 390, 430] as const) {
  test.describe(`category tiles at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test('names wrap instead of clipping and nothing scrolls sideways', async ({ page }) => {
      await page.goto('/');
      await page.waitForTimeout(300);

      await assertNoHorizontalOverflow(page);

      const clipped = await page.evaluate(() => {
        const bad: string[] = [];
        for (const tile of document.querySelectorAll('a[href^="/category/"]')) {
          const r = tile.getBoundingClientRect();
          if (r.width === 0) continue;
          // A tile clips when its content is wider than the box it can paint in.
          if (tile.scrollWidth > Math.ceil(r.width) + 1) bad.push((tile.textContent ?? '').trim().slice(0, 24));
          for (const span of tile.querySelectorAll('span')) {
            if (span.children.length === 0 && span.scrollWidth > span.clientWidth + 1) {
              bad.push(`label:${(span.textContent ?? '').trim()}`);
            }
          }
        }
        return bad;
      });
      expect(clipped, `${width}px: category tiles clip their text`).toEqual([]);
    });
  });
}
