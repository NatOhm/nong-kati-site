/**
 * Capture the refined-homepage review set at exact CSS sizes.
 *
 * The preview panel's window carries a 0.9 device scale, so a "390x844"
 * resize renders 433x937 CSS px. Playwright sets the viewport exactly.
 *
 * Usage (dev server already listening on 127.0.0.1:4200):
 *   node scripts/capture-review-screenshots.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.NK_CAPTURE_BASE ?? 'http://127.0.0.1:4200/';
const OUT = 'docs/review-2026-11-25';
mkdirSync(OUT, { recursive: true });

/** Scroll the whole page once so every entrance animation has fired. */
async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    const h = document.documentElement.scrollHeight;
    for (let y = 0; y < h; y += Math.round(window.innerHeight * 0.7)) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 140));
    }
    window.scrollTo(0, h);
    await new Promise((r) => setTimeout(r, 500));
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 600));
  });
}

const browser = await chromium.launch();
try {
  for (const shot of [
    { file: 'refined-desktop-full.png', width: 1440, height: 900, scheme: 'light', fullPage: true },
    { file: 'refined-mobile-full.png', width: 390, height: 844, scheme: 'light', fullPage: true },
    { file: 'refined-390x844-light.png', width: 390, height: 844, scheme: 'light', fullPage: false },
    { file: 'refined-390x844-dark.png', width: 390, height: 844, scheme: 'dark', fullPage: false },
  ]) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      deviceScaleFactor: 1,
      colorScheme: shot.scheme,
      locale: 'th-TH',
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await settle(page);
    if (shot.scheme === 'dark') await page.waitForTimeout(400);
    if (shot.fullPage) {
      // A bottom-FIXED element (the cookie consent bar on md+) is painted at the
      // viewport offset in a stitched full-page shot, which lands it in the
      // middle of the page. Hide only `position: fixed` nodes: the sticky header
      // must stay, because it paints at its document position (the top).
      // The 390x844 viewport shots show the consent bar as it really sits.
      const hidden = await page.evaluate(() => {
        let n = 0;
        for (const el of Array.from(document.querySelectorAll('body *'))) {
          if (el.closest('.sr-only')) continue;
          if (getComputedStyle(el).position === 'fixed') {
            el.style.visibility = 'hidden';
            n += 1;
          }
        }
        return n;
      });
      console.log(`  (hid ${hidden} position:fixed element(s) for the stitched capture)`);
    }
    const size = await page.evaluate(() => ({
      iw: window.innerWidth,
      ih: window.innerHeight,
      scrollH: document.documentElement.scrollHeight,
    }));
    await page.screenshot({ path: `${OUT}/${shot.file}`, fullPage: shot.fullPage });
    console.log(shot.file, JSON.stringify(size), shot.scheme, shot.fullPage ? 'full' : 'viewport');
    await context.close();
  }
} finally {
  await browser.close();
}
