/**
 * Integrated review capture — the REAL running site (not the standalone asset
 * review sheets), across the six surfaces that carry the approved artwork:
 * homepage/hero, product listing, product detail, cart drawer, checkout
 * payment entry, and a delivered order confirmation. Desktop and mobile.
 *
 * For every capture it records what a reviewer otherwise has to take on trust:
 *   · console errors, uncaught page errors
 *   · failed requests and any response >= 400
 *   · every <img> that decoded to nothing (naturalWidth === 0)
 *   · which /brand/ asset families rendered, and at what box size
 *   · horizontal overflow
 * and separately resolves all 24 shipped derivatives over HTTP.
 *
 * Run:  node tmp/capture-integrated.mjs         (server must be on :4200)
 */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

import { PrismaClient } from '@prisma/client';
import { chromium } from 'playwright';

const BASE = process.env['E2E_BASE_URL'] ?? 'http://127.0.0.1:4200';
const OUT = 'docs/review/sprint-01-integrated';

/**
 * Fail closed before anything is opened.
 *
 * This script WRITES: it expires review orders, raises stock and completes a
 * real checkout. In this repo `DATABASE_URL` is also the shop's connection
 * string (`.env.local`), so it must never be used implicitly here. The four
 * rules below are the same ones `e2e/test-db-url.ts` enforces, applied to an
 * explicitly supplied review database:
 *
 *   1. `DATABASE_URL` must be set by the caller — no default, no fallback;
 *   2. the database is exactly `nk_e2e` or `nk_e2e_<slug>`, whole token;
 *   3. the slug may not mark a copy of real data (prd/prod/live/backup/…);
 *   4. the host must be loopback or a test-container service, and `NODE_ENV`
 *      must not be `production`.
 *
 * The target page origin must be loopback too, so the browser cannot be pointed
 * at a deployed instance while the guard talks to a local database.
 */
const TEST_DATABASE = /^nk_e2e(_[a-z0-9]{1,24})?$/i;
const REAL_DATA_SLUG = /(^|_)(prd|prod|production|live|backup|bak|dump|restore|old|staging|copy)(_|$)/i;
const APPROVED_TEST_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', 'mysql', 'db', 'mariadb']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

function isolatedReviewDatabase() {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('review capture: refusing to run with NODE_ENV=production — this script writes to the database.');
  }

  const url = process.env['DATABASE_URL'];
  if (!url) {
    throw new Error(
      'review capture: DATABASE_URL is required and must name an isolated test database ' +
        '(e.g. mysql://root@127.0.0.1:3306/nk_e2e). It is deliberately not read from .env.local, ' +
        'because that points at the shop.',
    );
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('review capture: DATABASE_URL is not a valid database URL.');
  }

  const name = parsed.pathname.replace(/^\//, '');
  if (!TEST_DATABASE.test(name) || REAL_DATA_SLUG.test(name)) {
    throw new Error(
      `review capture: refusing to touch database "${name}" — it must be "nk_e2e" or "nk_e2e_<slug>" ` +
        'and must not be named like a copy of real data.',
    );
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!APPROVED_TEST_HOSTS.has(host)) {
    throw new Error(
      `review capture: refusing to touch database on host "${host}" — only loopback or a test ` +
        `container (${[...APPROVED_TEST_HOSTS].join(', ')}) is allowed.`,
    );
  }

  const base = new URL(BASE);
  if (!LOOPBACK_HOSTS.has(base.hostname.replace(/^\[|\]$/g, '').toLowerCase())) {
    throw new Error(`review capture: refusing to capture "${BASE}" — the capture origin must be loopback.`);
  }

  return url;
}

const REVIEW_DB_URL = isolatedReviewDatabase();
const REVIEW_STARTED_AT = new Date();

