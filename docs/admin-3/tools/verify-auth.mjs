/**
 * Admin 3.0 Phase 01.1 — authenticated local verification.
 *
 * Drives the real login form (email + password + TOTP), then checks the shell,
 * navigation, deep links, permission-aware navigation, server-side refusals,
 * logout and storefront isolation. Synthetic local accounts only.
 *
 * Run from the worktree with the dev server up:
 *   node docs/admin-3/tools/verify-auth.mjs
 *
 * Accounts come from scripts/create-admin.ts against the isolated MariaDB
 * container; the TOTP secrets are passed in through the environment.
 */

import { createHmac } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from '@playwright/test';

const BASE = process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.resolve('docs/admin-3/evidence/auth');

const SUPER = {
  name: 'Owner Local',
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};
const VIEWER = {
  name: 'Viewer Local',
  email: process.env.NK_VIEWER_EMAIL ?? 'viewer@test.local',
  password: process.env.NK_VIEWER_PASSWORD ?? 'Admin3-Local-Viewer-01',
  secret: process.env.NK_VIEWER_SECRET ?? 'DD6CZTPWOMYIXI27NZQU3YMB24BFMJH5',
};

const results = [];
function check(id, ok, detail) {
  results.push({ id, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} — ${detail}`);
}

// ─── TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ────────────────────────────
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of input.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    const idx = ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function totp(secret, at = Date.now()) {
  const counter = Math.floor(at / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const mac = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

// ─── Helpers ───────────────────────────────────────────────────────────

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
  // The rail waits for /me; the signed-in name proves it resolved.
  await page.waitForFunction(
    (name) => document.body.textContent.includes(name),
    account.name,
    { timeout: 90_000 },
  );
  await waitForShell(page);
}

/** The shell only paints after the client auth check finishes. */
async function waitForShell(page) {
  // Attached, not visible: below md the rail is `hidden` and the drawer owns
  // the same nav, so a phone viewport must not block on visibility.
  await page.waitForSelector('aside nav[aria-label="เมนูแอดมิน"]', {
    state: 'attached',
    timeout: 90_000,
  });
  await page.waitForFunction(
    () => !document.body.innerText.includes('กำลังตรวจสอบ'),
    undefined,
    { timeout: 90_000 },
  );
}

async function gotoAdmin(page, href, name) {
  await page.goto(`${BASE}${href}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('aside nav[aria-label="เมนูแอดมิน"]', { state: 'attached', timeout: 90_000 });
  if (name) {
    await page.waitForFunction((n) => document.body.textContent.includes(n), name, {
      timeout: 90_000,
    });
  }
  await waitForShell(page);
  await page.waitForTimeout(1200);
}

async function workspaceLabels(page) {
  const links = page.locator('aside nav[aria-label="เมนูแอดมิน"] > ul > li > div > a');
  const count = await links.count();
  const labels = [];
  for (let i = 0; i < count; i++) labels.push((await links.nth(i).innerText()).trim());
  return labels;
}

async function shot(page, name) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
}

/** Next.js dev overlay badge sits bottom-left; hide it so evidence is clean. */
const HIDE_DEV_OVERLAY = `
  (() => {
    const add = () => {
      if (!document.documentElement) return;
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal{display:none !important} [data-next-badge]{display:none !important}';
      document.documentElement.appendChild(style);
    };
    if (document.documentElement) add();
    else document.addEventListener('DOMContentLoaded', add, { once: true });
  })();
`;

async function bodyText(page, limit = 160) {
  const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  return text.slice(0, limit);
}

async function apiStatus(page, url) {
  return page.evaluate(async (target) => {
    const res = await fetch(target, { credentials: 'same-origin' });
    return res.status;
  }, url);
}

// ─── Main ──────────────────────────────────────────────────────────────

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const errors = [];

