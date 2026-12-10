// Desktop Correction 01 closure — evidence for the two corrections and the
// two functional gaps (Build 745 acceptance, tasks 1–4).
//
// Usage: node docs/review/desktop-correction-01/tools/closure.mjs [baseUrl]
//
// Writes JPEG proofs and closure.json next to this file (../closure/). It reads
// the local preview only: no order, no payment, no production data.
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:3100';
const out = path.resolve(import.meta.dirname, '../closure');
fs.mkdirSync(out, { recursive: true });

const result = { base, version: null, footer: [], keyboard: [], promo: [], checkout: {}, console: [] };
const jpeg = (p) => p.replace(/\.png$/, '.jpg');
const shot = async (page, file, clip) => {
  const buf = await page.screenshot({ clip, animations: 'disabled', fullPage: false });
  await sharp(buf).jpeg({ quality: 86 }).toFile(jpeg(file));
};

const browser = await chromium.launch();
const log = (m) => console.log(m);

async function version() {
  const res = await fetch(base + '/api/v1/version');
  result.version = await res.json();
  log('version ' + JSON.stringify(result.version));
}

async function context(width, height, theme, dsf = 1) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dsf, colorScheme: theme });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem('nk-theme', t); localStorage.setItem('nk-motion', 'off'); } catch {}
  }, theme);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => result.console.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') result.console.push(m.text()); });
  return { ctx, page };
}