/** `SELECT DATABASE()` must name the database the URL asked for. */
async function assertConnectedDatabase(prisma) {
  const expected = new URL(REVIEW_DB_URL).pathname.replace(/^\//, '');
  const rows = await prisma.$queryRawUnsafe('SELECT DATABASE() AS db');
  const actual = rows?.[0]?.db;
  if (actual !== expected) {
    throw new Error(
      `review capture: connected to database "${actual ?? '(unknown)'}" but "${expected}" was requested — refusing to write.`,
    );
  }
}
const ORDER_UUID = '14040061-46bd-42e1-b4f4-6f9b6863b526'; // NK-2026-000017, completed, codes delivered
const PRODUCT_SLUG = 'hbo-max-7-4k-4';
const REVIEW_EMAIL = 'review-capture@nong-kati.test';

/**
 * Make the run repeatable against the LOCAL isolated database.
 *
 * Checkout is a real order creation, and an unpaid order holds its units for
 * ~30 minutes. Running the set twice back-to-back therefore exhausted the
 * seeded stock and the second pass answered 409 — which is the shop behaving
 * correctly, not a capture bug. Each run expires the previous review orders and
 * tops the two seeded variants back up, so the set can be regenerated any time.
 * Only rows this script created (REVIEW_EMAIL) are touched.
 */
async function resetReviewData() {
  const prisma = new PrismaClient({ datasources: { db: { url: REVIEW_DB_URL } } });
  try {
    await assertConnectedDatabase(prisma);
    await prisma.order.updateMany({
      where: { customerEmail: REVIEW_EMAIL, status: 'pending_payment' },
      data: { status: 'expired' },
    });
    for (const variantId of CART.items.map((i) => i.variantId)) {
      await prisma.productVariant.updateMany({
        where: { id: variantId, stock: { lt: 5 } },
        data: { stock: 10 },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Prove the browser and this script are on the same database: the checkout the
 * capture just completed must be readable through the guarded connection. A
 * server still pointing at another database fails here instead of producing a
 * set of frames nobody can trace.
 */
async function proveServerWritesAreVisible(checkoutReached) {
  const prisma = new PrismaClient({ datasources: { db: { url: REVIEW_DB_URL } } });
  try {
    await assertConnectedDatabase(prisma);
    const order = await prisma.order.findFirst({
      where: { customerEmail: REVIEW_EMAIL, createdAt: { gte: REVIEW_STARTED_AT } },
      orderBy: { createdAt: 'desc' },
      select: { orderNumber: true, createdAt: true },
    });
    if (!order) {
      throw new Error(
        checkoutReached
          ? `review capture: the checkout completed in the browser is not visible in "${new URL(REVIEW_DB_URL).pathname.slice(1)}" — ` +
              'the server is writing to a different database, so the frames cannot be trusted.'
          : 'review capture: checkout never reached payment entry, so no review order was created. ' +
              'The shop blocked it (sold out / no payment channel); fix the fixture state before ' +
              'regenerating — no report was written.',
      );
    }
    return order;
  } finally {
    await prisma.$disconnect();
  }
}

// Seeded once, read from the isolated database (nk_e2e) so the cart shows real
// catalogue rows rather than invented prices.
const CART = {
  cartId: 'cmwx1damp000135mp83bx7lfk',
  sessionKey: 'review-capture-session',
  items: [
    {
      id: 'review-1',
      variantId: 'cmwx1dnnq0003rsd17iqytxd3',
      skuCode: '',
      productNameTh: 'HBO Max 7 วัน 4K',
      productNameEn: 'HBO Max 7 days 4K',
      productSlug: 'hbo-max-7-4k-4',
      variantLabel: '1 วัน',
      thumbnailUrl: null,
      denominationThb: 25,
      unitPriceThb: 25,
      vatAmountThb: 0,
      quantity: 1,
      lineTotalThb: 25,
      inStock: true,
      availableQuantity: 5,
      maxQuantity: 5,
    },
    {
      id: 'review-2',
      variantId: 'cmwx1dnr9000arsd1pkko9hth',
      skuCode: '',
      productNameTh: 'HBO Max 7 วัน 4K',
      productNameEn: 'HBO Max 7 days 4K',
      productSlug: 'hbo-max-7-4k-4',
      variantLabel: '7 วัน 4K (÷4)',
      thumbnailUrl: null,
      denominationThb: 89,
      unitPriceThb: 89,
      vatAmountThb: 0,
      quantity: 1,
      lineTotalThb: 89,
      inStock: true,
      availableQuantity: 5,
      maxQuantity: 5,
    },
  ],
  summary: { subtotalThb: 114, vatAmountThb: 0, totalAmountThb: 114, itemCount: 2, discountAmountThb: 0 },
  expiresAt: null,
};

/**
 * The shipped derivative list, read from the registry the page renders from.
 * Parsed rather than imported because this script is plain ESM outside the
 * bundler; a hand-copied list would drift the moment a derivative is renamed.
 */
const REGISTRY_FILES = ['src/lib/brandAssets.ts', 'src/lib/brandIllustrations.ts'];
const BRAND_ENTRIES = REGISTRY_FILES.flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(/path: '(\/brand\/[^']+)', bytes: (\d+)/g)].map((m) => ({
    path: m[1],
    bytes: Number(m[2]),
    // `/brand/decor-vol1-01-48.<hash>.avif` → `decor-vol1-01`
    asset: m[1].replace('/brand/', '').replace(/-\d+\.[a-f0-9]+\.(avif|webp)$/, ''),
  })),
);

/** Every approved asset id the two registries ship — the 20 the review covers. */
const APPROVED_IDS = [...new Set(BRAND_ENTRIES.map((e) => e.asset))];

/**
 * What counts as a placeholder — read by the page, matched against the DOM.
 *
 * A bare `emoji` regex over page text is noise here (Thai copy carries ✓ and ·),
 * and "any emoji anywhere" would flag decoration the shop means to show. These
 * are the exact things that have stood in for artwork or content on this
 * project, plus the generic markers a future regression would use:
 *
 *   · glyph stand-ins rendered as text where an image belongs (🎮 was on every
 *     product card before the artwork existed, 🖼/📷 are the same failure);
 *   · `src` that is empty, blank or points at a `placeholder` file;
 *   · `alt` carrying a TODO/unavailable/no-image marker;
 *   · an explicit `data-placeholder` attribute.
 *
 * Deliberately NOT flagged: `alt=""` (every approved illustration is decorative
 * and marked aria-hidden), `class="…placeholder:text-…"` (a Tailwind variant on
 * form fields) and text that merely contains a glyph next to real copy.
 */
const PLACEHOLDER_RULES = {
  // No glyph list. A stand-in is one grapheme in the astral pictographic planes
  // (U+1F000 and up, where colour emoji live) that is the element's entire text.
  // Everything that legitimately stands as a single symbol in this markup is
  // BMP typography — ▶ U+25B6 and ♫ U+266B in the hero badges, − U+2212 in the
  // quantity stepper, ✓/→ inside Thai copy — so it does not match. A stand-in
  // does not have to be remembered here: any emoji, including ones this project
  // has never used, lands in the flagged range.
  glyphMin: 0x1f000,
  glyphPattern: /\p{Extended_Pictographic}/u,
  altPattern: /todo|tbd|placeholder|coming soon|no image|image unavailable|lorem ipsum/i,
  srcPattern: /placeholder|todo|about:blank|^data:image\/svg\+xml,\s*$/i,
  textPattern: /^(todo|tbd|placeholder|lorem ipsum|image coming soon|no image)$/i,
};

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

const SURFACES = [
  { id: 'home', path: '/', fullPage: true, label: 'homepage / hero' },
  { id: 'listing', path: '/search', fullPage: true, label: 'product listing' },
  { id: 'detail', path: `/product/${PRODUCT_SLUG}`, fullPage: true, label: 'product detail' },
  { id: 'checkout', path: '/checkout', fullPage: true, label: 'checkout / payment entry' },
  { id: 'confirmation', path: `/orders/${ORDER_UUID}`, fullPage: true, label: 'order confirmation' },
];

mkdirSync(OUT, { recursive: true });
await resetReviewData();

const report = { base: BASE, generatedAt: new Date().toISOString(), captures: [], assets: [], aliases: {} };

function collect(page, bucket) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') bucket.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => bucket.pageErrors.push(String(err)));
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText ?? 'failed';
    const line = `${req.method()} ${req.url()} — ${failure}`;
    // A Next.js link prefetch aborted by the navigation that triggered it is
    // expected traffic, not an asset failure. Kept, separately, so the report
    // still shows it.
    if (failure.includes('ERR_ABORTED') && req.url().includes('_rsc=')) {
      bucket.abortedPrefetches.push(line);
      return;
    }
    bucket.failedRequests.push(line);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) bucket.badResponses.push(`${res.status()} ${res.url()}`);
  });
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
  // Scroll the whole page once, then return to the top.
  //
  // Sections are wrapped in reveal-on-scroll (`ScrollReveal`) and the artwork
  // below the fold is lazy. A full-page screenshot taken at scrollY = 0
  // therefore paints those sections EMPTY — the earlier review sheet shipped
  // blank bands for exactly this reason. Walking the viewport down fires every
  // IntersectionObserver and loads every deferred image before the shutter.
  await page.evaluate(async () => {
    const step = Math.round(window.innerHeight * 0.8);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 350));
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 450));
  });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
}

