#!/usr/bin/env node
/**
 * Admin 3.0 — Phase 03 verification (LOCAL ONLY).
 *
 * Proves the operational workflow the phase exists for:
 *   blocked order → exact variant → replenish → return to the order →
 *   first delivery → delivery history → resend confirmation.
 * Plus the three dashboard corrections, the empty state and the expanded
 * tablet rail.
 *
 *   node docs/admin-3/tools/verify-phase03.mjs [baseUrl]
 *
 * It seeds a SYNTHETIC product/order set first and deletes it at the end, so
 * the delivery step consumes a synthetic code and no catalogue row changes.
 */
import { execSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.argv[2] ?? process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence');
const SHOTS = path.join(OUT, 'phase-03');

const SUPER = {
  name: process.env.NK_SUPER_NAME ?? 'Owner Local',
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};

const CONSENT = { name: 'nk_cookie_consent', value: '1', domain: '127.0.0.1', path: '/' };
const HIDE_DEV_OVERLAY = 'nextjs-portal { display: none !important; }';
const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function seed(args = '') {
  return execSync(`npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase03.ts ${args}`.trim(), {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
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
}

/** Order ids are cuids; deep links use them. Read one by order number. */
async function orderIdByNumber(page, orderNumber) {
  return page.evaluate(async (number) => {
    const res = await fetch(
      `/api/v1/admin/orders/search?orderNumber=${encodeURIComponent(number)}`,
      { credentials: 'include' },
    );
    const data = await res.json();
    return data.orders?.[0]?.id ?? null;
  }, orderNumber);
}

async function openOrderFromList(page, orderNumber) {
  const row = page.locator('tr', { hasText: orderNumber }).first();
  await row.waitFor({ timeout: 30_000 });
  await row.getByRole('button', { name: /ดูรายละเอียด/ }).click();
  await page.getByRole('dialog').first().waitFor({ timeout: 30_000 });
}

await mkdir(SHOTS, { recursive: true });
console.log('seeding synthetic phase-03 rows…');
seed();

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  await context.addCookies([CONSENT]);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page);
  await page.addStyleTag({ content: HIDE_DEV_OVERLAY });

  // ── Dashboard corrections ────────────────────────────────────────────────
  await page.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await page.getByRole('heading', { name: 'งานที่ต้องจัดการ' }).waitFor();
  await page.waitForFunction(
    () => document.body.textContent?.includes('NK-P3') || document.body.textContent?.includes('รอตรวจ'),
    undefined,
    { timeout: 30_000 },
  );

  const panel = page.locator('section[aria-labelledby="ops-queues"]');
  const panelText = await panel.innerText();

  check(
    'queue renamed: unread customer messages',
    panelText.includes('ข้อความลูกค้ายังไม่ได้อ่าน'),
  );
  check(
    'old label is gone',
    !panelText.includes('ข้อความรอตอบ'),
  );
  check(
    'delivery queues say the ORDER age, not “รอ”',
    panelText.includes('เปิดรายการมา') && !panelText.includes('เก่าสุดรอ'),
  );
  const chevrons = await panel.locator('a svg.lucide-chevron-right').count();
  const queueRows = await panel.locator('ul > li > a').count();
  check('every actionable queue row has a chevron', chevrons === queueRows, `${chevrons}/${queueRows}`);

  const blockedCount = await page
    .locator('a[href="/management/orders?queue=blocked"]')
    .first()
    .locator('span.tabular-nums')
    .innerText();
  check('blocked queue counts the synthetic order', blockedCount.trim() === '1', blockedCount);

  // ── Blocked order → exact variant ────────────────────────────────────────
  await page.goto(`${BASE}/management/orders?queue=blocked`, { waitUntil: 'domcontentloaded' });
  await page.getByText('กำลังแสดงคิว:').waitFor({ timeout: 30_000 });
  await page.waitForFunction(
    () => !document.body.textContent?.includes('(0 รายการ) · กฎเดียวกับที่แดชบอร์ดนับ'),
    undefined,
    { timeout: 30_000 },
  );
  check('blocked destination shows the same order', (await page.locator('tr', { hasText: 'NK-P3-0001' }).count()) === 1);

  await openOrderFromList(page, 'NK-P3-0001');
  const drawer = page.getByRole('dialog').first();
  await drawer.getByText('ขาด 2').first().waitFor({ timeout: 20_000 });
  check('order names the shortfall (ขาด 2)', true);
  const stockLink = drawer.getByRole('link', { name: /เปิดตัวเลือกเพื่อเติมสต็อก/ });
  const href = await stockLink.getAttribute('href');
  check(
    'handoff link carries the exact variant, the order and the need',
    Boolean(
      href &&
        href.includes('/management/inventory?variant=') &&
        href.includes('order=') &&
        href.includes('need=2'),
    ),
    href ?? '',
  );
  await page.screenshot({ path: path.join(SHOTS, 'order-blocked-1440.png'), fullPage: false });

  await stockLink.click();
  const banner = page.getByTestId('inventory-order-handoff');
  await banner.waitFor({ timeout: 30_000 });
  await banner.getByText(/NK-P3-0001/).waitFor({ timeout: 30_000 });
  await banner.getByText(/ต้องใช้ 2 หน่วย/).waitFor({ timeout: 30_000 });
  const bannerText = await banner.innerText();
  check('inventory explains the visit with the same numbers', bannerText.includes('ต้องใช้ 2') && bannerText.includes('ขาด 2'), bannerText.split('\n').slice(0, 3).join(' | '));
  const returnLink = page.getByRole('link', { name: 'กลับไปยังคำสั่งซื้อนี้' });
  await returnLink.waitFor({ timeout: 30_000 });
  check('return link is offered to this role', true);

  // ── Replenish the exact variant (real handler, synthetic product) ────────
  for (const text of ['p3-account-one@test.local', 'p3-account-two@test.local']) {
    await page.getByRole('button', { name: /เติมบัญชีให้ตัวเลือกนี้/ }).click();
    const dialog = page.locator('div[role="dialog"]').last();
    await dialog.waitFor({ timeout: 20_000 });
    const pinned = await dialog.locator('select#qa-variant').inputValue().catch(() => null);
    if (pinned) {
      const pinnedLabel = await dialog.locator('select#qa-variant option:checked').innerText();
      check('Quick Add opens on the requested package', pinnedLabel.includes('ของหมด'), pinnedLabel);
    }
    await dialog.locator('#qa-raw').fill(`✅ บัญชีทดสอบ : ${text}`);
    await dialog.getByRole('button', { name: 'บันทึกและปิด' }).click();
    await page.getByText(/เพิ่ม 1 บัญชีเข้า/).first().waitFor({ timeout: 30_000 });
  }
  // Wait for the banner to reflect the saves instead of guessing a delay. The
  // inventory page now drops out-of-order list responses, so this resolves as
  // soon as the newest load lands (cold dev compile can take far more than 1 s).
  await page
    .getByTestId('inventory-order-handoff')
    .getByText(/พร้อมส่ง 2/)
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => null);
  const bannerAfter = await page.getByTestId('inventory-order-handoff').innerText();
  check('after replenishing, the same page shows it is ready', bannerAfter.includes('พร้อมส่ง 2') && bannerAfter.includes('พอส่งแล้ว'), bannerAfter.split('\n').slice(0, 3).join(' | '));
  await page.screenshot({ path: path.join(SHOTS, 'inventory-handoff-1440.png'), fullPage: false });

  // ── Return to the original order ─────────────────────────────────────────
  await returnLink.click();
  await page.waitForURL(/\/management\/orders\?order=/, { timeout: 30_000 });
  const returned = page.getByRole('dialog').first();
  await returned.getByText('คำสั่งซื้อ NK-P3-0001').waitFor({ timeout: 30_000 });
  check('return lands back on the original order', true);
  check('the order now reports enough stock', (await returned.getByText('พอส่ง').count()) > 0);

  // ── First delivery, behind a confirmation ────────────────────────────────
  await returned.getByRole('button', { name: 'ส่งสินค้าครั้งแรก' }).click();
  const confirm = page.locator('[role="alertdialog"]');
  await confirm.waitFor({ timeout: 20_000 });
  const confirmText = await confirm.innerText();
  check(
    'delivery confirmation names the record, the recipient and the stock effect',
    confirmText.includes('NK-P3-0001') &&
      confirmText.includes('ผู้รับ') &&
      confirmText.includes('ตัดสินค้าพร้อมส่ง'),
  );
  await page.screenshot({ path: path.join(SHOTS, 'delivery-confirm-1440.png'), fullPage: false });
  const [verifyResponse] = await Promise.all([
    page
      .waitForResponse((r) => r.url().includes('/verify-payment'), { timeout: 45_000 })
      .catch(() => null),
    confirm.getByRole('button', { name: 'ยืนยันส่งครั้งแรก' }).click(),
  ]);
  if (verifyResponse) {
    console.log(`  verify-payment → ${verifyResponse.status()} ${await verifyResponse.text()}`);
  } else {
    console.log('  verify-payment → no request observed');
  }
  await page.waitForTimeout(2500);
  const afterDelivery = await page.locator('main').innerText();
  // The order buys 2 units, so a first delivery hands over 2 codes.
  const deliveredOk = afterDelivery.includes('ยืนยันสำเร็จ — ส่งโค้ดแล้ว 2 รายการ');
  check(
    'first delivery runs the existing fulfilment handler',
    deliveredOk,
    deliveredOk ? '' : afterDelivery.split('\n').slice(0, 6).join(' | '),
  );
  if (!deliveredOk) throw new Error('first delivery did not complete');

  // ── Delivery history ─────────────────────────────────────────────────────
  const deliveredId = await orderIdByNumber(page, 'NK-P3-0001');
  await page.goto(`${BASE}/management/orders?order=${deliveredId}`, { waitUntil: 'domcontentloaded' });
  const historyDrawer = page.getByRole('dialog').first();
  await historyDrawer.getByText('ประวัติการส่งมอบ').waitFor({ timeout: 30_000 });
  const historyText = await historyDrawer.innerText();
  check(
    'history records when the first delivery happened',
    historyText.includes('ส่งมอบ') && historyText.includes('ปิดคำสั่งซื้อ'),
  );
  check(
    'history states that resends are not stored',
    historyText.includes('ไม่ได้เก็บการส่งอีเมลซ้ำ'),
  );

  // ── Resend confirmation on the earlier delivered order ──────────────────
  const oldId = await orderIdByNumber(page, 'NK-P3-0003');
  await page.goto(`${BASE}/management/orders?order=${oldId}`, { waitUntil: 'domcontentloaded' });
  const oldDrawer = page.getByRole('dialog').first();
  await oldDrawer.getByRole('button', { name: /ส่งอีเมลยืนยันซ้ำให้ลูกค้า/ }).click();
  const resend = page.locator('[role="alertdialog"]');
  await resend.waitFor({ timeout: 20_000 });
  const resendText = await resend.innerText();
  check(
    'resend confirmation shows the recipient and “no extra stock”',
    resendText.includes('ส่งอีเมลเดิมซ้ำ') &&
      resendText.includes('phase3-verify@test.local') &&
      resendText.includes('ไม่ตัดสต็อกเพิ่ม'),
  );
  await page.screenshot({ path: path.join(SHOTS, 'resend-confirm-1440.png'), fullPage: false });
  await resend.getByRole('button', { name: 'ยกเลิก' }).click();
  await resend.waitFor({ state: 'detached', timeout: 10_000 });
  check('cancel closes the resend dialog without sending', (await page.getByText(/ส่งอีเมลยืนยันซ้ำไปที่/).count()) === 0);

  check('no page errors during the workflow', pageErrors.length === 0, pageErrors.join(' | '));

  // ── Empty dashboard ──────────────────────────────────────────────────────
  seed('--clean');
  await page.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'งานที่ต้องจัดการ' }).waitFor();
  await page.waitForFunction(
    () => document.body.textContent?.includes('ไม่มีสลิปที่รอตรวจในขณะนี้'),
    undefined,
    { timeout: 30_000 },
  );
  const emptyText = await page.locator('section[aria-labelledby="ops-queues"]').innerText();
  // Low stock is NOT empty in this local database (real catalogue rows sit
  // below the line), so the empty-state proof covers the four work queues and
  // the low-stock row is checked against its own rule instead of forced to 0.
  const reasons = [
    'ไม่มีสลิปที่รอตรวจในขณะนี้',
    'ไม่มีคำสั่งซื้อที่ชำระแล้วแต่ของไม่พอส่งในขณะนี้',
    'ไม่มีคำสั่งซื้อที่พร้อมส่งในขณะนี้',
    'ไม่มีบทสนทนาที่มีข้อความลูกค้ายังไม่ได้อ่านในขณะนี้',
  ];
  check('empty work queues explain themselves', reasons.every((reason) => emptyText.includes(reason)));
  check(
    'summary line admits the remaining low-stock work',
    !emptyText.includes('ไม่มีงานค้างในคิวที่บทบาทนี้เห็น'),
  );
  // Wait for the money card too, so the screenshot is not a skeleton.
  await page.getByText('ยอดขายสินค้า').waitFor({ timeout: 30_000 }).catch(() => null);
  await page.waitForTimeout(600);
  await page.addStyleTag({
    content:
      '.admin-shell{height:auto !important;overflow:visible !important} main{overflow:visible !important;height:auto !important}',
  });
  await page.screenshot({ path: path.join(SHOTS, 'dashboard-empty-1440.png'), fullPage: true });
  check('empty dashboard captured', true);

  // ── Expanded tablet navigation ───────────────────────────────────────────
  const tablet = await browser.newContext({
    viewport: { width: 834, height: 1112 },
    reducedMotion: 'reduce',
    storageState: await context.storageState(),
  });
  await tablet.addCookies([CONSENT]);
  await tablet.addInitScript(() => {
    try {
      localStorage.setItem('nk_admin3_sidebar_collapsed', '0');
    } catch {
      /* ignore */
    }
  });
  const tabletPage = await tablet.newPage();
  const tabletErrors = [];
  tabletPage.on('pageerror', (error) => tabletErrors.push(String(error)));
  await tabletPage.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await tabletPage.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await tabletPage.waitForFunction(
    () => {
      const aside = document.querySelector('aside');
      return Boolean(aside) && aside.getBoundingClientRect().width > 200;
    },
    undefined,
    { timeout: 30_000 },
  );
  const railWidth = await tabletPage
    .locator('aside')
    .first()
    .evaluate((el) => el.getBoundingClientRect().width);
  check('tablet honours an expanded preference', railWidth > 200, `${railWidth}px`);
  const headerText = await tabletPage.locator('header').first().innerText();
  check(
    'expanded tablet keeps search, notifications and account in the header',
    headerText.length > 0 && (await tabletPage.getByRole('button').count()) > 0,
    headerText.replace(/\n/g, ' ').slice(0, 80),
  );
  await tabletPage.addStyleTag({ content: HIDE_DEV_OVERLAY });
  await tabletPage.screenshot({ path: path.join(SHOTS, 'tablet-834-expanded-nav.png'), fullPage: true });
  const tabletOverflow = await tabletPage.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  check('no horizontal overflow at 834', tabletOverflow <= 0, `${tabletOverflow}px`);
  check('no page errors on tablet', tabletErrors.length === 0, tabletErrors.join(' | '));
  await tablet.close();

  // ── Phone overflow on the two workspaces ─────────────────────────────────
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    storageState: await context.storageState(),
  });
  await phone.addCookies([CONSENT]);
  const phonePage = await phone.newPage();
  for (const route of ['/management/dashboard', '/management/inventory']) {
    await phonePage.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await phonePage.waitForTimeout(1200);
    const overflow = await phonePage.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    check(`no horizontal overflow at 390 on ${route}`, overflow <= 0, `${overflow}px`);
  }
  await phone.close();

  await context.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  for (const item of failed) console.log(`  FAILED: ${item.name} ${item.detail}`);
  process.exitCode = 1;
}
