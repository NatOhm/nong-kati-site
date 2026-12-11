#!/usr/bin/env node
/**
 * Admin 3.0 — capture the shell and dashboard at the widths the review asks for.
 *
 * Local only: it talks to a dev server on 127.0.0.1 and synthetic data. It
 * signs in with the synthetic local owner account because the shell only paints
 * the rail after `/api/v1/auth/admin/me` verifies a role.
 *
 *   node docs/admin-3/tools/capture.mjs [baseUrl]
 *
 * Writes docs/admin-3/evidence/*.png.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.argv[2] ?? process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence');

const SHOTS = [
  { name: 'dashboard-1440.png', width: 1440, height: 1000 },
  { name: 'dashboard-1280.png', width: 1280, height: 900 },
  { name: 'dashboard-834.png', width: 834, height: 1112 },
  { name: 'dashboard-390.png', width: 390, height: 844 },
];

const SUPER = {
  name: process.env.NK_SUPER_NAME ?? 'Owner Local',
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};

await mkdir(OUT, { recursive: true });

/** The storefront cookie bar is rendered by the root layout; answer it so the
 *  screenshots show the admin chrome only. */
const CONSENT = {
  name: 'nk_cookie_consent',
  value: '1',
  domain: '127.0.0.1',
  path: '/',
};

const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';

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
  await page.waitForFunction((name) => document.body.textContent.includes(name), SUPER.name, {
    timeout: 90_000,
  });
}

/** The dev overlay is a shadow-DOM host over the page; hide it so it cannot
 *  intercept clicks or appear in a screenshot. */
const HIDE_DEV_OVERLAY = 'nextjs-portal { display: none !important; }';

const browser = await chromium.launch();
try {
  // One sign-in, reused by every viewport.
  const authContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await authContext.addCookies([CONSENT]);
  const authPage = await authContext.newPage();
  await signIn(authPage);
  const storageState = await authContext.storageState();
  await authContext.close();

  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      storageState,
    });
    await context.addCookies([CONSENT]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    const response = await page.goto(`${BASE}/management/dashboard`, {
      waitUntil: 'domcontentloaded',
    });
    if (!response || !response.ok()) {
      throw new Error(`${shot.name}: page answered ${response ? response.status() : 'no response'}`);
    }
    // The shell's own readiness signal: the workspace list must exist. Below
    // `md` it lives inside the closed phone drawer, so "attached" is the test.
    await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
    // The queue panel has finished its own fetch when the heading exists and
    // no skeleton remains inside it.
    await page.getByRole('heading', { name: 'งานที่ต้องจัดการ' }).waitFor();
    await page.waitForTimeout(800);
    await page.addStyleTag({ content: HIDE_DEV_OVERLAY });
    // The shell is an `h-screen overflow-hidden` frame with its own scrolling
    // <main>, so a full-page screenshot would show one screen and a blank
    // remainder. Let the page grow for the capture only.
    await page.addStyleTag({
      content:
        '.admin-shell{height:auto !important;overflow:visible !important}' +
        'main{overflow:visible !important;height:auto !important}',
    });
    const overflow =
      shot.width === 390
        ? await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          )
        : null;
    await page.screenshot({ path: path.join(OUT, shot.name), fullPage: true });
    const railWidth = await page
      .locator('aside')
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
    console.log(
      `${shot.name}: ${page.url()} — rail ${railWidth}px — page errors: ${errors.length}` +
        (overflow === null ? '' : ` — horizontal overflow: ${overflow}px`),
    );
    if (errors.length > 0) for (const error of errors) console.log(`  ${error}`);
    await context.close();
  }

  // The dashboard's destination for one order queue: the rows must be the same
  // rule the badge counted, and the banner must name it.
  const queueContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    storageState,
  });
  await queueContext.addCookies([CONSENT]);
  const queuePage = await queueContext.newPage();
  await queuePage.goto(`${BASE}/management/orders?queue=blocked`, {
    waitUntil: 'domcontentloaded',
  });
  await queuePage.addStyleTag({ content: HIDE_DEV_OVERLAY });
  await queuePage.getByText('กำลังแสดงคิว:').waitFor({ timeout: 30_000 });
  // Wait for the filtered fetch, not the first paint: the banner starts at 0.
  await queuePage.waitForFunction(
    () => !document.body.textContent?.includes('(0 รายการ) · กฎเดียวกับที่แดชบอร์ดนับ'),
    undefined,
    { timeout: 30_000 },
  );
  const count = await queuePage
    .getByText(/\(\d+ รายการ\) · กฎเดียวกับที่แดชบอร์ดนับ/)
    .innerText();
  await queuePage.screenshot({ path: path.join(OUT, 'queue-blocked-1440.png'), fullPage: false });
  console.log(`queue-blocked-1440.png: ${count}`);
  await queueContext.close();

  // Confirmation dialog: a required component whose layout cannot be judged
  // from the closed page.
  const dialogContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    storageState,
  });
  await dialogContext.addCookies([CONSENT]);
  const dialogPage = await dialogContext.newPage();
  await dialogPage.goto(`${BASE}/admin-3-preview`, { waitUntil: 'domcontentloaded' });
  await dialogPage.addStyleTag({ content: HIDE_DEV_OVERLAY });
  // Let hydration settle so the click reaches React state.
  await dialogPage.waitForTimeout(500);
  await dialogPage.getByRole('button', { name: 'เปิดกล่องยืนยัน (ตัวอย่าง)' }).click();
  await dialogPage.locator('[role="alertdialog"]').waitFor({ state: 'visible', timeout: 15_000 });
  await dialogPage.screenshot({ path: path.join(OUT, 'confirm-dialog-1440.png'), fullPage: false });
  console.log('confirm-dialog-1440.png: alertdialog visible');
  await dialogContext.close();

  // Tablet states: the default compact rail, then the expanded one. 834 px is
  // above `md`, so the tablet gets the rail, not the phone drawer.
  const tablet = await browser.newContext({
    viewport: { width: 834, height: 1112 },
    reducedMotion: 'reduce',
    storageState,
  });
  await tablet.addCookies([CONSENT]);
  const railPage = await tablet.newPage();
  await railPage.goto(`${BASE}/admin-3-preview`, { waitUntil: 'domcontentloaded' });
  await railPage.addStyleTag({ content: HIDE_DEV_OVERLAY });
  // The rail preference is applied by an effect after hydration; wait for the
  // compact width itself rather than a fixed delay.
  await railPage.waitForFunction(
    () => {
      const aside = document.querySelector('aside');
      return Boolean(aside) && aside.getBoundingClientRect().width < 100;
    },
    undefined,
    { timeout: 30_000 },
  );
  const defaultRail = await railPage
    .locator('aside')
    .first()
    .evaluate((el) => el.getBoundingClientRect().width);
  await railPage.screenshot({ path: path.join(OUT, 'tablet-834-collapsed.png'), fullPage: true });
  console.log(`tablet-834-collapsed.png: default rail width ${defaultRail}px`);
  // The same tablet, expanded on demand: the desktop expansion behaviour is
  // preserved, and the header controls stay in the row.
  await railPage.getByRole('button', { name: 'ขยาย sidebar' }).click();
  await railPage.waitForTimeout(400);
  await railPage.screenshot({ path: path.join(OUT, 'tablet-834-expanded.png'), fullPage: true });
  console.log(
    `tablet-834-expanded.png: rail width ${await railPage
      .locator('aside')
      .first()
      .evaluate((el) => el.getBoundingClientRect().width)}px`,
  );
  await tablet.close();
} finally {
  await browser.close();
}
