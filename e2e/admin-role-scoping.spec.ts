import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { totp } from './helpers';

/**
 * PIX-I04 AC-03 — a representative non-super-admin in the real browser.
 *
 * `marketing_manager` holds `products:read` but NOT products:write / publish /
 * delete and NOT inventory:read / upload / void. The products page therefore
 * has to be readable while every mutating control is absent — the client-side
 * gating must mirror the server, not merely disable buttons after a 403.
 *
 * Fixture: scripts/seed-management-smoke.mjs creates
 * `mgmt-smoke-marketing-<stamp>@test.local` (same password + TOTP pattern as
 * the other role admins). Read-only assertions; this spec writes nothing.
 */
const prisma = new PrismaClient();
const PASSWORD = 'MgmtSmoke!2026x';

let email: string;
let secret: string;

test.describe('non-super-admin catalogue permissions', () => {
  test.beforeAll(async () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const admin = await prisma.adminUser.findFirst({
      where: { email: { startsWith: `mgmt-smoke-marketing-${stamp}` } },
    });
    if (!admin)
      throw new Error('marketing smoke admin missing — run scripts/seed-management-smoke.mjs');
    email = admin.email;
    secret = admin.totpSecret ?? '';
    if (!secret) throw new Error('marketing smoke admin has no TOTP secret');
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  async function login(page: Page): Promise<void> {
    await page.goto('/management/login');
    await page.getByRole('textbox', { name: 'อีเมล' }).fill(email);
    await page.getByRole('textbox', { name: 'รหัสผ่าน' }).fill(PASSWORD);
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
    const totpInput = page.getByRole('textbox', { name: 'รหัสยืนยัน 2FA' });
    await expect(totpInput).toBeVisible({ timeout: 20_000 });
    await totpInput.fill(totp(secret));
    await page.getByRole('button', { name: 'ยืนยัน' }).click();
    await page.waitForURL(/\/management\/dashboard/, { timeout: 30_000 });
  }

  test('read-only catalogue role sees products but no mutating controls', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);

    await page.goto('/management/products');
    await expect(page.getByRole('heading', { name: 'สินค้า' })).toBeVisible({
      timeout: 20_000,
    });
    // The list itself is readable (products:read).
    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });

    // No create/import/pricing/bulk-publish entry points (products:write /
    // publish). The quick-add and add buttons are the two a user would press.
    await expect(page.getByRole('button', { name: 'เพิ่มสินค้า' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /เพิ่มด่วน/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /นำเข้า CSV/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /เผยแพร่ทั้งหมด/ })).toHaveCount(0);

    // Row-level visible actions: restock (inventory:upload) and quick edit
    // (products:write) are both gone.
    await expect(page.getByRole('button', { name: /จัดการสต๊อก/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /แก้ไขด่วน/ })).toHaveCount(0);

    // The publish toggle still renders (status is read) but is disabled.
    const statusButton = page.getByRole('button', { name: 'เผยแพร่' }).first();
    if ((await statusButton.count()) > 0) {
      await expect(statusButton).toBeDisabled();
    }

    // The More menu keeps only what this role may do: stock history. No
    // account browser (inventory:read), no package editor (products:write),
    // no permanent delete (products:delete).
    await page.getByRole('button', { name: /ตัวเลือกเพิ่มเติม/ }).first().click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'ประวัติการจัดสต๊อก' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'ดูบัญชีที่เก็บไว้' })).toHaveCount(0);
    await expect(menu.getByRole('menuitem', { name: /ลบ .* ถาวร/ })).toHaveCount(0);
  });

  test('read-only catalogue role is refused the inventory data', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);

    // No inventory:read. The route has no page-level redirect, so the page
    // renders its shell — what must be impossible is DATA: the page's own
    // authenticated fetch answers 403 and the table shows the honest load
    // failure, never a zero-stock warehouse the role claims to see.
    await page.goto('/management/inventory');
    await expect(page.getByText('โหลดคลังสินค้าไม่สำเร็จ')).toBeVisible({ timeout: 20_000 });
  });
});
