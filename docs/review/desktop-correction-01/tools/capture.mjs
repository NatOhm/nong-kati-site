// Desktop Correction 01 — capture + measure helper.
// Usage: node capture.mjs <label> <baseUrl>
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const label = process.argv[2] ?? 'run';
const base = process.argv[3] ?? 'http://127.0.0.1:3100';
const outRoot = 'E:/งานนะจ๊ะ/2569/Nong-kati/tmp/dc01/shots/' + label;
fs.mkdirSync(outRoot, { recursive: true });

const desktopWidths = [1280, 1440, 1920, 2560];
const mobileWidths = [320, 360, 390, 430, 768, 1024];
const themes = ['light', 'dark'];

const report = { label, base, pages: {}, console: [] };

const browser = await chromium.launch();

async function open(width, height, theme, zoom = 1) {
  const context = await browser.newContext({
    viewport: { width: Math.round(width * zoom), height: Math.round(height * zoom) },
    deviceScaleFactor: 1,
    colorScheme: theme,
  });
  await context.addInitScript((t) => {
    try { localStorage.setItem('nk-theme', t); localStorage.setItem('nk-motion', 'off'); } catch {}
  }, theme);
  const page = await context.newPage();
  const net = { count: 0, bytes: 0, byType: {}, urls: [] };
  page.on('response', async (res) => {
    net.count += 1;
    try {
      const sizes = await res.request().sizes();
      const b = sizes.responseBodySize || 0;
      net.bytes += b;
      const t = res.request().resourceType();
      net.byType[t] = (net.byType[t] || 0) + b;
    } catch {}
    net.urls.push(res.url());
  });
  page.on('console', (m) => { if (m.type() === 'error') report.console.push(`${label} ${width} ${theme}: ${m.text()}`); });
  page.on('pageerror', (e) => report.console.push(`${label} ${width} ${theme} PAGEERROR: ${e.message}`));
  return { context, page, net };
}

async function measure(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const box = (el) => el ? el.getBoundingClientRect().toJSON() : null;
    const hero = q('.nk-hero');
    const featured = [...document.querySelectorAll('section')].find((s) => s.querySelector('.product-card-premium'));
    const cat = q('.nk-cat-card');
    const steps = q('#steps');
    const farewell = q('.nk-farewell');
    const thanks = q('.nk-v2-thanks');
    const scene = q('.nk-v2-farewell-scene');
    const trust = q('.nk-hero-trust');
    const nav = q('nav[data-nav-surface]');
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      pageHeight: document.documentElement.scrollHeight,
      hero: box(hero),
      trust: box(trust),
      featuredTop: featured ? featured.getBoundingClientRect().top + window.scrollY : null,
      catTop: cat ? cat.getBoundingClientRect().top + window.scrollY : null,
      stepsTop: steps ? steps.getBoundingClientRect().top + window.scrollY : null,
      farewell: box(farewell),
      thanks: box(thanks),
      scene: box(scene),
      navLinks: [...document.querySelectorAll('.nk-nav-links a')].map((a) => a.textContent?.trim()),
      navSearchVisible: (() => {
        const f = document.querySelector('nav[data-nav-surface] form input[type="text"]');
        if (!f) return false;
        const r = f.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })(),
      navHref: nav ? nav.getAttribute('data-nav-surface') : null,
      textSample: (document.querySelector('.nk-farewell p, .nk-v2-faq p')?.textContent ?? '').trim().slice(0, 80),
    };
  });
}

async function shot(page, file, fullPage = false) {
  await page.screenshot({ path: file, fullPage, animations: 'disabled' });
}

for (const theme of themes) {
  for (const width of [...desktopWidths, ...mobileWidths]) {
    const height = width >= 1920 ? 1080 : 900;
    const { context, page, net } = await open(width, height, theme);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const tag = `${theme}-${width}`;
    const m = await measure(page);
    await shot(page, path.join(outRoot, `${tag}-top.png`));
    await shot(page, path.join(outRoot, `${tag}-full.png`), true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(700);
    await shot(page, path.join(outRoot, `${tag}-footer.png`));
    report.pages[tag] = { ...m, net: { count: net.count, bytes: net.bytes, byType: net.byType } };
    if (width === 1440 && theme === 'light') {
      fs.writeFileSync(path.join(outRoot, 'urls.txt'), net.urls.join('\n'));
    }
    await context.close();
  }
}

// Zoom reproductions: a real browser zoom keeps the physical window and gives
// the page a wider CSS viewport (2560 px window at 80 % = 3200 CSS px).
for (const theme of themes) {
  for (const [physical, zoom] of [[2560, 0.8], [1440, 0.8], [1280, 1.25]]) {
    const cssWidth = Math.round(physical / zoom);
    const context = await browser.newContext({
      viewport: { width: cssWidth, height: Math.round(1080 / zoom) },
      deviceScaleFactor: zoom,
      colorScheme: theme,
    });
    await context.addInitScript((t) => { try { localStorage.setItem('nk-theme', t); localStorage.setItem('nk-motion', 'off'); } catch {} }, theme);
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const tag = `${theme}-zoom${Math.round(zoom * 100)}-${physical}`;
    const m = await measure(page);
    await shot(page, path.join(outRoot, `${tag}-top.png`));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(700);
    await shot(page, path.join(outRoot, `${tag}-footer.png`));
    report.pages[tag] = { ...m, cssWidth };
    await context.close();
  }
}

// Other routes: shared navigation and search access.
for (const [route, name] of [['/search', 'search'], ['/category/asian-streaming', 'category'], ['/product/netflix-30day', 'product']]) {
  const { context, page } = await open(1440, 900, 'light');
  await page.goto(base + route, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  report.pages[`route-${name}`] = await measure(page);
  await shot(page, path.join(outRoot, `route-${name}.png`));
  await context.close();
}

await browser.close();
fs.writeFileSync(path.join(outRoot, 'report.json'), JSON.stringify(report, null, 2));
console.log('captured', label, 'pages:', Object.keys(report.pages).length, 'console errors:', report.console.length);