/** Everything the reviewer would otherwise verify by eye, measured. */
/**
 * Self-test hook: `NK_CAPTURE_PLANT=🎮` injects exactly that stand-in glyph into
 * each page before measurement, so the placeholder assertion can be shown to
 * fail. It is a no-op unless the variable is set, and it exists so the gate is
 * never taken on faith: run the harness with it once and expect `ok: false`.
 */
const PLANT = process.env.NK_CAPTURE_PLANT ?? '';

async function plantIfAsked(page) {
  if (!PLANT) return;
  await page.evaluate((text) => {
    const host = document.querySelector('main') ?? document.body;
    if (text === 'svg') {
      // The SVG class needs a real image slot to live in, otherwise it is just
      // another icon in the page chrome and the rule would be right to ignore it.
      let slot = [...document.querySelectorAll('.aspect-square, [class*="aspect-["]')].find(
        (el) => !el.closest('button, a[href], [role="button"]'),
      );
      if (!slot) {
        slot = document.createElement('div');
        slot.className = 'aspect-square';
        host.appendChild(slot);
      }
      slot.insertAdjacentHTML(
        'afterbegin',
        '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:48px;height:48px"><circle cx="12" cy="12" r="10" fill="#ccc"/></svg>',
      );
      return;
    }
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    span.style.cssText = 'position:absolute;left:-9999px;top:0';
    span.textContent = text;
    host.appendChild(span);
  }, PLANT);
}

