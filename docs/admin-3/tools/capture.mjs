#!/usr/bin/env node
/**
 * Admin 3.0 Phase 01 — capture the shell at the three required widths.
 *
 * Local only: it talks to a dev server on 127.0.0.1 and the synthetic harness
 * at /admin-3-preview. No production host, no admin account, no store data.
 *
 *   node docs/admin-3/tools/capture.mjs [baseUrl]
 *
 * Writes docs/admin-3/evidence/*.png.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence');

const SHOTS = [
  { name: 'desktop-1280.png', width: 1280, height: 900 },
  { name: 'desktop-1440.png', width: 1440, height: 1000 },
  { name: 'tablet-834.png', width: 834, height: 1112 },
];

await mkdir(OUT, { recursive: true });

/** The storefront cookie bar is rendered by the root layout; answer it so the
 *  screenshots show the admin chrome only. */
const CONSENT = {
  name: 'nk_cookie_consent',
  value: '1',
  domain: '127.0.0.1',
  path: '/',
};

const browser = await chromium.launch();
try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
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
    // The dev overlay is a shadow-DOM host over the page; hide it so it cannot
    // intercept clicks or appear in a screenshot.
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
    await page.screenshot({ path: path.join(OUT, shot.name), fullPage: true });
    console.log(`${shot.name}: ${page.url()} — page errors: ${errors.length}`);
    if (errors.length > 0) for (const error of errors) console.log(`  ${error}`);
    await context.close();
  }

  // Confirmation dialog, desktop only: it is a required component and its
  // layout cannot be judged from the closed page.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.addCookies([CONSENT]);
  const page = await context.newPage();
  await page.goto(`${BASE}/admin-3-preview`, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  // Let hydration settle so the click reaches React state.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'เปิดกล่องยืนยัน (ตัวอย่าง)' }).click();
  await page.locator('[role="alertdialog"]').waitFor({ state: 'visible', timeout: 15_000 });
  await page.screenshot({ path: path.join(OUT, 'confirm-dialog-1440.png'), fullPage: false });
  console.log('confirm-dialog-1440.png: alertdialog visible');
  await context.close();

  // Tablet: 834px is above `md`, so the tablet gets the rail, not the phone
  // drawer. Capture the collapsed rail — the state a tablet operator uses to
  // give the content its width back.
  const tablet = await browser.newContext({ viewport: { width: 834, height: 1112 }, reducedMotion: 'reduce' });
  await tablet.addCookies([CONSENT]);
  const railPage = await tablet.newPage();
  await railPage.goto(`${BASE}/admin-3-preview`, { waitUntil: 'networkidle' });
  await railPage.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await railPage.getByRole('button', { name: 'ย่อ sidebar' }).click();
  await railPage.screenshot({ path: path.join(OUT, 'tablet-834-collapsed.png'), fullPage: true });
  console.log(`tablet-834-collapsed.png: rail width ${await railPage.locator('aside').evaluate((el) => el.getBoundingClientRect().width)}px`);
  await tablet.close();
} finally {
  await browser.close();
}
