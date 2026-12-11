#!/usr/bin/env node
/**
 * Admin 3.0 — Phase 05 verification (LOCAL ONLY).
 *
 * Proves the finance, customer, wallet/refund and support workspaces against
 * the isolated local MariaDB, using synthetic rows only:
 *
 *   node docs/admin-3/tools/verify-phase05.mjs [baseUrl]
 *
 * It seeds docs/admin-3/tools/seed-phase05.ts, drives the real pages and
 * handlers, then deletes every synthetic row. No provider call, no email, no
 * production access.
 */
import { execSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.argv[2] ?? process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence', 'phase-05');
const EMAIL = 'phase5-verify@test.local';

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

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function seed(args = '') {
  return execSync(
    `npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase05.ts ${args}`.trim(),
    { cwd: process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
}
function db(sql) {
  return execSync(
    `docker exec nk-mariadb mariadb -uroot -pci -D nk_admin3 -N -B -e ${JSON.stringify(sql)}`,
    { encoding: 'utf8' },
  ).trim();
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
  if (heading) await page.getByRole('heading', { name: heading, exact: true }).first().waitFor({ timeout: 60_000 });
}

function num(text) {
  return Number(String(text).replace(/[^0-9.-]/g, ''));
}

await mkdir(OUT, { recursive: true });

let ids = null;
let browser;
let superContext;
let viewerContext;

try {
  console.log('seeding synthetic Phase 05 rows…');
  const out = seed();
  const jsonLine = out.split('\n').find((line) => line.trim().startsWith('{'));
  if (!jsonLine) throw new Error(`seed-phase05 did not return ids: ${out}`);
  ids = JSON.parse(jsonLine);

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

  // ── 1. Finance workspace ────────────────────────────────────────────────
  await goto(page, '/management/finance', 'การเงิน');
  await page.getByLabel('ช่วงวันที่').selectOption('today');
  await page.waitForTimeout(1200);

  const body = await page.locator('main').innerText().catch(() => page.locator('body').innerText());
  check('finance page loads', (await page.getByRole('heading', { name: 'การเงิน', exact: true }).count()) > 0);
  check('section ยอดขายสินค้า exists', body.includes('ยอดขายสินค้า'));
  check('section เงินเข้าที่ตรวจสอบได้ exists', body.includes('เงินเข้าที่ตรวจสอบได้'));
  check('section กำไรขั้นต้น exists', body.includes('กำไรขั้นต้นและความครอบคลุมข้อมูลต้นทุน'));
  check('confirmed sales show 600.00', body.includes('600.00'), body.match(/ยอดขายที่ยืนยันแล้ว[^\n]*\n[^\n]*/)?.[0] ?? '');
  check('unverified sales show 200.00 as pending', body.includes('200.00') && body.includes('ยังไม่ยืนยันการชำระ'));
  check('pending slip 150.00 is stated as not revenue', body.includes('150.00') && body.includes('ยังไม่นับเป็นรายได้'));
  check('verified incoming money shows 800.00', body.includes('800.00'));
  check('wallet deposit 500.00 shown separately', body.includes('500.00'));
  check('gross profit 280.00 with 67% coverage', body.includes('280.00') && body.includes('67%'));
  check('unknown cost revenue stated explicitly', body.includes('200.00') && body.includes('ไม่ทราบต้นทุน'));
  check(
    'the page states there is no automatic bank reconciliation',
    body.includes('ไม่มีการกระทบยอดธนาคารอัตโนมัติ'),
  );

  const ledger = await page.evaluate(async () => {
    const res = await fetch('/api/v1/admin/finance/ledger?range=today', { credentials: 'include' });
    return { status: res.status, body: res.ok ? await res.json() : null };
  });
  const summary = ledger.body?.summary;
  const totals = ledger.body?.totals ?? {};
  check('finance ledger endpoint answers', ledger.status === 200, `${ledger.status}`);
  check(
    'ledger summary matches the seeded classifications',
    summary?.grossRevenue === 600 &&
      summary?.externalReceived === 300 &&
      summary?.manualClaim === 200 &&
      summary?.walletFundedSales === 100 &&
      summary?.walletDeposits === 620 &&
      summary?.walletDepositsUnverified === 120 &&
      summary?.adminGrantedCredit === 50 &&
      summary?.refundCredit === 30 &&
      summary?.totalIncomingCash === 920,
    JSON.stringify(summary),
  );
  check(
    'wallet spending is not new incoming money',
    summary?.totalIncomingCash === 920 && summary?.walletFundedSales === 100,
    `incoming ${summary?.totalIncomingCash} vs wallet sales ${summary?.walletFundedSales}`,
  );
  check(
    'verified incoming money (external + evidence-backed deposits) is 800.00',
    summary?.externalReceived + (summary?.walletDeposits - summary?.walletDepositsUnverified) === 800,
    `${summary?.externalReceived} + (${summary?.walletDeposits} - ${summary?.walletDepositsUnverified})`,
  );
  check(
    'gross profit uses cost snapshots and coverage is explicit',
    summary?.grossProfit === 280 &&
      summary?.knownCostRevenue === 400 &&
      summary?.unknownCostRevenue === 200 &&
      summary?.profitCoveragePct === 67,
    `profit ${summary?.grossProfit}, known ${summary?.knownCostRevenue}, unknown ${summary?.unknownCostRevenue}, ${summary?.profitCoveragePct}%`,
  );
  check(
    'drill-down totals match the summary per class',
    Math.abs((totals.external ?? 0) - 300) < 0.01 &&
      Math.abs((totals.manual_claim ?? 0) - 200) < 0.01 &&
      Math.abs((totals.wallet ?? 0) - 100) < 0.01 &&
      Math.abs((totals.deposit ?? 0) - 500) < 0.01 &&
      Math.abs((totals.deposit_unverified ?? 0) - 120) < 0.01 &&
      Math.abs((totals.admin_credit ?? 0) - 50) < 0.01 &&
      Math.abs((totals.refund_credit ?? 0) - 30) < 0.01,
    JSON.stringify(totals),
  );
  check(
    'pending slip value is separate from revenue',
    ledger.body?.pendingSlip?.count === 1 && ledger.body?.pendingSlip?.valueThb === 150,
    JSON.stringify(ledger.body?.pendingSlip),
  );
  const externalRow = (ledger.body?.rows ?? []).find((row) => row.kind === 'external');
  check(
    'each drill-down row states date, reference, method, verification and source',
    Boolean(externalRow?.at && externalRow?.reference === 'NK-P5-0001' && externalRow?.verificationLabel && externalRow?.source === 'Order + PaymentAttempt'),
    JSON.stringify(externalRow ?? {}),
  );

  const emptyRange = await page.evaluate(async () => {
    const res = await fetch(
      '/api/v1/admin/finance/ledger?range=custom&from=2000-01-01&to=2000-01-02',
      { credentials: 'include' },
    );
    return res.ok ? await res.json() : null;
  });
  check(
    'a custom historical range produces an empty, consistent result',
    emptyRange?.summary?.grossRevenue === 0 &&
      Object.keys(emptyRange?.totals ?? {}).every((key) => emptyRange.totals[key] === 0),
    JSON.stringify(emptyRange?.totals),
  );

  const dashboardRange = await page.evaluate(async () => {
    const res = await fetch('/api/v1/admin/dashboard?range=today', { credentials: 'include' });
    return res.ok ? (await res.json()).revenue.grossRevenue : null;
  });
  check(
    'finance page total equals the existing dashboard total for the same range',
    dashboardRange === 600,
    `dashboard ${dashboardRange}`,
  );

  await page.getByRole('button', { name: 'รีเฟรช' }).click().catch(() => undefined);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'finance-1440.png'), fullPage: false });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.waitForTimeout(600);
  const financeOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('tablet finance has no page overflow', financeOverflow <= 0, `${financeOverflow}px`);
  await page.screenshot({ path: path.join(OUT, 'finance-834.png'), fullPage: false });
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ── 2. Customer workspace and wallet credit ─────────────────────────────
  await goto(page, '/management/customers', 'ลูกค้า');
  await page.getByPlaceholder('อีเมล หรือชื่อลูกค้า').fill(EMAIL);
  await page.getByRole('button', { name: 'ค้นหา' }).click();
  const customerRow = page.locator('tbody tr', { hasText: EMAIL }).first();
  await customerRow.waitFor({ timeout: 30_000 });
  check('customer search finds the synthetic account', (await customerRow.count()) === 1);

  await customerRow.click();
  const drawer = page.getByRole('dialog');
  await drawer.waitFor({ timeout: 30_000 });
  await drawer.getByText('ประวัติการเดินเงิน').first().waitFor({ timeout: 30_000 });
  const drawerText = await drawer.innerText();
  check('wallet balance is shown', drawerText.includes('500.00'));
  check('top-up history explains verification', drawerText.includes('ยืนยันด้วยการตรวจสลิป'));
  check(
    'unverified top-up is labelled',
    drawerText.includes('ยังไม่มีหลักฐาน') || drawerText.includes('ยังไม่มีหลักฐานการโอน'),
  );
  check('refund history distinguishes wallet credit from bank refund', drawerText.includes('คืนผ่านช่องทางเดิม'));
  check('related conversations are listed', drawerText.includes('บทสนทนาที่เกี่ยวข้อง'));

  await drawer.getByLabel('จำนวนเงิน (+ เพิ่ม / - หัก)').fill('50');
  await drawer.getByLabel('เหตุผล (ไม่บังคับ)').fill('Phase 05 synthetic adjustment');
  await drawer.getByRole('button', { name: 'ตรวจสอบก่อนบันทึก' }).click();
  const creditDialog = page.getByRole('alertdialog');
  await creditDialog.waitFor({ timeout: 15_000 });
  const creditText = await creditDialog.innerText();
  check(
    'credit confirmation names target, amount, current and expected balance, reason',
    creditText.includes(EMAIL) &&
      creditText.includes('50.00') &&
      creditText.includes('500.00') &&
      creditText.includes('550.00') &&
      creditText.includes('Phase 05 synthetic adjustment'),
    creditText.replace(/\n/g, ' | ').slice(0, 240),
  );
  check(
    'credit confirmation states the real consequences',
    creditText.includes('admin_credit') && creditText.includes('ไม่มีผลกับสต๊อก'),
  );
  await page.screenshot({ path: path.join(OUT, 'customer-credit-confirm-1440.png'), fullPage: false });
  await creditDialog.getByRole('button', { name: 'ยืนยันเพิ่มเครดิต' }).click();
  await page.waitForTimeout(3000);
  const balanceAfterCredit = db(
    `SELECT walletBalanceThb FROM nk_admin3.Customer WHERE email='${EMAIL}'`,
  );
  const otherBalance = db(
    `SELECT walletBalanceThb FROM nk_admin3.Customer WHERE email='phase5-other@test.local'`,
  );
  const creditRows = db(
    `SELECT COUNT(*) FROM nk_admin3.TopUpLog t JOIN nk_admin3.Customer c ON t.customerId=c.id WHERE c.email='${EMAIL}' AND t.method='admin_credit'`,
  );
  check('credit adjustment changes the correct customer balance', Number(balanceAfterCredit) === 550, balanceAfterCredit);
  check('other synthetic customer is untouched', Number(otherBalance) === 100, otherBalance);
  check('credit adjustment is recorded once in the wallet ledger', Number(creditRows) === 2, `${creditRows} admin_credit rows`);
  await page.screenshot({ path: path.join(OUT, 'customer-1440.png'), fullPage: false });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.waitForTimeout(500);
  const customerOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: path.join(OUT, 'customer-834.png'), fullPage: false });
  check('tablet customer workspace has no page overflow', customerOverflow <= 0, `${customerOverflow}px`);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ── 3. Duplicate refund refusal ─────────────────────────────────────────
  const refundStatus = await page.evaluate(async (orderId) => {
    const res = await fetch(`/api/v1/admin/orders/${orderId}/refund`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatewayRefundReference: 're_second_attempt', refundAmountThb: 90 }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, ids.refundedOrderId);
  check(
    'a second refund of the same order is refused',
    refundStatus.status === 409 && ['ALREADY_REFUNDED', 'NOT_REFUNDABLE'].includes(refundStatus.body?.error),
    `${refundStatus.status} ${JSON.stringify(refundStatus.body)}`,
  );

  // ── 4. Support conversation ↔ order ─────────────────────────────────────
  await goto(page, `/management/tickets?ticket=${encodeURIComponent(ids.ticketId)}`, 'ตั๋วสนับสนุน');
  await page.getByText('NK-P5-T-001').first().waitFor({ timeout: 30_000 });
  const ticketDrawer = page.getByRole('dialog');
  await ticketDrawer.waitFor({ timeout: 30_000 });
  const ticketText = await ticketDrawer.innerText();
  check('ticket opens from a deep link', ticketText.includes('NK-P5-T-001'));
  check(
    'unread and unanswered are separate indicators',
    ticketText.includes('ยังไม่ได้ตอบลูกค้า') &&
      (ticketText.includes('ยังไม่ได้อ่าน') || ticketText.includes('อ่านข้อความลูกค้าแล้ว')),
  );
  check(
    'related order comes from the ticket customer account',
    ticketText.includes('NK-P5-0001') && ticketText.includes('customerId'),
  );
  await page.screenshot({ path: path.join(OUT, 'ticket-1440.png'), fullPage: false });

  await ticketDrawer.getByRole('link', { name: /NK-P5-0001/ }).click();
  await page.waitForURL('**/management/orders**', { timeout: 30_000 });
  await page.getByText('กลับไปยังบทสนทนา').waitFor({ timeout: 30_000 });
  check('order page preserves the conversation origin', page.url().includes('from=ticket'));
  await page.getByRole('link', { name: /กลับไปยังบทสนทนา/ }).click();
  await page.waitForURL('**/management/tickets**', { timeout: 30_000 });
  await page.getByRole('dialog').getByText('NK-P5-T-001').first().waitFor({ timeout: 30_000 });
  check('returning opens the originating conversation', page.url().includes('ticket='));

  await page.getByLabel('ตอบกลับ').fill('ได้รับคำถามแล้ว กำลังตรวจสอบให้ค่ะ (Phase 05 test)');
  const replyStatus = await page.evaluate(async (ticketId) => {
    const res = await fetch(`/api/v1/admin/tickets/${ticketId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reply', reply: 'ได้รับคำถามแล้ว กำลังตรวจสอบให้ค่ะ (Phase 05 test)' }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, ids.ticketId);
  const replyCount = db(`SELECT COUNT(*) FROM nk_admin3.SupportMessage WHERE ticketId='${ids.ticketId}'`);
  check('support reply request is accepted', replyStatus.status === 200, `${replyStatus.status} ${JSON.stringify(replyStatus.body)}`);
  check('support reply is stored through the existing handler', Number(replyCount) === 2, `${replyCount} messages`);

  // ── 5. Reconciliation categories ───────────────────────────────────────
  await goto(page, '/management/reconciliation', 'Reconciliation');
  const reconText = await page.locator('main').innerText().catch(() => page.locator('body').innerText());
  const categories = ['ชำระเงินแล้ว รอตรวจสอบ', 'ชำระเงินที่ตรวจสอบแล้ว', 'รายการเก่าที่ยังไม่มีหลักฐาน', 'เงินเข้าแล้วแต่การส่งมอบไม่สมบูรณ์', 'คืนเงินเป็นเครดิต', 'การส่งมอบล้มเหลว'];
  check('reconciliation explains all six categories', categories.every((text) => reconText.includes(text)));
  check('reconciliation keeps its existing actions', reconText.includes('ส่งมอบอีกครั้ง') || reconText.includes('ไม่มีรายการค้าง'));

  // ── 6. Refund dialog in the order drawer ───────────────────────────────
  await goto(page, '/management/orders', 'คำสั่งซื้อ');
  await page.getByPlaceholder('ค้นหาหมายเลขคำสั่งซื้อ...').fill('NK-P5-0001');
  await page.getByRole('button', { name: 'ค้นหา' }).click();
  const orderRow = page.locator('tbody tr', { hasText: 'NK-P5-0001' }).first();
  await orderRow.waitFor({ timeout: 30_000 });
  await orderRow.getByRole('button', { name: 'ดูรายละเอียด' }).click();
  await page.getByRole('dialog').waitFor({ timeout: 45_000 });
  await page.getByRole('button', { name: 'บันทึกการคืนเงิน' }).click();
  const refundDialog = page.getByRole('alertdialog');
  await refundDialog.waitFor({ timeout: 15_000 });
  const refundText = await refundDialog.innerText();
  check(
    'refund confirmation states amount, status and delivery consequences',
    refundText.includes('300.00') &&
      refundText.includes('คืนเงิน (ย้อนกลับไม่ได้)') &&
      refundText.includes('void โค้ด') &&
      refundText.includes('ไม่คืนสต็อกอัตโนมัติ') &&
      refundText.includes('กันการคืนเงินซ้ำ'),
    refundText.replace(/\n/g, ' | ').slice(0, 260),
  );
  await page.screenshot({ path: path.join(OUT, 'refund-confirm-1440.png'), fullPage: false });
  await refundDialog.getByRole('button', { name: 'ยกเลิก' }).click();
  await page.waitForTimeout(400);

  // ── 7. Restricted role (finance viewer) ────────────────────────────────
  viewerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await viewerContext.addCookies([CONSENT]);
  const viewerPage = await viewerContext.newPage();
  await signIn(viewerPage, VIEWER);
  viewerPage.setDefaultNavigationTimeout(90_000);
  viewerPage.setDefaultTimeout(45_000);
  await goto(viewerPage, '/management/finance', 'การเงิน');
  await viewerPage.waitForTimeout(1200);
  const viewerLedger = await viewerPage.evaluate(async () => {
    const res = await fetch('/api/v1/admin/finance/ledger?range=today', { credentials: 'include' });
    return res.status;
  });
  const viewerCredit = await viewerPage.evaluate(async (customerId) => {
    const res = await fetch(`/api/v1/admin/customers/${customerId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'credit', amountThb: 1, note: 'should not apply' }),
    });
    return res.status;
  }, ids.customerId);
  const viewerRefund = await viewerPage.evaluate(async (orderId) => {
    const res = await fetch(`/api/v1/admin/orders/${orderId}/refund`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatewayRefundReference: 're_viewer', refundAmountThb: 1 }),
    });
    return res.status;
  }, ids.externalOrderId);
  check('finance viewer can read the finance workspace', viewerLedger === 200, `${viewerLedger}`);
  check('finance viewer cannot adjust customer credit', viewerCredit === 403, `${viewerCredit}`);
  check('finance viewer cannot refund an order', viewerRefund === 403, `${viewerRefund}`);
  const viewerText = await viewerPage.locator('main').innerText().catch(() => '');
  check(
    'finance page explains who may act, instead of offering a dead action',
    viewerText.includes('ใครทำอะไรได้'),
  );

  check('no page errors during the Phase 05 workflow', pageErrors.length === 0, pageErrors.join(' | '));
} finally {
  try {
    seed('--clean');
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