async function measure(page, rules) {
  return page.evaluate((cfg) => {
    const imgs = [...document.querySelectorAll('img')];
    const brokenImgs = imgs
      .filter((img) => img.complete && img.naturalWidth === 0)
      .map((img) => ({ src: img.getAttribute('src'), alt: img.getAttribute('alt') }));

    const brandImgs = imgs
      .map((img) => {
        const src = img.currentSrc || img.src || '';
        // Ids are kebab-case (`decor-vol1-01`), so the width suffix is the only
        // reliable split point: take everything before `-<width>.<hash>.ext`.
        const m = /\/brand\/(.+?)-(\d+)\.[a-f0-9]+\.(avif|webp)/.exec(src);
        if (!m) return null;
        const rect = img.getBoundingClientRect();
        return {
          family: m[1],
          width: Number(m[2]),
          src: src.replace(location.origin, ''),
          renderedW: Math.round(rect.width * 10) / 10,
          renderedH: Math.round(rect.height * 10) / 10,
          decodedW: img.naturalWidth,
        };
      })
      .filter(Boolean);

    // ── Placeholders, asserted rather than inferred ────────────────────────
    // Every rule below reads the rendered DOM. `glyphs` only matches an element
    // whose whole text is the glyph (so a ✓ inside a sentence is untouched),
    // and `data-placeholder` is an exact attribute, not a class substring — a
    // Tailwind `placeholder:text-…` variant on an input cannot trip it.
    const placeholders = [];
    const describe = (el) => {
      const cls = typeof el.className === 'string' ? el.className.split(' ').slice(0, 2).join('.') : '';
      return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
    };

    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    const isStandInGlyph = (text) => {
      const graphemes = [...segmenter.segment(text)];
      if (graphemes.length !== 1) return false;
      const base = [...graphemes[0].segment][0];
      if (!base) return false;
      const cp = base.codePointAt(0);
      return cp >= cfg.glyphMin && cfg.glyphPattern.test(base);
    };

    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length > 0) continue;
      const text = (el.textContent ?? '').trim();
      if (!text) continue;
      if (isStandInGlyph(text)) {
        placeholders.push({ kind: 'glyph', detail: text, element: describe(el) });
      } else if (cfg.textPattern.test(text)) {
        placeholders.push({ kind: 'text', detail: text.slice(0, 60), element: describe(el) });
      }
    }

    for (const img of document.querySelectorAll('img')) {
      const src = (img.getAttribute('src') ?? '').trim();
      const alt = img.getAttribute('alt') ?? '';
      if (!src || cfg.srcPattern.test(src)) {
        placeholders.push({ kind: 'img-src', detail: src.slice(0, 80) || '(empty)', element: describe(img) });
      }
      if (cfg.altPattern.test(alt)) {
        placeholders.push({ kind: 'img-alt', detail: alt.slice(0, 80), element: describe(img) });
      }
    }

    // Inline SVG is only a lie when it sits where a raster belongs. The site's
    // own icons (lucide, ClayIcons mascot faces, nav marks) are intentional and
    // live in buttons/headings, so the rule is positional: an <svg> inside an
    // image slot — <figure>, <picture>, role=img, or one of the aspect-* boxes
    // that hold product/banner artwork — and not inside an interactive control.
    for (const svg of document.querySelectorAll('svg')) {
      const slot = svg.closest('figure, picture, [role="img"], .aspect-square, [class*="aspect-["]');
      if (!slot) continue;
      if (svg.closest('button, a[href], [role="button"], label')) continue;
      placeholders.push({ kind: 'svg', detail: describe(svg) + ' in ' + describe(slot), element: describe(svg) });
    }

    for (const el of document.querySelectorAll('[data-placeholder]')) {
      placeholders.push({
        kind: 'attribute',
        detail: String(el.getAttribute('data-placeholder')).slice(0, 60) || '(empty)',
        element: describe(el),
      });
    }

    const doc = document.documentElement;
    return {
      brandImgs,
      brokenImgs,
      placeholders,
      placeholderCount: placeholders.length,
      overflowX: doc.scrollWidth - doc.clientWidth,
      documentHeight: doc.scrollHeight,
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() ?? null,
    };
  }, rules);
}