// ── Task 1: the wave-to-footer join ────────────────────────────────────────
// Real browser zoom is emulated the way a zoomed window behaves: the CSS
// viewport is physical / zoom and the device scale factor is the zoom, so
// 2560 px at 80 % is a 3200 CSS px page.
for (const theme of ['light', 'dark']) {
  for (const [physical, zoom] of [[2560, 0.8], [1920, 0.8], [1440, 1], [1920, 1], [2560, 1], [1280, 1.25]]) {
    const cssWidth = Math.round(physical / zoom);
    const height = Math.round(1080 / zoom);
    const { ctx, page } = await context(cssWidth, height, theme, zoom);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);

    const geom = await page.evaluate(() => {
      const footer = document.querySelector('.nk-v2-footer');
      const band = document.querySelector('.nk-farewell');
      const card = document.querySelector('.nk-help');
      const scene = document.querySelector('.nk-v2-farewell-scene');
      const r = (e) => (e ? e.getBoundingClientRect().toJSON() : null);
      const f = footer.getBoundingClientRect();
      return {
        footerTop: f.top + window.scrollY,
        footerBg: getComputedStyle(footer).backgroundColor,
        band: r(band),
        card: r(card),
        // Clearance between the help card's lower edge and the wave's base.
        cardWaveGap: card
          ? Math.round(band.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom)
          : null,
        scene: r(scene),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    // Scroll the join into the viewport, then crop the footer band out of a
    // plain viewport screenshot (Playwright clips in viewport space).
    await page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), geom.footerTop - 160);
    await page.waitForTimeout(250);
    const seamTop = await page.evaluate(() => {
      const f = document.querySelector('.nk-v2-footer');
      return Math.round(f.getBoundingClientRect().top);
    });
    const cropTop = Math.max(0, seamTop - 300);
    const cropH = Math.min(Math.round(height - cropTop), 360);
    const tag = `${theme}-zoom${Math.round(zoom * 100)}-${physical}`;
    const png = path.join(out, `footer-${tag}.png`);
    const view = await page.screenshot({ animations: 'disabled' });
    const buf = await sharp(view)
      .extract({
        left: 0,
        top: Math.round(cropTop * zoom),
        width: Math.round(cssWidth * zoom),
        height: Math.round(cropH * zoom),
      })
      .png()
      .toBuffer();
    await sharp(buf).jpeg({ quality: 88 }).toFile(jpeg(png));

    // Seam probe: the pixel just above and just below the footer's top edge, at
    // the far left and far right (outside the 1440 px painting) and in the
    // middle. A seamless join has the same cocoa on both sides.
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    const ch = info.channels;
    const at = (x, y) => {
      const px = Math.min(info.width - 1, Math.round(x * zoom));
      const py = Math.min(info.height - 1, Math.round(y * zoom));
      const i = (py * info.width + px) * ch;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const top = seamTop - cropTop; // footer top inside the crop, in CSS px
    const probes = [12, Math.round(cssWidth * 0.02), Math.round(cssWidth * 0.5), Math.round(cssWidth * 0.98), cssWidth - 12];
    const rows = probes.map((x) => {
      const above = at(x, top - 3);
      const below = at(x, top + 3);
      const delta = Math.max(...above.map((v, i) => Math.abs(v - below[i])));
      return { x, above, below, delta };
    });
    const worst = Math.max(...rows.map((r) => r.delta));

    result.footer.push({ tag, zoom, cssWidth, ...geom, seam: rows, worstDelta: worst });
    log(`footer ${tag}: card ${geom.cardWaveGap}px above the wave base, overflow ${geom.overflow}px, worst seam delta ${worst}`);
    await ctx.close();
  }
}

// ── Task 2: keyboard order follows the visible sequence ────────────────────
const SECTION_SELECTOR = '.nk-home-steps, .nk-home-categories, .nk-home-featured';
for (const width of [390, 768, 1440]) {
  const { ctx, page } = await context(width, width === 390 ? 844 : 1024, 'light');
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const flow = await page.evaluate(() => ({
    flow: document.documentElement.dataset.nkFlow ?? null,
    steps: Math.round((document.querySelector('.nk-home-steps')?.getBoundingClientRect().top ?? 0) + scrollY),
    categories: Math.round((document.querySelector('.nk-home-categories')?.getBoundingClientRect().top ?? 0) + scrollY),
    featured: Math.round((document.querySelector('.nk-home-featured')?.getBoundingClientRect().top ?? 0) + scrollY),
  }));

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.keyboard.press('Tab');
  const trace = [];
  for (let i = 0; i < 34; i += 1) {
    trace.push(await page.evaluate((sel) => {
      const el = document.activeElement;
      const section = el?.closest(sel);
      const role = section
        ? section.classList.contains('nk-home-steps')
          ? 'steps'
          : section.classList.contains('nk-home-categories')
            ? 'categories'
            : 'featured'
        : null;
      return {
        tag: el?.tagName,
        label: (el?.getAttribute('aria-label') || el?.textContent || '').trim().slice(0, 40),
        role,
        y: Math.round(el.getBoundingClientRect().top + window.scrollY),
      };
    }, SECTION_SELECTOR));
    await page.keyboard.press('Tab');
  }

  const firstSeen = [];
  for (const row of trace) {
    if (row.role && !firstSeen.some((f) => f.role === row.role)) firstSeen.push(row);
  }
  const sectionOrder = firstSeen.map((f) => f.role);
  // The purchasing-steps band carries no focusable content, so it cannot appear
  // in a Tab trace. What must hold is that every section a keyboard user does
  // reach comes in the order the page draws it.
  const visualOrder = ['steps', 'categories', 'featured']
    .filter((role) => flow[role] !== null)
    .sort((a, b) => flow[a] - flow[b]);
  const expected = visualOrder.filter((role) => sectionOrder.includes(role));
  const ordered = JSON.stringify(sectionOrder) === JSON.stringify(expected);
  const keyboardMatchesVisual = firstSeen.every((f, i) => i === 0 || f.y > firstSeen[i - 1].y);
  result.keyboard.push({ width, flow, visualOrder, sectionOrder, expected, ordered, keyboardMatchesVisual, trace });
  log(`keyboard ${width}: flow=${flow.flow} visible ${visualOrder.join(' → ')}; focus ${sectionOrder.join(' → ')} ${ordered && keyboardMatchesVisual ? 'match' : 'MISMATCH'}`);
  await ctx.close();
}

// ── Task 3a: the active promotion in both themes ──────────────────────────
for (const theme of ['light', 'dark']) {
  const { ctx, page } = await context(1440, 900, theme);
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const promo = document.querySelector('#promo');
    const steps = document.querySelector('.nk-home-steps');
    const stats = document.querySelector('.nk-home-stats');
    const cta = promo?.querySelector('.nk-promo-cta a');
    const r = promo?.getBoundingClientRect();
    return promo
      ? {
          visible: Boolean(r && r.height > 0),
          top: Math.round(r.top + scrollY),
          height: Math.round(r.height),
          afterSteps: steps ? r.top + scrollY > steps.getBoundingClientRect().top + scrollY : null,
          beforeStats: stats ? r.top + scrollY < stats.getBoundingClientRect().top + scrollY : null,
          headline: promo.querySelector('h2')?.textContent?.trim() ?? '',
          cta: cta?.getAttribute('href') ?? null,
          background: getComputedStyle(promo.querySelector('.nk-v2-promo-scene') ?? promo).backgroundImage.slice(0, 60),
        }
      : { visible: false };
  });
    if (info.visible) {
    await page.evaluate((y) => window.scrollTo(0, Math.max(0, y - 60)), info.top);
    await page.waitForTimeout(400);
    const box = await page.locator('#promo').boundingBox();
    await shot(page, path.join(out, `promo-${theme}.png`), {
      x: 0,
      y: Math.max(0, Math.round(box.y) - 30),
      width: 1440,
      height: Math.min(520, Math.round(box.height) + 70),
    });
  }
  result.promo.push({ theme, ...info });
  log(`promo ${theme}: visible ${info.visible}, ${info.height}px tall, after steps ${info.afterSteps}, cta ${info.cta}`);
  await ctx.close();
}

