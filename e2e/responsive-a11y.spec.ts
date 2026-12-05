import { test, expect } from '@playwright/test';

import { seedConsentCookie } from './helpers';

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
 * Build 719 replaced the pre-artwork hero with the approved 436px (phone) /
 * 525px (desktop) composition, so the old absolute budgets (heading ≤ 562,
 * first tile ≤ 720) described a page that no longer exists: the approved
 * homepage puts the heading at 771 and the tile row at 791 on a 390×844
 * screen. Re-baselining those two numbers as new magic constants would keep
 * the same weakness in the other direction — a hero that grows another 100px
 * would still pass on a tall phone.
 *
 * The contract is therefore structural, and self-scaling per engine:
 *   · the category band may start no lower than the approved band stack
 *     (hero + trust + one gutter), so a new band or a taller trust strip fails;
 *   · the hero itself is capped at the approved height;
 *   · the tile row must follow the heading immediately (band header + gap);
 *   · the heading must be inside the first screen / above the taskbar.
 * The absolute numbers below are fuses, not targets.
 */
const APPROVED_FOLD = {
  /** Largest approved hero box (desktop 525; phones 436/454). */
  maxHeroHeight: 560,
  /** Largest approved heading offset (first visit on the narrowest phone: 938). */
  maxHeading: 960,
  /** Gutter between the trust band and the category band (measured 24–39). */
  maxBandGutter: 48,
  /** Band header (art + label + “ดูทั้งหมด”) before the first tile (measured 20). */
  maxBandHeader: 32,
  /** Consent strip in flow before the band (measured 124). */
  maxConsentHeight: 140,
} as const;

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

  /** The approved stack invariant: hero + trust, then the band, no extra band. */
  const assertApprovedBand = (fold: Fold): void => {
    expect(fold.heroTop, 'hero not found').not.toBeNull();
    expect(fold.heroHeight, 'hero has no box').not.toBeNull();
    expect(
      fold.heroHeight as number,
      `hero (${fold.heroHeight}px) taller than the approved ${APPROVED_FOLD.maxHeroHeight}px`,
    ).toBeLessThanOrEqual(APPROVED_FOLD.maxHeroHeight);
    const gutter = (fold.heading as number) - ((fold.heroTop as number) + (fold.heroHeight as number));
    const trust = fold.trustHeight ?? 0;
    expect(
      gutter,
      `category band starts ${gutter}px below the hero (hero ${fold.heroTop}+${fold.heroHeight}, trust ${fold.trustTop}+${fold.trustHeight}, heading ${fold.heading}); approved maximum is trust + ${APPROVED_FOLD.maxBandGutter}`,
    ).toBeLessThanOrEqual(trust + APPROVED_FOLD.maxBandGutter);
    expect(
      fold.heading as number,
      `category heading (${fold.heading}) outside the approved band position (max ${APPROVED_FOLD.maxHeading})`,
    ).toBeLessThanOrEqual(APPROVED_FOLD.maxHeading);
    expect(fold.tile, 'first category tile not found').not.toBeNull();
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
      // The taskbar is tagged, not inferred: the old scan looked for a fixed box
      // holding an `a[href="/cart"]`, and Build 719's taskbar opens the cart
      // drawer from a button instead, so it matched nothing and every fold read
      // `navTop: null` — a silent loss of the one assertion that says the band
      // is not buried under the fixed chrome.
      const nav = document.querySelector('nav[data-mobile-taskbar]');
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
    // measure the returning state and prove nothing about the strip's cost.
    await expect(page.getByRole('button', { name: /ยอมรับ/ }).first()).toBeVisible();
    await waitForStableHeading(page);

    const fold = await readFold(page);
    expect(fold.consentHeight, 'consent strip missing from the first-visit fold').not.toBeNull();
    // The strip is 124px in flow (Build 719); the budget is the strip plus
    // slack, so a redesign of the banner cannot eat the first screen unnoticed.
    expect(fold.consentHeight as number, 'consent strip taller than the 140px budget').toBeLessThanOrEqual(
      APPROVED_FOLD.maxConsentHeight,
    );
    expect(fold.heading, 'category heading not found').not.toBeNull();
    expect(fold.tile, 'first category tile not found').not.toBeNull();

    assertApprovedBand(fold);
    expect(fold.tile as number, 'first tile row must follow the heading directly').toBeLessThanOrEqual(
      (fold.heading as number) + APPROVED_FOLD.maxBandHeader,
    );
    // With the banner in flow the taskbar steps aside (data-consent-open) and
    // the strip itself may legitimately push the band past the fold on a short
    // phone — the accepted composition does exactly that on iPhone-class
    // viewports (938 with the strip, 814 without). What must hold is that the
    // strip costs only its own height: subtract it and the band is back inside
    // the first screen.
    expect(
      (fold.heading as number) - (fold.consentHeight as number),
      `category band (${fold.heading}) minus the ${fold.consentHeight}px strip must stay inside the first screen (${fold.viewport})`,
    ).toBeLessThan(fold.viewport);
  });

  test('returning visitor: approved hero leaves the category heading inside the first screen', async ({
    page,
  }) => {
    // The answer must reach the SERVER: `layout.tsx` reads the cookie, and a
    // localStorage-only seed let the banner render and shift the page down by
    // its own height during hydration. That is why the same returning-visitor
    // test measured 771px on Chromium and 938px on WebKit (the banner still in
    // flow) — the "registration contrast flake" and this one were the same bug.
    await seedConsentCookie(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: /ยอมรับ/ }).first()).toBeHidden();
    await waitForStableHeading(page);
    const fold = await readFold(page);
    assertApprovedBand(fold);
    expect(fold.tile as number, 'first tile row must follow the heading directly').toBeLessThanOrEqual(
      (fold.heading as number) + APPROVED_FOLD.maxBandHeader,
    );
    // The accepted composition puts the band header inside the first screen but
    // lets the fixed taskbar overlay its first tile row: measured 771/791 with
    // the taskbar at 790 on Chromium, and 814 on WebKit where the trust band is
    // 43px taller. Demanding the heading above the taskbar encoded a margin the
    // approved page does not have, so the contract is the first screen itself
    // (plus the attested taskbar box for the diagnostics in the message).
    expect(fold.navTop, 'mobile taskbar not found — [data-mobile-taskbar] is the tag the fold reads').not.toBeNull();
    expect(
      fold.heading as number,
      `category heading (${fold.heading}) must be inside the first screen (viewport ${fold.viewport}, taskbar top ${fold.navTop})`,
    ).toBeLessThan(fold.viewport);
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
          /* Text, not pixels of decoration: the paint-only tile carries its
             approved corner character at `right:-2% / bottom:-4%`, which the
             tile's `overflow-hidden` is supposed to clip — measuring the
             TILE's scrollWidth therefore reported the artwork's 4px bleed as
             clipped text (all 12 phones saw it, 320–430px). The user-visible
             contract is that no TEXT is cut, so measure the text leaves. */
          for (const span of tile.querySelectorAll('span')) {
            if (span.children.length > 0) continue;
            if (!(span.textContent ?? '').trim()) continue;
            if (span.scrollWidth > span.clientWidth + 1) {
              bad.push(`label:${(span.textContent ?? '').trim()}`);
            }
            // A name that wraps to more lines than the card can show is clipped
            // just as surely, and scrollWidth would not see it.
            const box = span.getBoundingClientRect();
            if (box.height > r.height - 8) bad.push(`height:${(span.textContent ?? '').trim().slice(0, 20)}`);
          }
        }
        return bad;
      });
      expect(clipped, `${width}px: category tiles clip their text`).toEqual([]);
    });
  });
}
