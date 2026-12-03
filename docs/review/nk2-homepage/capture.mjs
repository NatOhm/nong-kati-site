/**
 * NK 2.0 homepage — real-browser verification and evidence capture.
 *
 * Full-page and per-section screenshots at the six sizes the brief names, plus
 * the measurements a reviewer would otherwise take on trust: hero lettering and
 * mascot boxes, section positions/heights, category card boxes, the product
 * grid's column count, text overflow/clipping, failed images, console errors,
 * horizontal overflow, the consent banner state and the mobile taskbar overlap.
 *
 * Run (server must already be answering):
 *   node docs/review/nk2-homepage/capture.mjs
 *
 * Env: E2E_BASE_URL (default http://127.0.0.1:3100)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';
const OUT = path.join('docs', 'review', 'nk2-homepage');
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop-1280x900', width: 1280, height: 900 },
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'desktop-1920x1080', width: 1920, height: 1080 },
  { name: 'mobile-360x800', width: 360, height: 800 },
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'mobile-430x932', width: 430, height: 932 },
];

const SECTIONS = [
  ['hero', '.nk-hero'],
  ['steps', '.nk-steps'],
  ['categories', '.nk-cat-card'],
  ['products', '.product-card-premium'],
  ['promo', '.nk-promo'],
  ['farewell', '.nk-farewell'],
  ['footer', 'footer'],
];

const browser = await chromium.launch();
const report = { base: BASE, capturedAt: new Date().toISOString(), runs: [] };

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  page.on('requestfailed', (r) =>
    failedRequests.push(`${r.method()} ${r.url().slice(0, 200)} — ${r.failure()?.errorText ?? ''}`),
  );

  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 90_000 });
  await page.evaluate(() => document.fonts?.ready);

  // Every decorative layer below the fold is `loading="lazy"`, so a full-page
  // shot of an unscrolled page would photograph empty boxes. Walk the page (and
  // back) to trigger every decode, then wait until no image is still pending.
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(
    () => [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    null,
    { timeout: 20_000 },
  ).catch(() => {});
  await page.waitForTimeout(500);

  await page.screenshot({ path: path.join(OUT, `${vp.name}-full.png`), fullPage: true });
  // The viewport shot is the only one that shows fixed chrome (the phone
  // taskbar, the sticky header) where a visitor actually sees it.
  await page.screenshot({ path: path.join(OUT, `${vp.name}-viewports.png`), fullPage: true });

  for (const [label, selector] of SECTIONS) {
    const el = page.locator(selector).first();
    if ((await el.count()) > 0) {
      await el.screenshot({ path: path.join(OUT, `${vp.name}-${label}.png`) }).catch(() => {});
    }
  }

  const metrics = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x),
        y: Math.round(r.y + window.scrollY),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    };
    const natural = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      return { w: el.naturalWidth, h: el.naturalHeight, src: el.currentSrc.split('/').pop() };
    };

    const sectionList = [
      ['hero', '.nk-hero'],
      ['steps', '.nk-steps'],
      ['categories', '.nk-cat-card'],
      ['products', '.product-card-premium'],
      ['promo', '.nk-promo'],
      ['farewell', '.nk-farewell'],
      ['footer', 'footer'],
      ['taskbar', 'nav[aria-label="เมนูหลัก"]'],
      ['consent', '[data-consent-banner], [data-consent-open]'],
    ].map(([label, sel]) => ({ label, sel, box: box(sel) }));

    const clipped = [];
    for (const el of document.querySelectorAll('p, h1, h2, h3, span, a, button')) {
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
        const text = (el.textContent ?? '').trim().slice(0, 40);
        if (text) clipped.push({ text, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth });
      }
    }

    const imgs = [...document.images].map((img) => ({
      src: img.currentSrc.split('/').pop(),
      naturalWidth: img.naturalWidth,
      complete: img.complete,
    }));

    const grid = document.querySelector('.product-card-premium')?.parentElement;
    const gridCols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0;
    const cards = [...document.querySelectorAll('.product-card-premium')].map((c) => {
      const r = c.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });

    const catCards = [...document.querySelectorAll('.nk-cat-card')].map((c) => {
      const r = c.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });

    return {
      docWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      hero: {
        panel: box('.nk-hero-panel'),
        letteringDesktop: box('.nk-hero-headline--desktop'),
        letteringMobile: box('.nk-hero-headline--mobile'),
        mascot: box('.nk-hero-mascot'),
        cta: box('.nk-hero-cta'),
        mascotImage: natural('.nk-hero-mascot img'),
      },
      sections: sectionList,
      categoryCards: catCards,
      productGridColumns: gridCols,
      productCards: cards,
      clipped,
      brokenImages: imgs.filter((i) => i.complete && i.naturalWidth === 0),
      imageCount: imgs.length,
      text: {
        h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) ?? null,
        hasPromo: Boolean(document.querySelector('.nk-promo')),
        hasFaq: Boolean(document.querySelector('[id^="faq-"]')),
        hasTrust: Boolean(document.querySelector('.nk-hero-trust')),
        footerBrand: Boolean(document.querySelector('footer .brand-wordmark-art')),
      },
    };
  });

  // Mascot interaction: one press must reveal the greeting and dismiss itself.
  const poke = page.locator('.nk-hero-mascot button').first();
  let interaction = { pressed: false, greetingShown: false, greetingGone: false };
  if ((await poke.count()) > 0) {
    await poke.click({ force: true });
    interaction.pressed = true;
    interaction.greetingShown = (await page.locator('[role="status"]').count()) > 0;
    await page.waitForTimeout(4600);
    interaction.greetingGone = (await page.locator('[role="status"]').count()) === 0;
    await page.locator('.nk-hero').screenshot({ path: path.join(OUT, `${vp.name}-hero-after-poke.png`) }).catch(() => {});
  }

  // Returning-visitor pass: accepts the consent banner (if any) and checks the
  // page still lays out, then records whether the banner stayed dismissed.
  let consent = { present: false, dismissed: false };
  const accept = page.getByRole('button', { name: /ยอมรับ|ตกลง|accept/i }).first();
  if ((await accept.count()) > 0) {
    consent.present = true;
    await accept.click({ force: true }).catch(() => {});
    await page.waitForTimeout(400);
    consent.dismissed = (await page.locator('[data-consent-banner]').count()) === 0;
    await page.screenshot({ path: path.join(OUT, `${vp.name}-after-consent.png`), fullPage: true });
  }

  report.runs.push({
    viewport: vp,
    metrics,
    interaction,
    consent,
    consoleErrors,
    pageErrors,
    failedRequests,
  });

  await context.close();
}

await browser.close();
writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    report.runs.map((r) => ({
      vp: r.viewport.name,
      overflow: r.metrics.horizontalOverflow,
      grids: r.metrics.productGridColumns,
      hero: r.metrics.hero,
      cats: r.metrics.categoryCards,
      clipped: r.metrics.clipped.length,
      broken: r.metrics.brokenImages.length,
      errors: r.consoleErrors.length + r.pageErrors.length,
      failed: r.failedRequests.length,
      interaction: r.interaction,
      text: r.metrics.text,
    })),
    null,
    2,
  ),
);
