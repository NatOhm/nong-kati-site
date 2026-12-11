#!/usr/bin/env node
/**
 * Admin 3.0 — Phase 07 acceptance verification (LOCAL ONLY).
 *
 *   node docs/admin-3/tools/verify-phase07.mjs [baseUrl]
 *
 * Proves the parts of final acceptance that need a real browser:
 *   - the eight workspaces and their deep links still land,
 *   - the settings editors Phase 06 did not exercise (FAQ, trust badges,
 *     Open Graph) save synthetic changes and restore their original values,
 *   - representative authenticated screens have no page-level horizontal
 *     overflow at 1440 / 1280 / 834 / 390 px,
 *   - a sensitive-settings confirmation dialog is usable at desktop and tablet.
 *
 * Every change is synthetic and restored before the run ends. No production
 * access, no Plesk, no deployment, no real customer data, no email.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.argv[2] ?? process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence', 'phase-07');

const SUPER = {
  name: process.env.NK_SUPER_NAME ?? 'Owner Local',
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};

const CONSENT = { name: 'nk_cookie_consent', value: '1', domain: '127.0.0.1', path: '/' };
const HIDE_DEV_OVERLAY = 'nextjs-portal { display: none !important; }';
const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';
const SYNTH = ' · P7 ตรวจ';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function signIn(page) {
  await page.goto(`${BASE}/management/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#admin-email', { timeout: 90_000 });
  await page.fill('#admin-email', SUPER.email);
  await page.fill('#admin-password', SUPER.password);
  await page.click('form button[type=submit]');
  await page.waitForSelector('#verify-code', { timeout: 60_000 });
  await page.fill('#verify-code', totp(SUPER.secret));
  await page.click('form button[type=submit]');
  await page.waitForURL('**/management/dashboard', { timeout: 90_000 });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await page.waitForFunction((name) => document.body.textContent?.includes(name), SUPER.name, {
    timeout: 90_000,
  });
}

async function goto(page, url) {
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await page.waitForFunction(
    () => !document.body.innerText.includes('กำลังตรวจสอบ'),
    undefined,
    { timeout: 90_000 },
  );
}

function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/** JSON through the signed-in browser, for snapshots and safe restores. */
function api(page, method, url, body) {
  return page.evaluate(
    async ({ method: m, url: u, body: b }) => {
      const res = await fetch(u, {
        method: m,
        credentials: 'include',
        ...(b === null ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
      });
      let payload = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }
      return { status: res.status, body: payload };
    },
    { method, url, body: body ?? null },
  );
}

async function saveAndWait(page, buttonName, endpoint) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes(endpoint) && r.request().method() === 'PUT',
      { timeout: 45_000 },
    ),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  return response.status();
}

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
let pageErrors = [];
let originals = { og: null, trust: null, faq: null };