async function checkBrandFiles(context) {
  const results = [];
  for (const entry of BRAND_ENTRIES) {
    const res = await context.request.get(`${BASE}${entry.path}`, { failOnStatusCode: false });
    const body = await res.body();
    results.push({
      asset: entry.asset,
      path: entry.path,
      status: res.status(),
      contentType: res.headers()['content-type'] ?? null,
      bytes: body.length,
      declaredBytes: entry.bytes,
      bytesMatch: body.length === entry.bytes,
    });
  }
  return results;
}

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: 'light',
    locale: 'th-TH',
  });
  await context.addInitScript(
    ({ cart }) => {
      localStorage.setItem(
        'nk_cookie_consent',
        JSON.stringify({
          version: '1.0',
          necessary: true,
          analytics: false,
          marketing: false,
          timestamp: '2026-11-26T00:00:00.000Z',
        }),
      );
      // The provider rejects a stored cart whose sessionKey does not match the
      // one in `nk_cart_session` (a foreign/expired session must not leak in),
      // so both keys are seeded together.
      localStorage.setItem('nk_cart_session', cart.sessionKey);
      localStorage.setItem('nk_cart:v2', JSON.stringify(cart));
    },
    { cart: CART },
  );

  report.assets = await checkBrandFiles(context);

  const page = await context.newPage();
  const bucket = { viewport: vp.name, captures: [] };

  for (const surface of SURFACES) {
    const entry = { surface: surface.id, label: surface.label, path: surface.path };
    page.removeAllListeners('console');
    page.removeAllListeners('pageerror');
    page.removeAllListeners('requestfailed');
    page.removeAllListeners('response');
    const noise = { consoleErrors: [], pageErrors: [], failedRequests: [], abortedPrefetches: [], badResponses: [] };
    collect(page, noise);

    const res = await page.goto(`${BASE}${surface.path}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    entry.status = res?.status() ?? null;
    await settle(page);

    if (surface.id === 'checkout') {
      // Step 1 is the contact form; the payment entry lives behind it. Fill it
      // with a local review identity and submit — this creates one pending
      // order in the isolated database, which is the same thing a customer does.
      const email = page.locator('input[type="email"]').first();
      await email.fill('review-capture@nong-kati.test');
      const tos = page.locator('input[type="checkbox"]').first();
      if (!(await tos.isChecked())) await tos.check();
      await page.getByRole('button', { name: 'ดำเนินการต่อ' }).click();
      await page
        .getByText(/โอนเงินผ่านธนาคาร|โอนเงินผ่านพร้อมเพย์|พร้อมเพย์|บัญชีธนาคาร/)
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 })
        .catch(() => {});
      await settle(page);
      entry.step = 2;
    }

    if (surface.id === 'home') {
      // The artwork itself must be decoded, not merely referenced.
      await page
        .locator('img[src*="/brand/hero-"]')
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 })
        .catch(() => {});
      await page.evaluate(async () => {
        const img = document.querySelector('img[src*="/brand/hero-"]');
        if (img && !img.complete) await new Promise((r) => (img.onload = r));
      });
    }

    await plantIfAsked(page);
    Object.assign(entry, await measure(page, PLACEHOLDER_RULES));
    Object.assign(entry, noise);

    // Two frames per surface, because one cannot be both:
    //   · `-viewport.png` — what the visitor sees on arrival, chrome included;
    //   · `-full.png` — the whole layout top to bottom, with the fixed
    //     header/taskbar hidden. A stitched full-page shot paints `position:
    //     fixed` chrome once at whatever scroll offset it happened to be in, so
    //     it lands mid-document and reads as an overlap that is not there.
    // The reveal walk leaves the page anywhere; pin it to the top so the frame
    // is what a visitor sees on arrival.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const topShot = `${OUT}/${vp.name}-${surface.id}-viewport.png`;
    await page.screenshot({ path: topShot, fullPage: false, animations: 'disabled' });
    entry.screenshotTop = topShot;

    let shot = topShot;
    if (surface.fullPage) {
      await page.addStyleTag({
        content: 'header, nav[data-mobile-taskbar] { display: none !important; }',
      });
      await page.waitForTimeout(150);
      shot = `${OUT}/${vp.name}-${surface.id}-full.png`;
      await page.screenshot({ path: shot, fullPage: true, animations: 'disabled' });
    }
    entry.screenshot = shot;
    bucket.captures.push(entry);
  }

  // Cart drawer: the storefront's cart is a drawer, not a page.
  {
    const entry = { surface: 'cart', label: 'cart drawer', path: '/', status: 200 };
    page.removeAllListeners('console');
    page.removeAllListeners('pageerror');
    page.removeAllListeners('requestfailed');
    page.removeAllListeners('response');
    const noise = { consoleErrors: [], pageErrors: [], failedRequests: [], abortedPrefetches: [], badResponses: [] };
    collect(page, noise);
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    await page.locator('[aria-label^="ตะกร้าสินค้า"]').first().click();
    await page.waitForTimeout(600);
    const dialogVisible = await page
      .locator('[role="dialog"]')
      .first()
      .isVisible()
      .catch(() => false);
    entry.drawerOpened = dialogVisible;
    await plantIfAsked(page);
    Object.assign(entry, await measure(page, PLACEHOLDER_RULES));
    Object.assign(entry, noise);
    const shot = `${OUT}/${vp.name}-cart-viewport.png`;
    await page.screenshot({ path: shot, fullPage: false, animations: 'disabled' });
    entry.screenshot = shot;
    entry.screenshotTop = shot;
    bucket.captures.push(entry);
  }

  report.captures.push(bucket);
  await context.close();
}

