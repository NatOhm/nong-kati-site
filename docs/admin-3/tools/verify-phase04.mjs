#!/usr/bin/env node
/**
 * Admin 3.0 — Phase 04 verification (LOCAL ONLY).
 *
 * Proves the product workspace against the isolated local MariaDB:
 *   product filters, product creation, inline cost editing, full variant edit,
 *   inventory navigation, restricted-role refusal, and the immutable order cost
 *   snapshot after the variant's current cost changes.
 *
 *   node docs/admin-3/tools/verify-phase04.mjs [baseUrl]
 *
 * It creates one synthetic product/tag set and deletes it, then uses the
 * existing Phase 03 seed for the snapshot proof and removes that too.
 */
import { execSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { totp } from './totp.mjs';

const BASE = process.argv[2] ?? process.env.NK_BASE ?? 'http://127.0.0.1:3103';
const OUT = path.join(process.cwd(), 'docs', 'admin-3', 'evidence', 'phase-04');

const SUPER = {
  name: process.env.NK_SUPER_NAME ?? 'Owner Local',
  email: process.env.NK_SUPER_EMAIL ?? 'owner@test.local',
  password: process.env.NK_SUPER_PASSWORD ?? 'Admin3-Local-Verify-01',
  secret: process.env.NK_SUPER_SECRET ?? 'QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU',
};
const VIEWER = {
  name: process.env.NK_VIEWER_NAME ?? 'Viewer Local',
  email: process.env.NK_VIEWER_EMAIL ?? 'viewer@test.local',
  password: process.env.NK_VIEWER_PASSWORD ?? 'Admin3-Local-Viewer-01',
  secret: process.env.NK_VIEWER_SECRET ?? 'DD6CZTPWOMYIXI27NZQU3YMB24BFMJH5',
};

const CONSENT = { name: 'nk_cookie_consent', value: '1', domain: '127.0.0.1', path: '/' };
const HIDE_DEV_OVERLAY = 'nextjs-portal { display: none !important; }';
const RAIL = 'aside nav[aria-label="เมนูแอดมิน"]';

const NAME = `P4 สินค้าทดสอบ ${Date.now()}`;
const TAG_OWN = `P4-tag-own-${Date.now()}`;
const TAG_OTHER = `P4-tag-other-${Date.now()}`;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function run(cmd) {
  return execSync(cmd, { cwd: process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function db(sql) {
  return execSync(
    `docker exec nk-mariadb mariadb -uroot -pci -D nk_admin3 -N -B -e ${JSON.stringify(sql)}`,
    { encoding: 'utf8' },
  ).trim();
}
function seedPhase03(args = '') {
  return run(`npx tsx --env-file=.env.local docs/admin-3/tools/seed-phase03.ts ${args}`.trim());
}

async function signIn(page, account = SUPER) {
  // A cold dev-server compile after seeding can exceed the 30 s default; every
  // other harness waits 90 s, and this timeout used to fail the run before
  // login (no application state involved).
  await page.goto(`${BASE}/management/login`, {
    waitUntil: 'domcontentloaded',
    timeout: 90_000,
  });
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

async function productList(page) {
  return page.evaluate(async () => {
    const res = await fetch('/api/v1/admin/products', { credentials: 'include' });
    return { status: res.status, body: res.ok ? await res.json() : null };
  });
}
async function findProduct(page, name) {
  const { body } = await productList(page);
  return Array.isArray(body) ? body.find((p) => p.name === name) ?? null : null;
}
async function apiProduct(page, id) {
  const { body } = await productList(page);
  return Array.isArray(body) ? body.find((p) => p.id === id) ?? null : null;
}

async function waitForProductRow(page, name) {
  await page.locator('tbody tr', { hasText: name }).first().waitFor({ timeout: 30_000 });
}
async function emptyTable(page, shown) {
  if (shown) await page.getByText('ไม่พบสินค้า', { exact: true }).waitFor({ timeout: 15_000 });
  else await page.getByText('ไม่พบสินค้า', { exact: true }).waitFor({ state: 'detached', timeout: 15_000 });
}
async function resetFilters(page) {
  await page.getByLabel('กรองตามหมวดหมู่').selectOption('all');
  await page.getByLabel('กรองตามสถานะ').selectOption('all');
  await page.getByLabel('กรองตามแท็ก').selectOption('all');
  await page.getByLabel('กรองตามสต๊อก').selectOption('all');
  const search = page.getByPlaceholder('ค้นหาสินค้าหรือ slug...');
  await search.fill('');
}
async function shotViewport(page, file) {
  await page.screenshot({ path: path.join(OUT, file), fullPage: false });
}

await mkdir(OUT, { recursive: true });

let createdId = null;
let ownTagId = null;
let otherTagId = null;
let browser;

try {
  // ── Snapshot proof: an order keeps the cost it was sold at ───────────────
  console.log('seeding the existing Phase 03 synthetic order…');
  const seedOut = seedPhase03();
  const jsonLine = seedOut.split('\n').find((line) => line.trim().startsWith('{'));
  if (!jsonLine) throw new Error(`seed-phase03 did not return its ids: ${seedOut}`);
  const ids = JSON.parse(jsonLine);
  const before = db(
    `SELECT oi.unitCostThb, pv.costThb FROM nk_admin3.OrderItem oi ` +
      `JOIN nk_admin3.Order o ON oi.orderId = o.id ` +
      `JOIN nk_admin3.ProductVariant pv ON oi.variantId = pv.id ` +
      `WHERE o.orderNumber = 'NK-P3-0003' LIMIT 1`,
  ).split('\t');

  browser = await chromium.launch();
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

  const patchStatus = await page.evaluate(async (variantId) => {
    const res = await fetch(`/api/v1/admin/variants/${variantId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cost: 99 }),
    });
    return res.status;
  }, ids.readyVariantId);
  const after = db(
    `SELECT oi.unitCostThb, pv.costThb FROM nk_admin3.OrderItem oi ` +
      `JOIN nk_admin3.Order o ON oi.orderId = o.id ` +
      `JOIN nk_admin3.ProductVariant pv ON oi.variantId = pv.id ` +
      `WHERE o.orderNumber = 'NK-P3-0003' LIMIT 1`,
  ).split('\t');

  check('variant current cost can change', Number(after[1]) === 99, `PATCH ${patchStatus}; variant cost ${after[1]}`);
  check(
    'historical order cost snapshot does not change',
    Number(before[0]) === 40 && Number(after[0]) === 40,
    `order item ${before[0]} → ${after[0]}`,
  );
  seedPhase03('--clean');

  // ── Product workspace ───────────────────────────────────────────────────
  await page.goto(`${BASE}/management/products`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await page.getByRole('heading', { name: 'สินค้า', exact: true }).waitFor({ timeout: 30_000 });

  const navNames = ['สินค้า', 'คลังสินค้า', 'หมวดหมู่', 'แท็กสินค้า'];
  for (const name of navNames) {
    check(`workspace link ${name}`, (await page.getByRole('link', { name, exact: true }).count()) > 0);
  }
  for (const label of ['กรองตามหมวดหมู่', 'กรองตามสถานะ', 'กรองตามแท็ก', 'กรองตามสต๊อก']) {
    check(`filter control ${label}`, (await page.getByLabel(label).count()) === 1);
  }

  await page.getByRole('button', { name: 'เพิ่มสินค้า', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: 'เพิ่มสินค้า' });
  await createDialog.waitFor({ timeout: 15_000 });
  await createDialog.getByPlaceholder('เช่น HBO Max 7 วัน 4K แชร์').fill(NAME);

  await createDialog.getByPlaceholder('สร้างแท็กใหม่…').fill(TAG_OWN);
  await createDialog.getByRole('button', { name: 'สร้างแท็ก', exact: true }).click();
  await createDialog.getByRole('button', { name: TAG_OWN, exact: true }).waitFor({ timeout: 15_000 });

  await createDialog.getByPlaceholder('ชื่อ เช่น 7 วัน 4K').fill('P4 package');
  await createDialog.getByPlaceholder('ราคา ฿').fill('199');
  await createDialog.getByPlaceholder('ต้นทุน ฿').fill('60');
  await createDialog.getByPlaceholder('สต็อก').fill('0');
  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/admin/products') && r.request().method() === 'POST',
      { timeout: 30_000 },
    ),
    createDialog.getByRole('button', { name: 'บันทึกสินค้า' }).click(),
  ]);
  await createDialog.waitFor({ state: 'detached', timeout: 30_000 });
  check(
    'product creation returns 201',
    createResponse.status() === 200 || createResponse.status() === 201,
    `${createResponse.status()}`,
  );

  const created = await findProduct(page, NAME);
  check('created product is in the list', Boolean(created));
  if (!created) throw new Error('created product not found');
  createdId = created.id;
  ownTagId = created.tags?.[0]?.id ?? null;
  check('product keeps its product-level tag', Boolean(ownTagId), created.tags?.map((t) => t.name).join(', '));
  check(
    'created variant stores selling price and recorded cost',
    Number(created.variants[0]?.price) === 199 && Number(created.variants[0]?.cost) === 60,
    `price ${created.variants[0]?.price} · cost ${created.variants[0]?.cost}`,
  );
  await waitForProductRow(page, NAME);

  // A second tag, not attached to the product, proves the tag filter excludes.
  const other = await page.evaluate(async (name) => {
    const res = await fetch('/api/v1/admin/tags', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    return { status: res.status, body: res.ok ? await res.json() : null };
  }, TAG_OTHER);
  otherTagId = other.body?.id ?? null;
  check('synthetic comparison tag created', other.status === 201 && Boolean(otherTagId), `${other.status}`);

  // The tag list is loaded once with the page, so reload after the second tag
  // exists. Otherwise the select cannot offer an option it never fetched.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'สินค้า', exact: true }).waitFor({ timeout: 30_000 });
  await page
    .locator('select[aria-label="กรองตามแท็ก"] option')
    .filter({ hasText: TAG_OTHER })
    .waitFor({ state: 'attached', timeout: 15_000 });
  const search = page.getByPlaceholder('ค้นหาสินค้าหรือ slug...');
  await search.fill(NAME);
  await waitForProductRow(page, NAME);

  await page.getByLabel('กรองตามแท็ก').selectOption({ label: TAG_OWN });
  await waitForProductRow(page, NAME);
  check('tag filter shows a matching product', true);
  if (otherTagId) {
    await page.getByLabel('กรองตามแท็ก').selectOption({ label: TAG_OTHER });
    await emptyTable(page, true);
    check('tag filter excludes a product with another tag', true);
  }

  await page.getByLabel('กรองตามแท็ก').selectOption('all');
  await page.getByLabel('กรองตามสต๊อก').selectOption('out');
  await waitForProductRow(page, NAME);
  check('stock filter shows an out-of-stock product', true);
  await page.getByLabel('กรองตามสต๊อก').selectOption('unknown');
  await emptyTable(page, true);
  check('unknown-cost filter excludes a product with a recorded cost', true);

  await page.getByLabel('กรองตามสต๊อก').selectOption('all');
  await page.getByLabel('กรองตามสถานะ').selectOption('archived');
  await emptyTable(page, true);
  check('status filter hides an active product from the archive view', true);
  await page.getByLabel('กรองตามสถานะ').selectOption('active');
  await waitForProductRow(page, NAME);
  check('status filter shows the active product', true);

  await page.getByLabel('กรองตามหมวดหมู่').selectOption({ label: created.categoryName });
  await waitForProductRow(page, NAME);
  check('category filter shows the product in its category', true);
  await page.getByLabel('กรองตามหมวดหมู่').selectOption('all');
  await search.fill('zzzz-no-such-product');
  await emptyTable(page, true);
  check('search filter excludes a non-match', true);
  await search.fill(NAME);
  await waitForProductRow(page, NAME);
  check('search filter finds the product', true);

  // ── Inline cost edit ────────────────────────────────────────────────────
  await resetFilters(page);
  await waitForProductRow(page, NAME);
  const row = page.locator('tbody tr', { hasText: NAME }).first();
  const costInput = row.locator('input[aria-label="ต้นทุน"]').first();
  await costInput.fill('75.5');
  const [costResponse] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes('/api/v1/admin/variants/') && r.request().method() === 'PATCH',
      { timeout: 30_000 },
    ),
    costInput.press('Enter'),
  ]);
  await page.waitForTimeout(500);
  const costEdited = await apiProduct(page, createdId);
  check(
    'inline cost edit saves the new current cost',
    costResponse.status() === 200 && Number(costEdited?.variants[0]?.cost) === 75.5,
    `${costResponse.status()}; cost ${costEdited?.variants[0]?.cost}`,
  );
  check(
    'list states estimated profit, not an answer',
    (await row.innerText()).includes('กำไรขั้นต้น'),
    (await row.innerText()).split('\n').slice(0, 3).join(' | '),
  );

  // ── Full variant edit ───────────────────────────────────────────────────
  await row.getByRole('button', { name: `แก้ไข ${NAME}`, exact: true }).click();
  const editDialog = page.getByRole('dialog', { name: `แก้ไข ${NAME}` });
  await editDialog.waitFor({ timeout: 15_000 });
  const labelInput = editDialog.getByPlaceholder('ชื่อ เช่น 7 วัน 4K');
  const priceInput = editDialog.getByPlaceholder('ราคา ฿');
  await labelInput.fill('P4 package edited');
  await priceInput.fill('250');
  const [editResponse] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().includes(`/api/v1/admin/products/${createdId}`) && r.request().method() === 'PUT',
      { timeout: 30_000 },
    ),
    editDialog.getByRole('button', { name: 'บันทึกสินค้า' }).click(),
  ]);
  await editDialog.waitFor({ state: 'detached', timeout: 30_000 });
  const edited = await apiProduct(page, createdId);
  check(
    'full editor saves variant label and price',
    editResponse.status() === 200 &&
      edited?.variants[0]?.label === 'P4 package edited' &&
      Number(edited?.variants[0]?.price) === 250,
    `${editResponse.status()}; ${edited?.variants[0]?.label} · ${edited?.variants[0]?.price}`,
  );
  check(
    'full editor keeps the recorded cost',
    Number(edited?.variants[0]?.cost) === 75.5,
    `cost ${edited?.variants[0]?.cost}`,
  );

  // ── Screenshots: list ───────────────────────────────────────────────────
  await resetFilters(page);
  await waitForProductRow(page, NAME);
  await shotViewport(page, 'products-1440.png');
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.getByRole('article', { name: `การ์ดสินค้า ${NAME}` }).waitFor({ timeout: 30_000 });
  const listOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  await shotViewport(page, 'products-834.png');
  check('tablet product list has no horizontal overflow', listOverflow <= 0, `${listOverflow}px`);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForTimeout(400);

  // ── Screenshots: full editor ────────────────────────────────────────────
  await waitForProductRow(page, NAME);
  await page
    .locator('tbody tr', { hasText: NAME })
    .first()
    .getByRole('button', { name: `แก้ไข ${NAME}`, exact: true })
    .click();
  const shotDialog = page.getByRole('dialog', { name: `แก้ไข ${NAME}` });
  await shotDialog.waitFor({ timeout: 15_000 });
  await page.screenshot({ path: path.join(OUT, 'product-editor-1440.png'), fullPage: false });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'product-editor-834.png'), fullPage: false });
  await shotDialog.getByRole('button', { name: 'ปิดหน้าต่างแก้ไข' }).click();
  await shotDialog.waitFor({ state: 'detached', timeout: 15_000 });
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ── Inventory navigation and screenshots ────────────────────────────────
  await page.getByRole('link', { name: 'คลังสินค้า', exact: true }).first().click();
  await page.waitForURL('**/management/inventory', { timeout: 30_000 });
  await page.getByRole('heading', { name: 'คลังสินค้า', exact: true }).waitFor({ timeout: 30_000 });
  await page
    .getByText('กำลังโหลดคลังสินค้า…', { exact: true })
    .waitFor({ state: 'detached', timeout: 60_000 })
    .catch(() => null);
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll('tbody tr').length > 3 ||
        document.querySelectorAll('article[aria-label^="การ์ดสินค้า"]').length > 0,
      undefined,
      { timeout: 60_000 },
    )
    .catch(() => null);
  await page.waitForTimeout(500);
  check('product workspace opens the inventory workspace', true);
  await shotViewport(page, 'inventory-1440.png');
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.waitForTimeout(600);
  const inventoryOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  await shotViewport(page, 'inventory-834.png');
  check('tablet inventory has no horizontal overflow', inventoryOverflow <= 0, `${inventoryOverflow}px`);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // ── Restricted role ─────────────────────────────────────────────────────
  const viewerContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  });
  await viewerContext.addCookies([CONSENT]);
  const viewerPage = await viewerContext.newPage();
  await signIn(viewerPage, VIEWER);
  await viewerPage.goto(`${BASE}/management/products`, { waitUntil: 'domcontentloaded' });
  await viewerPage.waitForSelector(RAIL, { state: 'attached', timeout: 90_000 });
  await viewerPage.waitForTimeout(1200);
  const viewerWriteControls = await viewerPage
    .getByRole('button', { name: 'เพิ่มสินค้า', exact: true })
    .count();
  const viewerRows = await viewerPage.locator('tbody tr', { hasText: NAME }).count();
  const viewerApi = await viewerPage.evaluate(async () => {
    const res = await fetch('/api/v1/admin/products', { credentials: 'include' });
    return res.status;
  });
  check('restricted role sees no product write control', viewerWriteControls === 0);
  check('restricted role sees no product rows', viewerRows === 0);
  check('restricted role is refused product data by the server', viewerApi === 403, `${viewerApi}`);
  await viewerContext.close();

  check('no page errors during the product workflow', pageErrors.length === 0, pageErrors.join(' | '));
  await context.close();
} finally {
  try {
    seedPhase03('--clean');
  } catch {
    /* synthetic rows may not exist */
  }
  try {
    db(`DELETE pt FROM ProductTag pt JOIN Product p ON pt.productId=p.id WHERE p.name LIKE 'P4 %'`);
    db(`DELETE v FROM ProductVariant v JOIN Product p ON v.productId=p.id WHERE p.name LIKE 'P4 %'`);
    db(`DELETE FROM Product WHERE name LIKE 'P4 %'`);
    db(`DELETE FROM Tag WHERE name LIKE 'P4-%'`);
  } catch {
    /* best-effort synthetic cleanup */
  }
  if (browser) await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  for (const item of failed) console.log(`  FAILED: ${item.name} ${item.detail}`);
  process.exitCode = 1;
}
