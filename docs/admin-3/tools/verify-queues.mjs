#!/usr/bin/env node
/**
 * Phase 02 queue verification — LOCAL ONLY.
 *
 * Signs in with the synthetic local accounts, reads the dashboard's five queue
 * counts, and compares each one with the destination page's own count. Also
 * checks that changing the reporting period leaves the queues untouched, that
 * the quick actions follow the verified role, and that the confirm dialog uses
 * the V2 backdrop.
 *
 *   node docs/admin-3/tools/verify-queues.mjs
 */
import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = 'http://127.0.0.1:3103';
const CONSENT = { name: 'nk_cookie_consent', value: '1', domain: '127.0.0.1', path: '/' };
const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';

const ACCOUNTS = {
  owner: {
    email: 'owner@test.local',
    password: 'Admin3-Local-Verify-01',
    secret: 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
    name: 'Owner Local',
  },
  viewer: {
    email: 'viewer@test.local',
    password: 'Admin3-Local-Viewer-01',
    secret: process.env.NK_VIEWER_SECRET ?? null,
    name: null,
  },
};

async function signIn(page, account) {
  await page.goto(`${BASE}/management/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#admin-email', { timeout: 90_000 });
  await page.fill('#admin-email', account.email);
  await page.fill('#admin-password', account.password);
  await page.click('form button[type=submit]');
  // Either the password step redirects, or the TOTP step appears.
  await Promise.race([
    page.waitForURL('**/management/dashboard', { timeout: 90_000 }),
    page.waitForSelector('#verify-code', { timeout: 90_000 }),
  ]);
  if (await page.locator('#verify-code').isVisible().catch(() => false)) {
    if (!account.secret) throw new Error('TOTP needed but no secret given');
    await page.fill('#verify-code', totp(account.secret));
    await page.click('form button[type=submit]');
  }
  await page.waitForURL('**/management/dashboard', { timeout: 90_000 });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
}

/** Read the dashboard queue rows: label → count. */
async function readDashboard(page) {
  await page.getByRole('heading', { name: 'งานที่ต้องจัดการ' }).waitFor();
  await page.waitForTimeout(1200);
  return page.evaluate(() => {
    const section = [...document.querySelectorAll('section')].find((s) =>
      s.textContent?.includes('งานที่ต้องจัดการ'),
    );
    if (!section) return {};
    const out = {};
    for (const li of section.querySelectorAll('ul > li')) {
      const label = li.querySelector('span.block.truncate')?.textContent?.trim();
      const value = li.querySelector('span.tabular-nums')?.textContent?.trim();
      if (label && value) out[label] = Number(value);
    }
    return out;
  });
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
}

const browser = await chromium.launch();
try {
  // ── Owner ────────────────────────────────────────────────────────────────
  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ownerContext.addCookies([CONSENT]);
  const owner = await ownerContext.newPage();
  await signIn(owner, ACCOUNTS.owner);

  const queues = await readDashboard(owner);
  console.log('dashboard queues:', JSON.stringify(queues));

  check('slip count', queues['สลิปรอตรวจสอบ'] === 1, `dashboard=${queues['สลิปรอตรวจสอบ']}`);
  check('blocked count', queues['ชำระแล้ว แต่ยังส่งไม่ได้'] === 1, `dashboard=${queues['ชำระแล้ว แต่ยังส่งไม่ได้']}`);
  check('ready count', queues['พร้อมส่งครั้งแรก'] === 1, `dashboard=${queues['พร้อมส่งครั้งแรก']}`);
  check('messages count', queues['ข้อความรอตอบ'] === 1, `dashboard=${queues['ข้อความรอตอบ']}`);
  check('low stock count', queues['สต็อกต่ำกว่าระดับแจ้งเตือน'] === 37, `dashboard=${queues['สต็อกต่ำกว่าระดับแจ้งเตือน']}`);

  // Destination parity
  const destination = async (path, rowSelector) => {
    await owner.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
    await owner.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    await owner.waitForTimeout(1800);
    return owner.locator(rowSelector).count();
  };

  const blockedRows = await destination('/management/orders?queue=blocked', 'tbody tr');
  check('blocked destination', blockedRows === 1, `orders?queue=blocked rows=${blockedRows}`);
  const readyRows = await destination('/management/orders?queue=ready', 'tbody tr');
  check('ready destination', readyRows === 1, `orders?queue=ready rows=${readyRows}`);
  const slipRows = await destination('/management/orders?queue=slip', 'tbody tr');
  check('slip destination', slipRows === 1, `orders?queue=slip rows=${slipRows}`);
  const ticketRows = await destination('/management/tickets?unread=1', 'tbody tr');
  check('messages destination', ticketRows === 1, `tickets?unread=1 rows=${ticketRows}`);
  const lowRows = await destination('/management/inventory?low=1', 'table tbody tr');
  // Wait for the loaded list: the banner prints the count from `filtered`,
  // which is 0 before the first fetch lands.
  const lowText = await (async () => {
    for (let i = 0; i < 30; i += 1) {
      const text = await owner
        .locator('p', { hasText: 'สต็อกต่ำกว่าระดับแจ้งเตือน' })
        .first()
        .innerText()
        .catch(() => '');
      if (text && !text.includes('(0 สินค้า)')) return text;
      await owner.waitForTimeout(500);
    }
    return owner.locator('p', { hasText: 'สต็อกต่ำกว่าระดับแจ้งเตือน' }).first().innerText();
  })();
  check(
    'low stock destination',
    lowText.includes('(37 สินค้า)'),
    `inventory?low=1 banner="${lowText.trim()}"`,
  );

  // Period independence: switch the reporting window, queues must not move.
  await owner.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await owner.waitForTimeout(1500);
  await owner.selectOption('#dashboard-range', '30d');
  await owner.waitForTimeout(2000);
  const queues30 = await readDashboard(owner);
  check(
    'queues ignore the reporting period',
    JSON.stringify(queues30) === JSON.stringify(queues),
    `30d=${JSON.stringify(queues30)}`,
  );

  // Active navigation: warm filled row in the expanded rail.
  const active = await owner.evaluate(() => {
    const links = [...document.querySelectorAll('aside nav a[aria-current]')];
    if (links.length === 0) return null;
    const link = links[0];
    // The workspace row's fill lives on the row wrapper; the destination row
    // carries its own fill. Report the topmost painted background.
    const painted = link.parentElement ?? link;
    const style = getComputedStyle(painted);
    const own = getComputedStyle(link);
    return {
      bg: style.backgroundColor,
      fg: own.color,
      label: (painted.textContent ?? '').trim(),
      children: links.length,
    };
  });
  check(
    'active workspace is warm filled',
    active?.bg === 'rgb(236, 217, 197)' && active?.fg === 'rgb(115, 53, 17)',
    JSON.stringify(active),
  );

  // Quick actions for super admin: all four.
  const actionNames = ['ค้นหาคำสั่งซื้อ', 'เติมสต็อก', 'เพิ่มสินค้า', 'เปิดกล่องข้อความ'];
  let actionCount = 0;
  for (const name of actionNames) {
    actionCount += await owner.getByRole('link', { name, exact: true }).count();
  }
  check('super admin quick actions', actionCount === 4, `count=${actionCount}`);

  await ownerContext.close();

  // ── Finance viewer ───────────────────────────────────────────────────────
  const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await viewerContext.addCookies([CONSENT]);
  const viewer = await viewerContext.newPage();
  await signIn(viewer, ACCOUNTS.viewer);
  const viewerQueues = await readDashboard(viewer);
  console.log('viewer queues:', JSON.stringify(viewerQueues));
  check(
    'finance viewer sees order queues only',
    Object.keys(viewerQueues).sort().join(',') ===
      ['พร้อมส่งครั้งแรก', 'ชำระแล้ว แต่ยังส่งไม่ได้', 'สลิปรอตรวจสอบ'].sort().join(','),
    Object.keys(viewerQueues).join(','),
  );
  const viewerActions = await viewer.getByRole('link', { name: 'ค้นหาคำสั่งซื้อ', exact: true }).count();
  const restricted = await viewer.getByText(/การดำเนินการที่บทบาทนี้ทำไม่ได้/).count();
  check(
    'finance viewer quick actions',
    viewerActions === 1 && restricted === 1,
    `searchAction=${viewerActions} restrictedNote=${restricted}`,
  );
  const viewerQueueLinks = await viewer.locator('a[href="/management/inventory?low=1"], a[href="/management/tickets?unread=1"]').count();
  check('viewer has no queue links it cannot open', viewerQueueLinks === 0, `links=${viewerQueueLinks}`);
  // Tablet rail: compact by default, header controls still present.
  await viewer.setViewportSize({ width: 834, height: 1112 });
  await viewer.goto(`${BASE}/management/dashboard`, { waitUntil: 'domcontentloaded' });
  await viewer.waitForSelector('header input[type="search"]', { timeout: 60_000 });
  await viewer.waitForTimeout(1500);
  const tablet = await viewer.evaluate(() => {
    const aside = document.querySelector('aside');
    return {
      rail: aside ? Math.round(aside.getBoundingClientRect().width) : 0,
      search: Boolean(
        document.querySelector('header input[type="search"], header input[placeholder*="ค้นหา"]'),
      ),
      bell: Boolean(document.querySelector('header a[href="/management/tickets"]')),
      account: Boolean(document.querySelector('header button[aria-label="ออกจากระบบ"]')),
    };
  });
  check(
    'tablet: compact rail with header controls',
    tablet.rail === 66 && tablet.search && tablet.bell && tablet.account,
    JSON.stringify(tablet),
  );
  await viewerContext.close();

  // ── Dialog backdrop ──────────────────────────────────────────────────────
  const dialogContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await dialogContext.addCookies([CONSENT]);
  const auth = await dialogContext.newPage();
  await signIn(auth, ACCOUNTS.owner);
  const storageState = await dialogContext.storageState();
  await dialogContext.close();

  const previewContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, storageState });
  await previewContext.addCookies([CONSENT]);
  const preview = await previewContext.newPage();
  await preview.goto(`${BASE}/admin-3-preview`, { waitUntil: 'domcontentloaded' });
  await preview.waitForTimeout(800);
  await preview.getByRole('button', { name: 'เปิดกล่องยืนยัน (ตัวอย่าง)' }).click();
  const dialog = preview.locator('[role="alertdialog"]');
  await dialog.waitFor();
  const dialogInfo = await preview.evaluate(() => {
    const backdrop = document.querySelector('[role="alertdialog"]')?.parentElement;
    const panel = document.querySelector('[role="alertdialog"]');
    if (!backdrop || !panel) return null;
    const footer = panel.lastElementChild;
    return {
      backdropFilter: getComputedStyle(backdrop).backdropFilter,
      backdropColor: getComputedStyle(backdrop).backgroundColor,
      radius: getComputedStyle(panel).borderRadius,
      footerBorder: footer ? getComputedStyle(footer).borderTopWidth : null,
      primaryRadius: (() => { const confirm = [...panel.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('ยืนยัน')); return confirm ? getComputedStyle(confirm).borderRadius : null; })(),
    };
  });
  check(
    'dialog: dimmed, unblurred, separated footer',
    dialogInfo?.backdropFilter === 'none' &&
      dialogInfo?.footerBorder === '1px' &&
      dialogInfo?.backdropColor.startsWith('rgba(48, 37, 31'),
    JSON.stringify(dialogInfo),
  );
  check('dialog: flat 8px controls', dialogInfo?.primaryRadius === '8px', String(dialogInfo?.primaryRadius));
  const focusInside = await preview.evaluate(() =>
    Boolean(document.querySelector('[role="alertdialog"]')?.contains(document.activeElement)),
  );
  check('dialog: focus moves into the panel', focusInside, String(focusInside));
  await preview.keyboard.press('Escape');
  const closedByEscape = (await preview.locator('[role="alertdialog"]').count()) === 0;
  check('dialog: Escape closes', closedByEscape, String(closedByEscape));
  await preview.getByRole('button', { name: 'เปิดกล่องยืนยัน (ตัวอย่าง)' }).click();
  const order = await preview.evaluate(() => {
    const panel = document.querySelector('[role="alertdialog"]');
    if (!panel) return null;
    const labels = [...panel.querySelectorAll('button')]
      .map((b) => b.textContent?.trim() ?? '')
      .filter(Boolean);
    return { labels, active: document.activeElement?.textContent?.trim() ?? '' };
  });
  check(
    'dialog: cancel first in the DOM',
    order?.labels?.[0] === 'ยกเลิก' && order?.labels?.[1] === 'ยืนยันการคืนเงิน',
    JSON.stringify(order),
  );
  await previewContext.close();
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.ok);
console.log(`\nRESULT: ${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;
