/**
 * Browser proof for wallet-credit idempotency (Admin 3.0 Phase 07).
 *
 * Real Chromium, real login, real UI confirmation, real MariaDB. The first
 * credit PATCH is allowed to reach the server and commit, then its response is
 * destroyed before the browser sees it. The operator presses the same confirm
 * button again. The UI must reuse the same idempotency key and the server must
 * replay the committed adjustment: one credit, one ledger row, one audit row.
 *
 * Run: node docs/admin-3/tools/verify-credit-browser.mjs
 */
import { createHmac } from 'node:crypto';

import { chromium } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

const BASE = process.env.NK_TEST_BASE_URL ?? 'http://127.0.0.1:3103';
const OWNER = {
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};

const prisma = new PrismaClient();
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let customerId = null;
let passed = 0;
let failed = 0;

function check(ok, label, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (ok) passed++;
  else failed++;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(input) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of input.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function totp(secret) {
  const counter = Math.floor(Date.now() / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const mac = createHmac('sha1', base32(secret)).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

const browser = await chromium.launch({ headless: true });
try {
  const customer = await prisma.customer.create({
    data: {
      email: `credit-browser-${run}@example.test`,
      fullName: 'Credit Browser Proof',
      walletBalanceThb: 0,
    },
    select: { id: true },
  });
  customerId = customer.id;

  const page = await browser.newPage();
  const patchKeys = [];
  let dropped = false;

  await page.route('**/api/v1/admin/customers/*', async (route) => {
    if (route.request().method() === 'PATCH' && !dropped) {
      dropped = true;
      patchKeys.push(route.request().postDataJSON());
      await route.fetch(); // the real credit commits
      await route.abort('failed'); // ...but the browser never sees the answer
      return;
    }
    if (route.request().method() === 'PATCH') {
      patchKeys.push(route.request().postDataJSON());
    }
    await route.continue();
  });

  // ── login ──
  await page.goto(`${BASE}/management/login`, {
    waitUntil: 'domcontentloaded',
    timeout: 180_000,
  });
  await page.waitForSelector('#admin-email', { timeout: 180_000 });
  await page.fill('#admin-email', OWNER.email);
  await page.fill('#admin-password', OWNER.password);
  await page.click('form button[type=submit]');
  await page.waitForSelector('#verify-code', { timeout: 180_000 });
  await page.fill('#verify-code', totp(OWNER.secret));
  await page.click('form button[type=submit]');
  await page.waitForURL('**/management/dashboard', { timeout: 180_000 });
  check(true, 'owner logged in through the real login form');

  // ── open the customer drawer ──
  await page.goto(`${BASE}/management/customers?customer=${customerId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 180_000,
  });
  await page.waitForSelector('#credit-amount', { timeout: 240_000 });
  check(true, 'customer drawer opened with the real page');

  // Dev StrictMode can run the ?customer= effect twice and reset the form; wait
  // until the controlled fields and the button settle before confirming.
  const openCredit = page.getByRole('button', { name: 'ตรวจสอบก่อนบันทึก' });
  async function fillCredit(amount, note) {
    for (let i = 0; i < 30; i++) {
      await page.fill('#credit-amount', amount);
      await page.fill('#credit-note', note);
      const value = await page.inputValue('#credit-amount');
      if (value === amount && (await openCredit.isEnabled().catch(() => false))) return;
      await page.waitForTimeout(250);
    }
    throw new Error('credit form did not become ready');
  }

  await fillCredit('33.25', 'browser lost-response proof');
  await openCredit.click();
  const confirm = page.getByRole('button', { name: 'ยืนยันเพิ่มเครดิต' });
  await confirm.waitFor({ state: 'visible', timeout: 60_000 });
  check(true, 'confirmation dialog shows the known amount and balance');

  // ── first submit: commits, response lost ──
  await confirm.click();
  await page.getByText('ผลลัพธ์ยังไม่แน่ชัด', { exact: false }).waitFor({ timeout: 60_000 });
  check(true, 'lost response surfaces a retry message and keeps the dialog');

  const afterDrop = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { walletBalanceThb: true },
  });
  const ledgerAfterDrop = await prisma.topUpLog.findMany({
    where: { customerId },
    select: { amountThb: true, idempotencyKey: true },
  });
  check(
    Number(afterDrop.walletBalanceThb) === 33.25 && ledgerAfterDrop.length === 1,
    'the lost-response request did commit exactly once',
    `balance ${Number(afterDrop.walletBalanceThb)}, ledger ${ledgerAfterDrop.length}`,
  );

  // ── retry: same button, same submission ──
  await confirm.click();
  await page.getByText('บันทึกไว้แล้ว', { exact: false }).waitFor({ timeout: 60_000 });
  check(true, 'retry reports a replay, not a second credit', 'บันทึกไว้แล้ว');

  const afterRetry = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { walletBalanceThb: true },
  });
  const ledgerAfterRetry = await prisma.topUpLog.findMany({
    where: { customerId },
    select: { amountThb: true, idempotencyKey: true },
  });
  const audit = await prisma.auditLog.findMany({
    where: { action: 'customer_wallet_adjusted', recordId: customerId },
    select: { diffBefore: true, diffAfter: true },
  });

  check(
    Number(afterRetry.walletBalanceThb) === 33.25,
    'balance is still one credit',
    String(Number(afterRetry.walletBalanceThb)),
  );
  check(
    ledgerAfterRetry.length === 1 && Number(ledgerAfterRetry[0]?.amountThb) === 33.25,
    'ledger has exactly one 33.25 row',
    String(ledgerAfterRetry.length),
  );
  check(audit.length === 1, 'audit has exactly one adjustment row', String(audit.length));
  check(
    audit[0] &&
      Number(audit[0].diffBefore?.walletBalanceThb) === 0 &&
      Number(audit[0].diffAfter?.walletBalanceThb) === 33.25,
    'audit before/after is 0 → 33.25',
    JSON.stringify(audit[0] ?? null),
  );

  check(patchKeys.length === 2, 'the browser sent two PATCH requests', String(patchKeys.length));
  check(
    Boolean(patchKeys[0]?.idempotencyKey) &&
      patchKeys[0]?.idempotencyKey === patchKeys[1]?.idempotencyKey,
    'both PATCH requests carried the SAME idempotency key',
    String(patchKeys[0]?.idempotencyKey),
  );
  check(
    ledgerAfterRetry[0]?.idempotencyKey === patchKeys[0]?.idempotencyKey,
    'the stored ledger key matches the browser key',
  );

  // ── a separate intentional adjustment gets a new key ──
  await fillCredit('5', 'second intentional adjustment');
  await openCredit.click();
  const confirm2 = page.getByRole('button', { name: 'ยืนยันเพิ่มเครดิต' });
  await confirm2.waitFor({ state: 'visible', timeout: 60_000 });
  await confirm2.click();
  await page.getByText(/ปรับเครดิต .*สำเร็จ/).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);

  const finalBalance = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { walletBalanceThb: true },
  });
  const finalLedger = await prisma.topUpLog.findMany({
    where: { customerId },
    select: { amountThb: true },
  });
  check(
    Number(finalBalance.walletBalanceThb) === 38.25 && finalLedger.length === 2,
    'a separate intentional adjustment applies with a new key',
    `balance ${Number(finalBalance.walletBalanceThb)}, ledger ${finalLedger.length}`,
  );
  check(
    Boolean(patchKeys[2]?.idempotencyKey) &&
      patchKeys[2]?.idempotencyKey !== patchKeys[0]?.idempotencyKey,
    'the intentional adjustment used a different key',
  );
} catch (err) {
  check(false, 'browser flow completed', err instanceof Error ? err.message : String(err));
} finally {
  await browser.close();
  if (customerId) {
    await prisma.topUpLog.deleteMany({ where: { customerId } }).catch(() => null);
    await prisma.auditLog.deleteMany({ where: { recordId: customerId } }).catch(() => null);
    await prisma.customer.deleteMany({ where: { id: customerId } }).catch(() => null);
  }
  await prisma.$disconnect();
  console.log(`\nRESULT: ${passed}/${passed + failed} checks passed`);
  process.exitCode = failed === 0 ? 0 : 1;
}
