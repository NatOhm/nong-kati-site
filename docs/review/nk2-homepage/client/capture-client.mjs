/**
 * Client preview captures for the NK 2.0 homepage milestone.
 *
 * Light colour scheme, consent dismissed, every lazy image loaded, then
 * viewport and full-page PNGs at 1440×900 and 390×844.
 *
 *   E2E_BASE_URL=http://127.0.0.1:3101 node docs/review/nk2-homepage/client/capture-client.mjs
 */
import { chromium } from 'playwright';
import path from 'node:path';

const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3101';
const out = path.resolve('docs/review/nk2-homepage/client');

const viewports = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'mobile-390x844', width: 390, height: 844 },
];

const browser = await chromium.launch();

for (const vp of viewports) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    colorScheme: 'light',
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle', timeout: 90_000 });

  // Consent banner would sit over the page in every screenshot.
  const accept = page.getByRole('button', { name: 'ยอมรับ' });
  if (await accept.count()) {
    await accept.first().click();
    await page.waitForTimeout(400);
  }

  // Load every lazy image before capturing the full page.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, 0));

  await page.screenshot({ path: path.join(out, `${vp.name}.png`) });

  // The full page is captured at a viewport as tall as the document so fixed
  // chrome (phone tab bar, sticky header) stays at the real edges instead of
  // painting a bar across the middle of the image.
  const dims = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  await page.setViewportSize({ width: vp.width, height: Math.min(dims.scrollHeight, 6000) });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, `${vp.name}-full.png`) });

  console.log(vp.name, JSON.stringify(dims));
  await context.close();
}

await browser.close();