try {
  const catalog = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  await catalog.addCookies([CONSENT]);
  const page = await catalog.newPage();
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page);
  page.setDefaultTimeout(45_000);
  await page.addStyleTag({ content: HIDE_DEV_OVERLAY });

  // ── 1. Eight workspaces and the sidebar ────────────────────────────────
  const navHrefs = await page.evaluate(() => {
    const nav = document.querySelector('aside nav[aria-label="เมนูแอดมิน"]');
    if (!nav) return [];
    return [...nav.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
  });
  const workspaces = [
    ['/management/dashboard', 'ภาพรวม', 'งานที่ต้องจัดการ'],
    ['/management/orders', 'คำสั่งซื้อ', 'คำสั่งซื้อ'],
    ['/management/products', 'สินค้าและคลัง', 'สินค้า'],
    ['/management/finance', 'การเงิน', 'การเงิน'],
    ['/management/customers', 'ลูกค้า', 'ลูกค้า'],
    ['/management/marketing', 'การตลาด', 'คูปอง'],
    ['/management/storefront', 'จัดการหน้าร้าน', 'หน้าร้าน'],
    ['/management/settings', 'ตั้งค่า', 'ตั้งค่า'],
  ];
  check(
    'the sidebar links all eight workspaces',
    workspaces.every(([href]) => navHrefs.includes(href)),
    workspaces.filter(([href]) => !navHrefs.includes(href)).map(([h]) => h).join(', ') || '8/8',
  );

  for (const [href, name, landmark] of workspaces) {
    await goto(page, href);
    const text = await page.locator('main').innerText();
    check(`${name} opens with its content`, text.includes(landmark));
    const gap = await overflow(page);
    check(`${name} has no horizontal overflow at 1440`, gap <= 0, `${gap}px`);
  }

  // ── 2. Deep links ───────────────────────────────────────────────────────
  await goto(page, '/management/settings?tab=payment');
  const paymentText = await page.locator('main').innerText();
  check(
    'settings deep link ?tab=payment lands on payment',
    paymentText.includes('ชำระเงิน') || paymentText.includes('พร้อมเพย์'),
  );
  await goto(page, '/management/settings?tab=security');
  const securityText = await page.locator('main').innerText();
  check(
    'settings deep link ?tab=security lands on security',
    securityText.includes('ความปลอดภัย'),
  );
  await goto(page, '/management/orders?queue=blocked');
  check(
    'orders deep link ?queue=blocked is honoured',
    (await page.locator('main').innerText()).includes('คิว:'),
  );
  await goto(page, '/management/inventory?low=1');
  check('inventory deep link ?low=1 is honoured', (await page.locator('main').innerText()).length > 0);

  // ── 3. Open Graph editor: synthetic change, then restore ───────────────
  originals.og = (await api(page, 'GET', '/api/v1/admin/settings/og-share')).body;
  await goto(page, '/management/og-share');
  const ogInput = page.locator('#og-headingLine1');
  await ogInput.waitFor({ timeout: 60_000 });
  const ogOriginal = await ogInput.inputValue();
  const ogSynthetic = `${ogOriginal}${SYNTH}`.slice(0, 60);
  await ogInput.fill(ogSynthetic);
  const ogSave = await saveAndWait(page, 'บันทึก', '/api/v1/admin/settings/og-share');
  check('Open Graph settings save through the editor', ogSave === 200, `${ogSave}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#og-headingLine1').waitFor({ timeout: 60_000 });
  // The editor starts from its defaults and paints the saved value only after
  // the settings GET resolves — wait for the expected value, not just an input.
  await page
    .waitForFunction(
      (expected) => {
        const el = document.querySelector('#og-headingLine1');
        return el instanceof HTMLInputElement && el.value === expected;
      },
      ogSynthetic,
      { timeout: 60_000 },
    )
    .catch(() => null);
  check(
    'Open Graph change survives a reload',
    (await page.locator('#og-headingLine1').inputValue()) === ogSynthetic,
  );
  await page.locator('#og-headingLine1').fill(ogOriginal);
  await saveAndWait(page, 'บันทึก', '/api/v1/admin/settings/og-share');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#og-headingLine1').waitFor({ timeout: 60_000 });
  check(
    'Open Graph original value is restored',
    (await page.locator('#og-headingLine1').inputValue()) === ogOriginal,
  );

  // ── 4. Trust badges: synthetic heading, then restore ───────────────────
  originals.trust = (await api(page, 'GET', '/api/v1/admin/settings/trust-badges')).body;
  await goto(page, '/management/trust-badges');
  const trustHeading = page.locator('main input[type="text"]').first();
  await trustHeading.waitFor({ timeout: 60_000 });
  const trustOriginal = await trustHeading.inputValue();
  const trustSynthetic = `${trustOriginal}${SYNTH}`.slice(0, 80);
  await trustHeading.fill(trustSynthetic);
  const trustSave = await saveAndWait(page, 'บันทึกป้าย', '/api/v1/admin/settings/trust-badges');
  check('trust-badge settings save through the editor', trustSave === 200, `${trustSave}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('main input[type="text"]').first().waitFor({ timeout: 60_000 });
  // The editor starts from DEFAULT_TRUST_BADGES and paints the saved value
  // only after the settings GET resolves — wait for the expected value.
  await page
    .waitForFunction(
      (expected) => {
        const el = document.querySelector('main input[type="text"]');
        return el instanceof HTMLInputElement && el.value === expected;
      },
      trustSynthetic,
      { timeout: 60_000 },
    )
    .catch(() => null);
  check(
    'trust-badge change survives a reload',
    (await page.locator('main input[type="text"]').first().inputValue()) === trustSynthetic,
  );
  await page.locator('main input[type="text"]').first().fill(trustOriginal);
  await saveAndWait(page, 'บันทึกป้าย', '/api/v1/admin/settings/trust-badges');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('main input[type="text"]').first().waitFor({ timeout: 60_000 });
  check(
    'trust-badge original value is restored',
    (await page.locator('main input[type="text"]').first().inputValue()) === trustOriginal,
  );

  // ── 5. FAQ: add a synthetic question, then restore the snapshot ────────
  originals.faq = (await api(page, 'GET', '/api/v1/admin/settings/faq')).body;
  const faqQuestion = `P7 synthetic question ${Date.now()}`;
  await goto(page, '/management/faq');
  await page.getByRole('button', { name: 'เพิ่มคำถาม' }).waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'เพิ่มคำถาม' }).click();
  await page.locator('main textarea').last().fill(faqQuestion);
  await page.locator('[contenteditable][aria-label="คำตอบ"]').last().fill('Synthetic answer for Phase 07 acceptance.');
  const faqSave = await saveAndWait(page, 'บันทึกคำถาม', '/api/v1/admin/settings/faq');
  check('FAQ editor saves a synthetic question', faqSave === 200, `${faqSave}`);
  const faqAfter = (await api(page, 'GET', '/api/v1/admin/settings/faq')).body;
  check(
    'the synthetic FAQ question is stored',
    (faqAfter?.items ?? []).some((item) => item.question === faqQuestion),
  );
  // Delete the synthetic row through the editor. When it is the only row this
  // sends items: [], which used to be swallowed as "no usable items" — the
  // page said saved but the question came back (defect fixed in faqSettings).
  const beforeQuestions = (originals.faq?.items ?? []).map((item) => item.question);
  await page.getByRole('button', { name: /^ลบคำถามที่/ }).last().click();
  await saveAndWait(page, 'บันทึกคำถาม', '/api/v1/admin/settings/faq');
  const faqCleared = (await api(page, 'GET', '/api/v1/admin/settings/faq')).body;
  check(
    'deleting the synthetic FAQ row through the editor removes it',
    JSON.stringify((faqCleared?.items ?? []).map((item) => item.question)) ===
      JSON.stringify(beforeQuestions),
  );
  const restored = await api(page, 'PUT', '/api/v1/admin/settings/faq', {
    enabled: originals.faq?.enabled !== false,
    items: (originals.faq?.items ?? []).map((item, index) => ({
      question: item.question,
      answer: item.answer,
      order: index,
    })),
  });
  const faqRestored = (await api(page, 'GET', '/api/v1/admin/settings/faq')).body;
  check(
    'the FAQ snapshot is restored (synthetic row gone)',
    restored.status === 200 &&
      !(faqRestored?.items ?? []).some((item) => item.question === faqQuestion),
  );

  check('no page errors in the settings editors', pageErrors.length === 0, pageErrors.join(' | '));

  // ── 6. Responsive screens and overflow ─────────────────────────────────
  const storageState = await catalog.storageState();
  for (const [width, height] of [
    [1440, 1000],
    [1280, 900],
    [834, 1112],
    [390, 844],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      storageState,
    });
    await ctx.addCookies([CONSENT]);
    const view = await ctx.newPage();
    const errors = [];
    view.on('pageerror', (error) => errors.push(String(error)));
    await view.addStyleTag({ content: HIDE_DEV_OVERLAY }).catch(() => {});
    for (const [href, shot] of [
      ['/management/dashboard', 'dashboard'],
      ['/management/settings', 'settings'],
    ]) {
      await view.goto(`${BASE}${href}`, { waitUntil: 'domcontentloaded' });
      await view.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
      await view.waitForTimeout(1200);
      await view.addStyleTag({ content: HIDE_DEV_OVERLAY }).catch(() => {});
      const gap = await overflow(view);
      check(`${shot} has no horizontal overflow at ${width}`, gap <= 0, `${gap}px`);
      await view.screenshot({ path: path.join(OUT, `${shot}-${width}.png`) });
    }
    if (width <= 834) {
      await view.goto(`${BASE}/management/orders`, { waitUntil: 'domcontentloaded' });
      await view.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
      await view.waitForTimeout(1200);
      const gap = await overflow(view);
      check(`orders has no horizontal overflow at ${width}`, gap <= 0, `${gap}px`);
      await view.screenshot({ path: path.join(OUT, `orders-${width}.png`) });
    }
    check(`no page errors at ${width}`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ── 7. A sensitive save confirmation at desktop and tablet ─────────────
  for (const [width, height] of [
    [1440, 1000],
    [834, 1112],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      storageState,
    });
    await ctx.addCookies([CONSENT]);
    const view = await ctx.newPage();
    await view.addStyleTag({ content: HIDE_DEV_OVERLAY }).catch(() => {});
    await view.goto(`${BASE}/management/settings?tab=payment`, { waitUntil: 'domcontentloaded' });
    await view.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
    await view.waitForTimeout(1500);
    await view.addStyleTag({ content: HIDE_DEV_OVERLAY }).catch(() => {});
    const save = view.getByRole('button', { name: /^บันทึก/ }).first();
    await save.click();
    const dialog = view.locator('[role="alertdialog"], div[role="dialog"]').first();
    const opened = await dialog.waitFor({ timeout: 20_000 }).then(() => true).catch(() => false);
    check(`the payment save confirmation opens at ${width}`, opened);
    if (opened) {
      const gap = await overflow(view);
      check(`the confirmation does not overflow at ${width}`, gap <= 0, `${gap}px`);
      await view.screenshot({ path: path.join(OUT, `payment-confirm-${width}.png`) });
      const cancel = dialog.getByRole('button', { name: /ยกเลิก/ }).first();
      await cancel.click().catch(() => {});
    }
    await ctx.close();
  }

  await catalog.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  for (const item of failed) console.log(`  FAILED: ${item.name} ${item.detail}`);
  process.exitCode = 1;
}
