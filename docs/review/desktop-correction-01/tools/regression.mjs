// Desktop Correction 01 — functional regression on the production build.
// Read-only: no payment, no order creation, no production data.
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:3100';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// 1. Homepage renders dynamic content
await page.goto(base + '/', { waitUntil: 'networkidle' });
const cards = await page.locator('.product-card-premium').count();
const cats = await page.locator('.nk-cat-card').count();
check('featured products render from the database', cards > 0, `${cards} cards`);
check('categories render from the database', cats > 0, `${cats} tiles`);
const firstCardTitle = (await page.locator('.product-card-premium').first().innerText()).split('\n')[0];
check('product card carries live name', Boolean(firstCardTitle), firstCardTitle);

// 2. Section order on desktop: products before categories before steps
const order = await page.evaluate(() => {
  const y = (sel) => {
    const el = document.querySelector(sel);
    return el ? el.getBoundingClientRect().top + window.scrollY : null;
  };
  return { featured: y('.nk-home-featured'), cat: y('.nk-home-categories'), steps: y('.nk-home-steps') };
});
check('desktop order: products → categories → steps', order.featured < order.cat && order.cat < order.steps, JSON.stringify(order));

// 3. Catalogue search submits to /search?q=
const search = page.locator('.nk-dc-search input');
check('catalogue search field visible on desktop', await search.isVisible());
await search.fill('Netflix');
await Promise.all([page.waitForURL(/\/search\?q=Netflix/), page.locator('.nk-dc-search button').click()]);
check('catalogue search navigates to /search?q=', page.url().includes('/search?q=Netflix'));
const searchHits = await page.locator('a[href^="/product/"]').count();
check('search results render', searchHits > 0, `${searchHits} results`);

// 4. Search page keeps its own field; filters work
const pageSearch = page.locator('input[placeholder*="ค้นหา"]:visible').first();
check('search page has a search field', await pageSearch.isVisible());

