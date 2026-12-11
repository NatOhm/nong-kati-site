#!/usr/bin/env node
/**
 * Admin 3.0 — Phase 06 verification (LOCAL ONLY).
 *
 * Proves the marketing, storefront, business-settings and staff workspaces
 * against the isolated local MariaDB, with synthetic rows only:
 *
 *   node docs/admin-3/tools/verify-phase06.mjs [baseUrl]
 *
 * It creates one synthetic promotion and one coupon, changes and restores the
 * announcement setting, then deletes every synthetic row. No production
 * access, no Plesk, no deployment, no customer data, no email.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.argv[2] ?? process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence', 'phase-06');

const SUPER = {
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};
const VIEWER = {
  email: process.env.NK_VIEWER_EMAIL ?? 'viewer@test.local',
  password: process.env.NK_VIEWER_PASSWORD ?? 'Admin3-Local-Viewer-01',
  secret: process.env.NK_VIEWER_SECRET ?? 'DD6CZTPWOMYIXI27NZQU3YMB24BFMJH5',
};

const CONSENT = { name: 'nk_cookie_consent', value: '1', domain: '127.0.0.1', path: '/' };
const HIDE_DEV_OVERLAY = 'nextjs-portal { display: none !important; }';
const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';
const PROMO_NAME = 'Phase 06 synthetic promotion';
const COUPON_CODE = 'NKP6VERIFY';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function signIn(page, account) {
  await page.goto(`${BASE}/management/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#admin-email', { timeout: 90_000 });
  await page.fill('#admin-email', account.email);
  await page.fill('#admin-password', account.password);
  await page.click('form button[type=submit]');
  await page.waitForSelector('#verify-code', { timeout: 60_000 });
  await page.fill('#verify-code', totp(account.secret));
  await page.click('form button[type=submit]');
  await page.waitForURL('**/management/dashboard', { timeout: 90_000 });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
}