try {
  // ===== 1. Authorized administrator =================================
  const superCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await superCtx.addInitScript(HIDE_DEV_OVERLAY);
  const superPage = await superCtx.newPage();
  superPage.on('pageerror', (e) => errors.push(`super/pageerror: ${e.message}`));

  await signIn(superPage, SUPER);
  check(
    'auth-super-admin',
    new URL(superPage.url()).pathname === '/management/dashboard',
    `landed on ${new URL(superPage.url()).pathname}`,
  );

  const hasAdminScope = (await superPage.locator('[data-admin]').count()) === 1;
  check('shell-admin-scope', hasAdminScope, 'one [data-admin] scope wraps the page');

  const superLabels = await workspaceLabels(superPage);
  check(
    'shell-eight-workspaces',
    superLabels.length === 8,
    `rail shows ${superLabels.length}: ${superLabels.join(' | ')}`,
  );

  // Breadcrumb from the workspace model, not the page.
  const crumb = (await superPage.locator('nav[aria-label="เส้นทาง"]').innerText())
    .replace(/\s+/g, ' ')
    .trim();
  check(
    'breadcrumb-dashboard',
    crumb.includes('แดชบอร์ด'),
    `trail "${crumb}" — workspace crumb ${crumb.includes('ภาพรวม') ? 'present' : 'absent'}`,
  );

  // Support notification: the bell count comes from the unread endpoint.
  const unread = await apiStatus(superPage, '/api/v1/admin/tickets/unread');
  const bellLabel = await superPage
    .locator('a[aria-label^="ข้อความลูกค้า"]')
    .getAttribute('aria-label');
  check(
    'support-notification',
    unread === 200 && Boolean(bellLabel),
    `/tickets/unread → ${unread}; bell "${bellLabel}"`,
  );

  // ===== 2. Existing pages inside the new shell ======================
  const pages = [
    ['orders', '/management/orders'],
    ['products', '/management/products'],
    ['finance-reports', '/management/reports'],
    ['customers', '/management/customers'],
    ['settings', '/management/settings'],
  ];
  for (const [name, href] of pages) {
    await gotoAdmin(superPage, href, SUPER.name);
    const inShell = (await superPage.locator('aside nav[aria-label="เมนูแอดมิน"]').count()) === 1;
    const text = await bodyText(superPage);
    const denied = /ไม่มีสิทธิ์|403|Forbidden/i.test(text.slice(0, 120));
    check(
      `page-${name}`,
      inShell && !denied,
      `${href} → shell ${inShell}, first text "${text.slice(0, 70)}"`,
    );
    if (name === 'orders' || name === 'products') await shot(superPage, `super-${name}-1440`);
  }

  // ===== 3. Navigation clicks between workspaces =====================
  await gotoAdmin(superPage, '/management/dashboard', SUPER.name);
  await superPage
    .locator('aside nav[aria-label="เมนูแอดมิน"] a[href="/management/orders"]')
    .first()
    .click();
  await superPage.waitForURL('**/management/orders', { timeout: 30_000 });
  check('click-navigation', true, 'rail link opened /management/orders');

  // Deep link typed directly, same session.
  await gotoAdmin(superPage, '/management/reports/slow-stock', SUPER.name);
  const deepOk = new URL(superPage.url()).pathname === '/management/reports/slow-stock';
  const deepCrumb = (await superPage.locator('nav[aria-label="เส้นทาง"]').innerText())
    .replace(/\s+/g, ' ')
    .trim();
  check(
    'deep-link',
    deepOk && deepCrumb.includes('สินค้าค้างสต๊อก'),
    `${new URL(superPage.url()).pathname}, trail "${deepCrumb}"`,
  );

  // Server-side authorization for an endpoint only super_admin may call.
  const staffStatus = await apiStatus(superPage, '/api/v1/admin/staff');
  check(
    'server-allow-super-admin',
    staffStatus === 200 || staffStatus === 204,
    `/api/v1/admin/staff → ${staffStatus}`,
  );

  // ===== 4. Screenshots at the four widths ===========================
  await gotoAdmin(superPage, '/management/dashboard', SUPER.name);
  for (const [w, h, label] of [
    [1280, 900, '1280'],
    [1440, 900, '1440'],
    [834, 1000, '834'],
    [390, 844, '390'],
  ]) {
    await superPage.setViewportSize({ width: w, height: h });
    await superPage.waitForTimeout(800);
    await shot(superPage, `super-dashboard-${label}`);
  }

  // Phone drawer opens from the top bar.
  await superPage.setViewportSize({ width: 390, height: 844 });
  await superPage.locator('button[aria-label="เปิดเมนู"]').click();
  await superPage.waitForTimeout(700);
  const drawerVisible = await superPage.locator('div[role="dialog"][aria-modal="true"]').isVisible();
  check('phone-drawer', drawerVisible, 'menu button opens the drawer at 390 px');
  await shot(superPage, 'super-drawer-390');
  await superPage.keyboard.press('Escape');
  await superPage.setViewportSize({ width: 1440, height: 900 });

  // A real page interior at phone width (products has seeded rows).
  await superPage.setViewportSize({ width: 390, height: 844 });
  await gotoAdmin(superPage, '/management/products', SUPER.name);
  await shot(superPage, 'super-products-390');
  await superPage.setViewportSize({ width: 1440, height: 900 });

  // ===== 5. Restricted role ==========================================
  const viewerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await viewerCtx.addInitScript(HIDE_DEV_OVERLAY);
  const viewerPage = await viewerCtx.newPage();
  viewerPage.on('pageerror', (e) => errors.push(`viewer/pageerror: ${e.message}`));

  await signIn(viewerPage, VIEWER);
  check(
    'auth-restricted-role',
    new URL(viewerPage.url()).pathname === '/management/dashboard',
    `finance_viewer landed on ${new URL(viewerPage.url()).pathname}`,
  );

  const viewerLabels = await workspaceLabels(viewerPage);
  const expected = ['ภาพรวม', 'คำสั่งซื้อ', 'การเงิน'];
  check(
    'permission-aware-nav',
    viewerLabels.length === 3 && expected.every((l) => viewerLabels.includes(l)),
    `rail shows ${viewerLabels.length}: ${viewerLabels.join(' | ')}`,
  );
  await shot(viewerPage, 'viewer-dashboard-1440');

  const viewerStaffStatus = await apiStatus(viewerPage, '/api/v1/admin/staff');
  const viewerProductsStatus = await apiStatus(viewerPage, '/api/v1/admin/products');
  check(
    'server-deny-restricted',
    viewerStaffStatus === 403 && viewerProductsStatus === 403,
    `/staff → ${viewerStaffStatus}, /products → ${viewerProductsStatus}`,
  );

  // Hidden routes must still refuse server-side, and the page must not leak.
  await gotoAdmin(viewerPage, '/management/products', VIEWER.name);
  const viewerProductsText = await bodyText(viewerPage, 300);
  const leakedProductData = /HBO Max|Netflix|฿\d/.test(viewerProductsText);
  check(
    'restricted-deep-link',
    !leakedProductData,
    `no product rows rendered; page text "${viewerProductsText.slice(0, 120)}"`,
  );
  await shot(viewerPage, 'viewer-products-1440');

  // ===== 6. Logout ===================================================
  await gotoAdmin(viewerPage, '/management/dashboard', VIEWER.name);
  await viewerPage.locator('button[aria-label="ออกจากระบบ"]').click();
  await viewerPage.waitForURL('**/management/login', { timeout: 30_000 });
  check('logout', true, 'logout button returned to /management/login');

  await viewerPage.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await viewerPage.waitForTimeout(4000);
  const afterLogout = new URL(viewerPage.url()).pathname;
  check(
    'logout-blocks-deep-link',
    afterLogout === '/management/login',
    `after logout, /management/dashboard → ${afterLogout}`,
  );

  await viewerCtx.close();
  // ===== 7. Storefront isolation =====================================
  const shopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await shopCtx.addInitScript(HIDE_DEV_OVERLAY);
  const shopPage = await shopCtx.newPage();
  const shopRes = await shopPage.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await shopPage.waitForTimeout(1500);
  const shopRail = await shopPage.locator('nav[aria-label="เมนูแอดมิน"]').count();
  const shopAdminScope = await shopPage.locator('[data-admin]').count();
  check(
    'storefront-isolation',
    shopRes?.status() === 200 && shopRail === 0 && shopAdminScope === 0,
    `GET / → ${shopRes?.status()}, admin rail ${shopRail}, [data-admin] ${shopAdminScope}`,
  );
  await shopCtx.close();

  // Login page screenshot (light, desktop).
  const loginCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await loginCtx.addInitScript(HIDE_DEV_OVERLAY);
  const loginPage = await loginCtx.newPage();
  await loginPage.goto(`${BASE}/management/login`, { waitUntil: 'domcontentloaded' });
  await loginPage.waitForSelector('#admin-email');
  await shot(loginPage, 'login-1440');
  await loginCtx.close();

  await superCtx.close();
} catch (error) {
  check('script-completed', false, `aborted: ${error.message}`);
} finally {
  await browser.close();
}

const summary = {
  base: BASE,
  checkedAt: new Date().toISOString(),
  passed: results.filter((r) => r.ok).length,
  failed: results.filter((r) => !r.ok).length,
  results,
  pageErrors: errors,
};
writeFileSync(path.join(OUT, 'results.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(`\n${summary.passed} passed, ${summary.failed} failed — ${OUT}/results.json`);
if (errors.length) console.log('page errors:', errors.join('; '));
process.exit(summary.failed === 0 ? 0 : 1);
