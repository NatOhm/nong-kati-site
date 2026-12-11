#!/usr/bin/env node
/**
 * Admin 3.0 — capture the shell at the widths the V2 prototype documents.
 *
 * Local only: it talks to a dev server on 127.0.0.1 and the synthetic harness
 * at /admin-3-preview. No production host and no store data. It signs in with
 * the synthetic local owner account because the shell only paints the rail
 * after `/api/v1/auth/admin/me` verifies a role.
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
  { name: 'desktop-1280.png', width: 1280, height: 900 },
  { name: 'desktop-1440.png', width: 1440, height: 1000 },
  { name: 'tablet-834.png', width: 834, height: 1112 },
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
    const response = await page.goto(`${BASE}/admin-3-preview`, { waitUntil: 'networkidle' });
    if (!response || !response.ok()) {
      throw new Error(`${shot.name}: page answered ${response ? response.status() : 'no response'}`);
    }
    // The shell's own readiness signal: the workspace list must exist.
    await page.getByRole('navigation', { name: 'เมนูแอดมิน' }).first().waitFor();
    await page.addStyleTag({ content: HIDE_DEV_OVERLAY });
    await page.screenshot({ path: path.join(OUT, shot.name), fullPage: true });
    console.log(`${shot.name}: ${page.url()} — page errors: ${errors.length}`);
    if (errors.length > 0) for (const error of errors) console.log(`  ${error}`);
    await context.close();
  }

  // Confirmation dialog, desktop only: it is a required component and its
  // layout cannot be judged from the closed page.
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    storageState,
  });
  await context.addCookies([CONSENT]);
  const page = await context.newPage();
  await page.goto(`${BASE}/admin-3-preview`, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: HIDE_DEV_OVERLAY });
  // Let hydration settle so the click reaches React state.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'เปิดกล่องยืนยัน (ตัวอย่าง)' }).click();
  await page.locator('[role="alertdialog"]').waitFor({ state: 'visible', timeout: 15_000 });
  await page.screenshot({ path: path.join(OUT, 'confirm-dialog-1440.png'), fullPage: false });
  console.log('confirm-dialog-1440.png: alertdialog visible');
  await context.close();

  // Tablet: 834px is above `md`, so the tablet gets the rail, not the phone
  // drawer. Capture the collapsed rail — the state a tablet operator uses to
  // give the content its width back. The toggle lives in the top bar, as the
  // prototype draws it.
  const tablet = await browser.newContext({
    viewport: { width: 834, height: 1112 },
    reducedMotion: 'reduce',
    storageState,
  });
  await tablet.addCookies([CONSENT]);
  const railPage = await tablet.newPage();
  await railPage.goto(`${BASE}/admin-3-preview`, { waitUntil: 'networkidle' });
  await railPage.addStyleTag({ content: HIDE_DEV_OVERLAY });
  await railPage.getByRole('button', { name: 'ย่อ sidebar' }).click();
  await railPage.waitForTimeout(400);
  await railPage.screenshot({ path: path.join(OUT, 'tablet-834-collapsed.png'), fullPage: true });
  console.log(
    `tablet-834-collapsed.png: rail width ${await railPage
      .locator('aside')
      .evaluate((el) => el.getBoundingClientRect().width)}px`,
  );
  await tablet.close();
} finally {
  await browser.close();
}