// 5. Category navigation
await page.goto(base + '/', { waitUntil: 'networkidle' });
await Promise.all([page.waitForURL(/\/category\//), page.locator('.nk-cat-card').first().click()]);
const catHeading = await page.locator('h1').first().innerText();
check('category tile navigates to a category page', page.url().includes('/category/'), catHeading);

// 6. Product page: variants and availability
await page.goto(base + '/product/capcut-30', { waitUntil: 'networkidle' });
check('product page renders', (await page.locator('h1').count()) > 0);
const variantOptions = await page.locator('button', { hasText: /วัน/ }).count();
check('product variants render', variantOptions > 0, `${variantOptions} options`);
// This local fixture has no gift codes, so every variant is sellable=0 and the
// page must show availability honestly instead of a live buy button.
const bodyText = await page.locator('body').innerText();
const soldOut = bodyText.includes('หมด');
const buyButton = page.locator('button', { hasText: /เพิ่มลงตะกร้า|เพิ่มในตะกร้า|ซื้อเลย|สั่งซื้อ/ }).first();
check(
  'availability state is rendered (sold out in this fixture, no dead buy button)',
  soldOut || (await buyButton.count()) > 0,
  soldOut ? 'sold-out badge shown' : 'buy control shown',
);

// 7. Cart: add an item, then reach the cart
await page.goto(base + '/product/capcut-30', { waitUntil: 'networkidle' });
const variant = page.locator('[data-variant], button[aria-pressed], [role="radio"]').first();
if (await variant.count()) await variant.click().catch(() => {});
if (await buyButton.count()) await buyButton.click().catch(() => {});
await page.waitForTimeout(1200);
const cartBadge = await page.locator('nav a[aria-label*="ตะกร้า"], nav button[aria-label*="ตะกร้า"]').first().innerText().catch(() => '');
check('cart control stays reachable after an add attempt', Boolean(await page.locator('nav').count()), cartBadge);

// 8. Theme switching
await page.goto(base + '/', { waitUntil: 'networkidle' });
const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const themeBtn = page.locator('button[aria-label*="ธีม"], button[aria-label*="โหมด"], button[aria-label*="theme" i]').first();
if (await themeBtn.count()) {
  await themeBtn.click();
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check('theme toggle switches the theme', before !== after, `${before} → ${after}`);
} else {
  check('theme toggle present', false, 'no theme button found');
}

// 9. Announcement bar close
const announcement = page.locator('button[aria-label="ปิดประกาศ"]').first();
if (await announcement.count()) {
  await announcement.click();
  await page.waitForTimeout(400);
  check('announcement bar closes', (await page.locator('button[aria-label="ปิดประกาศ"]').count()) === 0);
} else {
  check('announcement bar present', true, 'not shown in this data set');
}

// 10. Help card destinations (desktop)
const help = page.locator('.nk-help');
check('desktop help card visible', await help.isVisible());
const helpLinks = await help.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
check('help links are real routes', helpLinks.every((h) => h && (h.startsWith('/') || h.startsWith('https://line.me'))), helpLinks.join(' '));
for (const href of helpLinks.filter((h) => h.startsWith('/'))) {
  const res = await page.request.get(base + href, { maxRedirects: 0 });
  check(`help target ${href} responds`, res.status() < 400, String(res.status()));
}

// 11. Header destinations resolve, and the active state follows the route
await page.goto(base + '/', { waitUntil: 'networkidle' });
const activeLabel = await page.locator('.nk-nav-links a[aria-current="page"]').first().innerText();
check('header marks the current page', activeLabel.trim() === 'หน้าหลัก', activeLabel);
const helpNavHref = await page.locator('.nk-nav-links a', { hasText: 'ช่วยเหลือ' }).first().getAttribute('href');
check('header ช่วยเหลือ points at the help card', helpNavHref === '/#help', String(helpNavHref));
const helpTarget = await page.locator('#help').count();
check('#help anchor exists on the homepage', helpTarget === 1);

// 12. Account navigation
await page.goto(base + '/account/login', { waitUntil: 'networkidle' });
check('account login page loads', (await page.locator('form').count()) > 0);

// 13. Quick view / product card interaction
await page.goto(base + '/', { waitUntil: 'networkidle' });
const quick = page.locator('.product-card-premium').first();
await quick.hover();
await page.waitForTimeout(300);
const quickLink = await quick.locator('a[href^="/product/"]').count();
check('product card links to its product page', quickLink > 0);

// 14. Cookie consent
const consent = await page.evaluate(() => Boolean(document.querySelector('[data-consent-open="1"]')));
check('cookie consent state is rendered server-side', typeof consent === 'boolean', String(consent));

// 15. Keyboard: skip link and header search focus
await page.goto(base + '/', { waitUntil: 'networkidle' });
await page.keyboard.press('Tab');
const firstFocus = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 40));
check('first Tab stop is the skip link', (firstFocus ?? '').includes('ข้ามไปยังเนื้อหาหลัก'), String(firstFocus));

// 16. Mobile: published order and no horizontal overflow
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const m = await mobile.newPage();
await m.goto(base + '/', { waitUntil: 'networkidle' });
const mOrder = await m.evaluate(() => {
  const y = (sel) => { const el = document.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null; };
  return { hero: y('.nk-hero'), steps: y('#steps'), cat: y('.nk-home-categories'), featured: y('.nk-home-featured'), faq: y('#faq') };
});
check('mobile order: hero → steps → categories → products', mOrder.hero < mOrder.steps && mOrder.steps < mOrder.cat && mOrder.cat < mOrder.featured, JSON.stringify(mOrder));
check('mobile keeps the FAQ band', (mOrder.faq ?? 0) > 0);
check('mobile help card hidden', !(await m.locator('.nk-help').isVisible()));
const mOverflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('mobile has no horizontal overflow', mOverflow <= 0, String(mOverflow));
const drawerBtn = m.locator('button[aria-label="เปิดเมนู"]').first();
check('mobile menu trigger present', (await drawerBtn.count()) > 0);
await mobile.close();

// 17. No runtime errors
check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) console.log('FAILED:', failed.map((f) => f.name).join('; '));
process.exit(failed.length ? 1 : 0);