async function goto(page, url, heading) {
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  if (heading) {
    await page
      .getByRole('heading', { name: heading, exact: true })
      .first()
      .waitFor({ timeout: 60_000 });
  }
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

await mkdir(OUT, { recursive: true });

let browser;
let superContext;
let viewerContext;
let api;
let createdIds = { promotion: null, coupon: null };
let originalAnnouncement = null;

try {
  browser = await chromium.launch();
  superContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await superContext.addCookies([CONSENT]);
  const page = await superContext.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page, SUPER);
  page.setDefaultNavigationTimeout(90_000);
  page.setDefaultTimeout(45_000);
  await page.addStyleTag({ content: HIDE_DEV_OVERLAY });

  /** Small JSON helper running inside the signed-in page. */
  api = async (method, url, body) => {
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
  };

  // Idempotent: remove rows a previous interrupted run may have left behind.
  const existingCoupons = await api('GET', '/api/v1/admin/coupons');
  for (const row of existingCoupons.body?.coupons ?? []) {
    if (row.code === COUPON_CODE) await api('DELETE', `/api/v1/admin/coupons/${row.id}`);
  }
  const existingPromotions = await api('GET', '/api/v1/admin/promotions');
  for (const row of existingPromotions.body?.promotions ?? []) {
    if (row.name === PROMO_NAME) await api('DELETE', `/api/v1/admin/promotions?id=${row.id}`);
  }

  // ── 1. Navigation compatibility (eight workspaces) ─────────────────────
  const navHrefs = await page.evaluate(() => {
    const nav = document.querySelector('aside nav[aria-label="เมนูแอดมิน"]');
    if (!nav) return [];
    return [...nav.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
  });
  const workspaceHrefs = [
    '/management/dashboard',
    '/management/orders',
    '/management/products',
    '/management/finance',
    '/management/customers',
    '/management/marketing',
    '/management/storefront',
    '/management/settings',
  ];
  check(
    'all eight workspaces are reachable from the sidebar',
    workspaceHrefs.every((href) => navHrefs.includes(href)),
    workspaceHrefs.filter((href) => !navHrefs.includes(href)).join(', ') || '8/8',
  );

  // ── 2. Marketing workspace ─────────────────────────────────────────────
  const promoCreate = await api('POST', '/api/v1/admin/promotions', {
    name: PROMO_NAME,
    description: 'Synthetic row for Phase 06 verification',
    scope: 'all',
    discountType: 'percent',
    discountValue: 15,
    minSpendThb: 100,
    startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  });
  check('a synthetic promotion can be created', promoCreate.status === 201, `${promoCreate.status}`);
  createdIds.promotion = promoCreate.body?.id ?? null;

  const couponCreate = await api('POST', '/api/v1/admin/coupons', {
    code: COUPON_CODE,
    description: 'Synthetic coupon for Phase 06 verification',
    discountType: 'amount',
    discountValue: 50,
    minSpendThb: 200,
    usageLimit: 10,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  });
  check('a synthetic coupon can be created', couponCreate.status === 201, `${couponCreate.status}`);
  createdIds.coupon = couponCreate.body?.id ?? null;

  await goto(page, '/management/marketing', 'การตลาด');
  const marketingText = await page.locator('main').innerText();
  check(
    'marketing explains automatic promotions versus coupons',
    marketingText.includes('โปรโมชันอัตโนมัติ กับ คูปอง ต่างกันอย่างไร') &&
      marketingText.includes('ไม่ต้องกรอกรหัส') &&
      marketingText.includes('พิมพ์รหัสตอนชำระเงิน'),
  );
  check(
    'promotion status, discount, conditions and period are shown',
    marketingText.includes(PROMO_NAME) &&
      marketingText.includes('15%') &&
      marketingText.includes('กำลังใช้') &&
      marketingText.includes('ขั้นต่ำ ฿100.00') &&
      marketingText.includes('ทั้งร้าน'),
    marketingText.replace(/\n/g, ' | ').slice(0, 200),
  );
  check(
    'coupon code, usage cap and validity are shown',
    marketingText.includes(COUPON_CODE) &&
      marketingText.includes('ใช้ได้') &&
      marketingText.includes('0 / 10 ครั้ง') &&
      marketingText.includes('฿200.00'),
  );
  check(
    'the page states the real stacking rules and who may edit',
    marketingText.includes('คูปองถูกหักหลังส่วนลดโปรโมชัน') &&
      marketingText.includes('ใครแก้ไขได้'),
  );
  check(
    'the page states that no new discount engine was added',
    marketingText.includes('ไม่มีเครื่องยนต์ส่วนลดใหม่'),
  );

  const marketingOverflow = await overflow(page);
  check('desktop marketing has no page overflow', marketingOverflow <= 0, `${marketingOverflow}px`);
  await page.screenshot({ path: path.join(OUT, 'marketing-1440.png'), fullPage: false });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.waitForTimeout(500);
  const marketingTabletOverflow = await overflow(page);
  await page.screenshot({ path: path.join(OUT, 'marketing-834.png'), fullPage: false });
  check('tablet marketing has no page overflow', marketingTabletOverflow <= 0, `${marketingTabletOverflow}px`);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ── 3. Storefront workspace ────────────────────────────────────────────
  await goto(page, '/management/storefront', 'จัดการหน้าร้าน');
  const storeText = await page.locator('main').innerText();
  check(
    'storefront shows the three approved groups',
    storeText.includes('แบนเนอร์และประกาศ') &&
      storeText.includes('หน้าตาร้านค้า') &&
      storeText.includes('เนื้อหาที่ลูกค้าเห็น'),
  );
  check(
    'every setting card explains controls, location and save/disable behaviour',
    storeText.includes('ควบคุมอะไร') &&
      storeText.includes('ลูกค้าเห็นที่ไหน') &&
      storeText.includes('เมื่อบันทึกหรือปิด'),
  );
  check(
    'announcement, carousel, promo banner, theme, frames, FAQ, badges and OG are listed',
    ['แถบประกาศหน้าเว็บ', 'แบนเนอร์หน้าแรก (Carousel)', 'แบนเนอร์โปรโมชัน', 'ธีมและแอนิเมชัน', 'กรอบรูปสินค้า', 'คำถามที่พบบ่อย (FAQ)', 'ป้ายความน่าเชื่อถือ', 'รูปแชร์ลิงก์ (OG)'].every(
      (label) => storeText.includes(label),
    ),
    storeText.replace(/\n/g, ' | ').slice(0, 200),
  );
  check(
    'each card links to the screen that already owns the save',
    (await page.getByRole('link', { name: /เปิดหน้าจอตั้งค่า/ }).count()) >= 8,
  );
  check(
    'the workspace states it does not redesign the storefront or use Living Hero',
    storeText.includes('ไม่แก้ไขหรือออกแบบหน้าร้านของลูกค้าใหม่') &&
      storeText.includes('ไม่เชื่อมต่อ Living Hero'),
  );

  const storeOverflow = await overflow(page);
  check('desktop storefront has no page overflow', storeOverflow <= 0, `${storeOverflow}px`);
  await page.screenshot({ path: path.join(OUT, 'storefront-1440.png'), fullPage: false });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.waitForTimeout(500);
  const storeTabletOverflow = await overflow(page);
  await page.screenshot({ path: path.join(OUT, 'storefront-834.png'), fullPage: false });
  check('tablet storefront has no page overflow', storeTabletOverflow <= 0, `${storeTabletOverflow}px`);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ── 4. Settings persistence, proved and restored ───────────────────────
  const initial = await api('GET', '/api/v1/admin/announcement');
  originalAnnouncement = initial.body;
  const testMessage = `Phase 06 verify ${Date.now()}`;
  const saved = await api('PUT', '/api/v1/admin/announcement', {
    message: testMessage,
    href: originalAnnouncement?.href ?? null,
    enabled: true,
  });
  const reread = await api('GET', '/api/v1/admin/announcement');
  check(
    'a settings change persists in the local database',
    saved.status === 200 && reread.body?.message === testMessage && reread.body?.enabled === true,
    `${saved.status} ${reread.body?.message}`,
  );
  await goto(page, '/management/storefront', 'จัดการหน้าร้าน');
  const storedMessageShown = (await page.locator('main').innerText()).includes(testMessage);
  check('the storefront workspace reflects the saved announcement', storedMessageShown);
  await api('PUT', '/api/v1/admin/announcement', {
    message: originalAnnouncement?.message ?? '',
    href: originalAnnouncement?.href ?? null,
    enabled: originalAnnouncement?.enabled ?? true,
  });
  const restored = await api('GET', '/api/v1/admin/announcement');
  check(
    'the original announcement is restored',
    restored.body?.message === (originalAnnouncement?.message ?? ''),
    restored.body?.message,
  );

  // ── 4b. Existing content editors still round-trip ───────────────────────
  for (const [path, label] of [
    ['/api/v1/admin/settings/faq', 'FAQ'],
    ['/api/v1/admin/settings/trust-badges', 'trust badges'],
    ['/api/v1/admin/settings/og-share', 'share card'],
    ['/api/v1/admin/settings/promo-banner', 'promo banner'],
    ['/api/v1/admin/settings/product-frames', 'product frames'],
    ['/api/v1/admin/settings/appearance', 'appearance'],
  ]) {
    const before = await api('GET', path);
    const write = await api('PUT', path, before.body ?? {});
    check(`${label} settings still save through the existing handler`, write.status === 200, `${write.status}`);
  }

  // ── 5. Business settings workspace ─────────────────────────────────────
  await goto(page, '/management/settings?tab=payment', 'ตั้งค่า');
  const settingsText = await page.locator('main').innerText();
  check(
    'settings separates everyday work from advanced/security work',
    settingsText.includes('งานประจำวัน') && settingsText.includes('ขั้นสูงและความปลอดภัย'),
  );
  check(
    'settings links to staff, audit, PDPA and the storefront workspaces',
    ['พนักงานและสิทธิ์', 'Audit Log', 'คำขอ PDPA', 'จัดการหน้าร้าน', 'การตลาด'].every((label) =>
      settingsText.includes(label),
    ),
  );
  check(
    'the deep link ?tab=payment opens the payment section',
    (await page.getByRole('region', { name: 'การชำระเงิน' }).count()) > 0,
  );
  const savePayment = page.getByRole('button', { name: /บันทึก · การชำระเงิน/ });
  await savePayment.click();
  const payDialog = page.getByRole('alertdialog');
  await payDialog.waitFor({ timeout: 15_000 });
  const payDialogText = await payDialog.innerText();
  check(
    'a payment change asks first and names the affected section',
    payDialogText.includes('การชำระเงิน') &&
      payDialogText.includes('หน้าชำระเงินและขั้นตอนตรวจสลิปของลูกค้า') &&
      payDialogText.includes('ยังไม่มีอะไรถูกบันทึกจนกว่าจะกดยืนยัน'),
    payDialogText.replace(/\n/g, ' | ').slice(0, 220),
  );
  await page.screenshot({ path: path.join(OUT, 'settings-confirm-1440.png'), fullPage: false });
  await payDialog.getByRole('button', { name: 'ยกเลิก' }).click();
  await page.waitForTimeout(400);

  await goto(page, '/management/settings?tab=security', 'ตั้งค่า');
  const securityRegion = page.getByRole('region', { name: 'ความปลอดภัย' });
  check('security settings remain available', (await securityRegion.count()) > 0);
  await page.screenshot({ path: path.join(OUT, 'settings-1440.png'), fullPage: false });

  // ── 6. Staff management and permissions ────────────────────────────────
  await goto(page, '/management/staff', 'พนักงานและสิทธิ์');
  const staffText = await page.locator('main').innerText();
  check(
    'the staff page explains all six roles',
    ['Super Admin', 'Catalogue Manager', 'Order Manager', 'Finance Viewer', 'Support Agent', 'Marketing Manager'].every(
      (role) => staffText.includes(role),
    ),
  );
  check(
    'the role guide distinguishes viewing from editing and sensitive actions',
    staffText.includes('“ดู” คือเปิดอ่านได้') &&
      staffText.includes('แก้ไขได้:') &&
      staffText.includes('สิทธิ์ที่ต้องยืนยัน:'),
  );

  const viewerRow = page.locator('tbody tr', { hasText: VIEWER.email }).first();
  await viewerRow.waitFor({ timeout: 30_000 });
  await viewerRow.getByRole('button', { name: 'สิทธิ์' }).click();
  const capDialog = page.getByRole('dialog');
  await capDialog.waitFor({ timeout: 15_000 });
  const capText = await capDialog.innerText();
  check(
    'one account shows accessible workspaces and its permitted actions',
    capText.includes('พื้นที่ที่เข้าได้') &&
      capText.includes('การเงิน') &&
      capText.includes('สิทธิ์การดู') &&
      capText.includes('สิทธิ์การแก้ไข') &&
      capText.includes('การกระทำที่ถูกจำกัดหรือต้องยืนยัน'),
    capText.replace(/\n/g, ' | ').slice(0, 220),
  );
  check(
    'the finance viewer is shown as read-only, not a modifier',
    capText.includes('ไม่มี — ดูอย่างเดียว'),
  );
  const staffSecretLeak = ['JBSWY3DP', SUPER.secret, VIEWER.secret].some((secret) =>
    staffText.includes(secret) || capText.includes(secret),
  );
  check('no TOTP secret is exposed on the staff page or dialog', !staffSecretLeak);
  await page.screenshot({ path: path.join(OUT, 'staff-capabilities-1440.png'), fullPage: false });
  await capDialog.getByRole('button', { name: 'ปิด', exact: true }).click();
  await page.waitForTimeout(300);

  // Role change asks first and changes nothing when cancelled.
  const roleSelect = viewerRow.locator('select').first();
  await roleSelect.selectOption('support_agent');
  const roleDialog = page.getByRole('alertdialog');
  await roleDialog.waitFor({ timeout: 15_000 });
  const roleText = await roleDialog.innerText();
  check(
    'a role change names the account, old role, new role and session effect',
    roleText.includes(VIEWER.email) &&
      roleText.includes('Finance Viewer') &&
      roleText.includes('Support Agent') &&
      roleText.includes('เซสชันที่เปิดอยู่ของผู้ใช้รายนี้ถูกเพิกถอน'),
    roleText.replace(/\n/g, ' | ').slice(0, 220),
  );
  await roleDialog.getByRole('button', { name: 'ยกเลิก' }).click();
  await page.waitForTimeout(400);
  const staffAfterCancel = await api('GET', '/api/v1/admin/staff');
  const viewerAfter = (staffAfterCancel.body?.items ?? []).find((row) => row.email === VIEWER.email);
  check(
    'cancelling leaves the role unchanged',
    viewerAfter?.role === 'finance_viewer',
    viewerAfter?.role,
  );
  await page.screenshot({ path: path.join(OUT, 'staff-1440.png'), fullPage: false });

  // Remove the synthetic rows from the signed-in page origin (a fresh
  // about:blank page cannot call the relative API cross-origin).
  const promoDelete = await api('DELETE', `/api/v1/admin/promotions?id=${createdIds.promotion}`);
  const couponDelete = await api('DELETE', `/api/v1/admin/coupons/${createdIds.coupon}`);
  check(
    'the synthetic promotion and coupon are removed',
    promoDelete.status === 200 && couponDelete.status === 200,
    `${promoDelete.status}/${couponDelete.status}`,
  );
  createdIds = { promotion: null, coupon: null };

  check('no page errors during the owner workflow', pageErrors.length === 0, pageErrors.join(' | '));

  // ── 7. Restricted role ─────────────────────────────────────────────────
  viewerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await viewerContext.addCookies([CONSENT]);
  const viewerPage = await viewerContext.newPage();
  const viewerErrors = [];
  viewerPage.on('pageerror', (error) => viewerErrors.push(String(error)));
  await signIn(viewerPage, VIEWER);
  viewerPage.setDefaultNavigationTimeout(90_000);
  viewerPage.setDefaultTimeout(45_000);

  const viewerApi = async (method, url, body) =>
    viewerPage.evaluate(
      async ({ method: m, url: u, body: b }) => {
        const res = await fetch(u, {
          method: m,
          credentials: 'include',
          ...(b === null ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
        });
        return res.status;
      },
      { method, url, body: body ?? null },
    );

  const viewerReads = await Promise.all([
    viewerApi('GET', '/api/v1/admin/promotions', null),
    viewerApi('GET', '/api/v1/admin/coupons', null),
    viewerApi('GET', '/api/v1/admin/settings/faq', null),
    viewerApi('GET', '/api/v1/admin/announcement', null),
  ]);
  check(
    'the finance viewer cannot read marketing or storefront settings',
    viewerReads.every((status) => status === 403),
    viewerReads.join(', '),
  );
  check(
    'the finance viewer cannot write storefront settings',
    (await viewerApi('PUT', '/api/v1/admin/announcement', { message: 'should not apply', enabled: true })) === 403,
  );

  await goto(viewerPage, '/management/marketing', 'การตลาด');
  const viewerMarketing = await viewerPage.locator('main').innerText();
  check(
    'a restricted role is told why the marketing data is unavailable',
    viewerMarketing.includes('บทบาทนี้ไม่มีสิทธิ์ดูโปรโมชัน') &&
      viewerMarketing.includes('บทบาทนี้ไม่มีสิทธิ์ดูคูปอง'),
    viewerMarketing.replace(/\n/g, ' | ').slice(0, 200),
  );

  await goto(viewerPage, '/management/storefront', 'จัดการหน้าร้าน');
  const viewerStore = await viewerPage.locator('main').innerText();
  check(
    'a restricted role is told why the storefront settings are unavailable',
    viewerStore.includes('อ่านการตั้งค่าบางส่วนไม่สำเร็จ') || viewerStore.includes('ไม่มีสิทธิ์อ่าน'),
  );
  check('restricted pages raise no page errors', viewerErrors.length === 0, viewerErrors.join(' | '));
} finally {
  try {
    if (browser && superContext) {
      const cleanupPage = await superContext.newPage();
      if (createdIds.promotion) {
        await cleanupPage.evaluate(async ({ base, id }) => {
          await fetch(`${base}/api/v1/admin/promotions?id=${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'include',
          });
        }, { base: BASE, id: createdIds.promotion });
      }
      if (createdIds.coupon) {
        await cleanupPage.evaluate(async ({ base, id }) => {
          await fetch(`${base}/api/v1/admin/coupons/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'include',
          });
        }, { base: BASE, id: createdIds.coupon });
      }
      await cleanupPage.close();
    }
  } catch {
    /* synthetic rows may already be gone */
  }
  if (superContext) await superContext.close().catch(() => undefined);
  if (viewerContext) await viewerContext.close().catch(() => undefined);
  if (browser) await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  for (const item of failed) console.log(`  FAILED: ${item.name} ${item.detail}`);
  process.exitCode = 1;
}
