/**
 * Foundation acceptance — the `/me` failure behaviour of the Admin 3.0 shell.
 *
 * Requirement: a failed `/api/v1/auth/admin/me` must never fall back to the
 * page's placeholder role (most pages pass `super_admin`). The shell may reuse
 * the role it verified earlier in the same tab session, or it must show a
 * recoverable session error.
 *
 * Run from the worktree with the dev server up and the local MariaDB seeded:
 *   node docs/admin-3/tools/verify-me-failure.mjs
 *
 * Three scenarios, all on the real login flow with a synthetic local account:
 *   1. fresh tab + /me aborted   → error panel, no rail, no role label
 *   2. retry after /me returns   → the rail comes back
 *   3. verified tab + /me aborted → rail keeps the role verified this session
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.resolve('docs/admin-3/evidence/auth');
const ME = '**/api/v1/auth/admin/me';
const ERROR_TEXT = 'ตรวจสอบสิทธิ์ไม่สำเร็จ';
const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';

const SUPER = {
  name: 'Owner Local',
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};

const results = [];
function check(id, ok, detail) {
  results.push({ id, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} — ${detail}`);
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
  await page.waitForFunction(
    (name) => document.body.textContent.includes(name),
    SUPER.name,
    { timeout: 90_000 },
  );
}

async function workspaceCount(page) {
  const links = page.locator(`${RAIL} > ul > li > div > a`);
  return links.count();
}

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  // A verified tab: this one caches the role the server answered.
  const pageA = await context.newPage();
  await signIn(pageA);
  const baselineCount = await workspaceCount(pageA);
  check('sign-in', baselineCount === 8, `super_admin sees ${baselineCount} workspaces`);

  // ── 1. Fresh tab: no sessionStorage cache, /me fails hard ──────────────
  const pageB = await context.newPage();
  await pageB.route(ME, (route) => route.abort('failed'));
  await pageB.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await pageB.waitForSelector(`text=${ERROR_TEXT}`, { timeout: 90_000 });
  await pageB.waitForTimeout(600);

  const errorVisible = await pageB.locator(`text=${ERROR_TEXT}`).count();
  const railOnB = await pageB.locator(RAIL).count();
  const superLabelOnB = await pageB
    .locator('header')
    .getByText('Super Admin', { exact: true })
    .count();
  const bodyText = await pageB.locator('body').innerText();

  check('fresh tab · error shown', errorVisible > 0, 'recoverable session error is visible');
  check('fresh tab · no rail', railOnB === 0, 'no sidebar / menu offered before verification');
  check('fresh tab · no super_admin label', superLabelOnB === 0, 'placeholder role never printed');
  check(
    'fresh tab · no workspace links',
    !bodyText.includes('สินค้าและคลัง') && !bodyText.includes('จัดการหน้าร้าน'),
    'no unverified workspace names in the page',
  );
  await pageB.screenshot({ path: path.join(OUT, 'me-failure-1440.png') });

  // ── 2. Recoverable: retry after /me answers again ──────────────────────
  await pageB.unroute(ME);
  await pageB.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  await pageB.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await pageB.waitForFunction(
    (name) => document.body.textContent.includes(name),
    SUPER.name,
    { timeout: 90_000 },
  );
  const retriedCount = await workspaceCount(pageB);
  check('retry · rail restored', retriedCount === 8, `${retriedCount} workspaces after retry`);

  // ── 3. Verified tab: a later /me failure keeps the session's role ───────
  await pageA.route(ME, (route) => route.abort('failed'));
  await pageA.reload({ waitUntil: 'domcontentloaded' });
  await pageA.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await pageA.waitForTimeout(800);
  const cachedCount = await workspaceCount(pageA);
  const errorOnA = await pageA.locator(`text=${ERROR_TEXT}`).count();
  check(
    'verified tab · cached role kept',
    cachedCount === 8 && errorOnA === 0,
    `${cachedCount} workspaces, error ${errorOnA > 0 ? 'shown' : 'not shown'}`,
  );
  await pageA.screenshot({ path: path.join(OUT, 'me-cached-1440.png') });
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
writeFileSync(
  path.join(OUT, 'me-failure-results.json'),
  `${JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 2)}\n`,
);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exitCode = failed.length === 0 ? 0 : 1;