// ── Task 3b: synthetic inventory → cart → checkout (stop before payment) ──
{
  const { ctx, page } = await context(1440, 900, 'light');
  await page.goto(base + '/product/spotify-store', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const availability = await page.evaluate(() => document.body.innerText.includes('หมด'));
  const variant = page.locator('button[aria-pressed]').first();
  if (await variant.count()) await variant.click();
  const buy = page.locator('button', { hasText: 'เพิ่มลงตะกร้า' }).first();
  const buyEnabled = (await buy.count()) > 0 && (await buy.isEnabled());
  if (buyEnabled) await buy.click();
  await page.waitForTimeout(800);
  const cartLabel = await page.locator('[aria-label^="ตะกร้าสินค้า"]').first().getAttribute('aria-label').catch(() => null);
  await page.locator('[aria-label^="ตะกร้าสินค้า"]').first().click();
  await page.waitForTimeout(600);
  const drawer = page.locator('[role="dialog"][aria-label="ตะกร้าสินค้า"]');
  const drawerText = (await drawer.count()) ? (await drawer.innerText()).replace(/\s+/g, ' ').slice(0, 160) : '';
  await shot(page, path.join(out, 'cart-drawer.png'), { x: 0, y: 0, width: 1440, height: 900 });

  // Stop before payment: open the checkout screen, read its summary, submit
  // nothing. No order, no slip, no provider call.
  let opened = false;
  for (let attempt = 0; attempt < 3 && !opened; attempt += 1) {
    if (!(await drawer.isVisible().catch(() => false))) {
      await page.locator('[aria-label^="ตะกร้าสินค้า"]').first().click();
      await drawer.waitFor({ state: 'visible', timeout: 5000 });
      await page.waitForTimeout(400);
    }
    await drawer.locator('a[href="/checkout"]').click();
    opened = await page
      .waitForURL(/\/checkout/, { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
  }
  if (!opened) throw new Error('checkout unreachable from the cart drawer');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  const checkout = await page.evaluate(() => {
    const text = document.body.innerText.replace(/\s+/g, ' ');
    return {
      url: location.pathname,
      heading: document.querySelector('h1')?.textContent?.trim() ?? '',
      hasProduct: text.includes('Spotify Premium'),
      hasPrice: text.includes('฿45'),
      stepper: [...document.querySelectorAll('ol li')].map((e) => e.textContent.trim().slice(0, 12)),
      summary: (text.match(/สรุปคำสั่งซื้อ.{0,160}/) ?? [''])[0],
      contactFormPresent: Boolean(document.querySelector('input[type="email"], form')),
      submitted: false,
    };
  });
  await shot(page, path.join(out, 'checkout.png'), { x: 0, y: 0, width: 1440, height: 900 });
  result.checkout = { availabilitySoldOutBefore: availability, buyEnabled, cartLabel, drawerText, ...checkout };
  log(`checkout: ${checkout.url} ${checkout.heading} — product ${checkout.hasProduct}, total ${checkout.hasPrice}, cart "${drawerText.slice(0, 60)}"`);
  await ctx.close();
}

await browser.close();
fs.writeFileSync(path.join(out, 'closure.json'), JSON.stringify(result, null, 2));
log('console errors: ' + result.console.length);