await browser.close();

// Same-database proof, before the report is written.
const checkoutReached = report.captures.some((b) =>
  b.captures.some((c) => c.surface === 'checkout' && c.step === 2),
);
const reviewOrder = await proveServerWritesAreVisible(checkoutReached);

// ── Integrity gate: the set is only useful if it is clean ────────────────────
const problems = [];
for (const bucket of report.captures) {
  for (const c of bucket.captures) {
    if (c.status !== 200) problems.push(`${bucket.viewport}/${c.surface}: HTTP ${c.status}`);
    if (c.overflowX > 1) problems.push(`${bucket.viewport}/${c.surface}: overflowX ${c.overflowX}px`);
    if (c.brokenImgs?.length) problems.push(`${bucket.viewport}/${c.surface}: ${c.brokenImgs.length} broken img`);
    if ((c.placeholderCount ?? 0) > 0) {
      const kinds = (c.placeholders ?? []).map((p) => p.kind).join(',');
      problems.push(`${bucket.viewport}/${c.surface}: ${c.placeholderCount} placeholder(s) [${kinds}]`);
    }
    if (c.consoleErrors?.length) problems.push(`${bucket.viewport}/${c.surface}: console ${c.consoleErrors.length}`);
    if (c.pageErrors?.length) problems.push(`${bucket.viewport}/${c.surface}: pageerror ${c.pageErrors.length}`);
    if (c.badResponses?.length) problems.push(`${bucket.viewport}/${c.surface}: ${c.badResponses.length} responses >=400`);
    if (c.failedRequests?.length) problems.push(`${bucket.viewport}/${c.surface}: ${c.failedRequests.length} failed requests`);
  }
}
const badAssets = report.assets.filter((a) => a.status !== 200 || !a.bytesMatch);
if (badAssets.length) problems.push(`${badAssets.length} brand derivatives do not resolve to their declared size`);
if (report.assets.length === 0) problems.push('no brand derivatives were found in the registry');

// ── Per-asset matrix: the 20 approved ids, by id ───────────────────────────
// One entry per approved asset, listing every shipped derivative's HTTP result
// and every captured frame where the image actually decoded into a non-zero
// box at each width. This is the difference between "no broken images" and
// "the artwork a reviewer approved is on the page".
report.assetMatrix = APPROVED_IDS.map((id) => {
  const derivatives = report.assets.filter((a) => a.asset === id);
  const frames = [];
  for (const bucket of report.captures) {
    for (const c of bucket.captures) {
      for (const img of c.brandImgs ?? []) {
        if (img.family !== id) continue;
        if (!(img.renderedW > 0 && img.renderedH > 0 && img.decodedW > 0)) continue;
        frames.push({
          viewport: bucket.viewport,
          surface: c.surface,
          renderedW: img.renderedW,
          renderedH: img.renderedH,
          decodedW: img.decodedW,
        });
      }
    }
  }
  const at = (viewport) => frames.filter((f) => f.viewport === viewport);
  return {
    id,
    derivatives: derivatives.length,
    derivativesOk:
      derivatives.length > 0 && derivatives.every((d) => d.status === 200 && d.bytesMatch),
    desktop: at('desktop').length > 0,
    mobile: at('mobile').length > 0,
    frames,
  };
});

const EXPECTED_ASSETS = 20;
if (report.assetMatrix.length !== EXPECTED_ASSETS) {
  problems.push(`registry covers ${report.assetMatrix.length} approved assets, expected ${EXPECTED_ASSETS}`);
}
for (const row of report.assetMatrix) {
  if (!row.derivativesOk) problems.push(`${row.id}: derivatives missing or not resolving to declared bytes`);
  if (!row.desktop) problems.push(`${row.id}: never renders at desktop width`);
  if (!row.mobile) problems.push(`${row.id}: never renders at mobile width`);
}

const homeCaptures = report.captures.flatMap((b) =>
  b.captures.filter((c) => c.surface === 'home').map((c) => ({ vp: b.viewport, ...c })),
);
report.families = {
  desktop: [...new Set(homeCaptures.find((c) => c.vp === 'desktop')?.brandImgs.map((i) => i.family) ?? [])],
  mobile: [...new Set(homeCaptures.find((c) => c.vp === 'mobile')?.brandImgs.map((i) => i.family) ?? [])],
};
// Placeholder tally, per frame and per width, so the report states the number
// instead of leaving a reader to infer it from a clean broken-image list.
report.placeholders = {
  total: report.captures.flatMap((b) => b.captures).reduce((n, c) => n + (c.placeholderCount ?? 0), 0),
  byViewport: Object.fromEntries(
    report.captures.map((b) => [
      b.viewport,
      b.captures.reduce((n, c) => n + (c.placeholderCount ?? 0), 0),
    ]),
  ),
  perFrame: report.captures.flatMap((b) =>
    b.captures.map((c) => ({ viewport: b.viewport, surface: c.surface, count: c.placeholderCount ?? 0 })),
  ),
};

report.problems = problems;
report.ok = problems.length === 0;

report.reviewDatabase = {
  database: new URL(REVIEW_DB_URL).pathname.replace(/^\//, ''),
  host: new URL(REVIEW_DB_URL).hostname,
  checkoutOrder: reviewOrder.orderNumber,
};

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      ok: report.ok,
      problems,
      assets: report.assetMatrix.length,
      derivatives: report.assets.length,
      placeholders: report.placeholders.total,
      renderedDesktop: report.assetMatrix.filter((r) => r.desktop).length,
      renderedMobile: report.assetMatrix.filter((r) => r.mobile).length,
    },
    null,
    2,
  ),
);
for (const bucket of report.captures) {
  for (const c of bucket.captures) {
    console.log(
      `${bucket.viewport}/${c.surface}: ${c.status} overflow=${c.overflowX} brand=${(c.brandImgs ?? []).length} broken=${(c.brokenImgs ?? []).length} console=${(c.consoleErrors ?? []).length} net=${(c.badResponses ?? []).length}`,
    );
  }
}
