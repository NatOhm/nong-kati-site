/**
 * Search and Feature Simplification S1 — regression gate.
 *
 * Locks the three behaviours that must not drift:
 *  1. staff-maintained search aliases (ProductAlias) are validated and used by
 *     the same ranking engine as full search and suggestions;
 *  2. the payment settings screen reports effective capability (manual
 *     transfer, Opn/Omise env, slip providers, wallet) without secret values;
 *  3. ineffective controls stay hidden/removed while their stored data,
 *     routes, permissions and payment/email behaviour remain compatible.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { aliasesMatch, normalizeAliasInput } from '@/lib/search/aliasInput';
import { buildPaymentCapability } from '@/lib/payment/capability';
import { rankSearchProducts, type SearchableProduct } from '@/lib/search/ranking';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel: string): boolean => fs.existsSync(path.join(ROOT, rel));

const manual = (overrides: Partial<{
  enabled: boolean;
  accountType: 'promptpay' | 'bank';
  accountName: string | null;
  accountNumber: string | null;
  autoTopupEnabled: boolean;
}> = {}) => ({
  enabled: true,
  autoTopupEnabled: false,
  accountName: 'Nong Kati Shop',
  accountNumber: '199-1-73578-6',
  accountType: 'promptpay' as const,
  bankName: null,
  qrImageUrl: null,
  ...overrides,
});

const product = (id: string, name: string, aliases: string[] = []): SearchableProduct => ({
  id,
  name,
  slug: id,
  description: null,
  aliases,
  categoryName: '',
  categorySlug: '',
  variants: [],
});

describe('S1 — search alias validation and ranking', () => {
  it('normalizes Thai and English aliases and rejects empty/control input', () => {
    expect(normalizeAliasInput('  เน็ตฟลิกซ์   เพิ่มเติม ')).toEqual({
      ok: true,
      alias: 'เน็ตฟลิกซ์ เพิ่มเติม',
    });
    expect(normalizeAliasInput('Disney+')).toEqual({ ok: true, alias: 'Disney+' });
    expect(normalizeAliasInput('   ')).toEqual({ ok: false, error: 'ALIAS_REQUIRED' });
    expect(normalizeAliasInput('x'.repeat(192))).toEqual({ ok: false, error: 'ALIAS_TOO_LONG' });
    expect(normalizeAliasInput('bad\u0000alias')).toEqual({ ok: false, error: 'INVALID_ALIAS' });
  });

  it('compares aliases case-insensitively per product', () => {
    expect(aliasesMatch('Netflix', 'netflix')).toBe(true);
    expect(aliasesMatch('เน็ตฟลิกซ์', 'เน็ตฟลิกซ์')).toBe(true);
    expect(aliasesMatch('netflix', 'hbo')).toBe(false);
  });

  it('matches a staff alias that is not in the built-in transliteration map', () => {
    const catalogue = [
      product('capcut', 'CapCut 7 วัน', ['ตัดต่อคลิป', 'CapCut Pro']),
      product('other', 'สินค้าอื่น', ['movie editor']),
    ];
    expect(rankSearchProducts(catalogue, 'ตัดต่อคลิป').map((r) => r.id)).toEqual(['capcut']);
    expect(rankSearchProducts(catalogue, 'capcut pro').map((r) => r.id)).toEqual(['capcut']);
    expect(rankSearchProducts(catalogue, 'movie editor').map((r) => r.id)).toEqual(['other']);
  });

  it('gives an exact alias match priority over a description mention', () => {
    const catalogue = [
      product('a', 'Product A', ['netflicks']),
      { ...product('b', 'Product B'), description: 'similar to netflicks' },
    ];
    const ranked = rankSearchProducts(catalogue, 'netflicks');
    expect(ranked[0]?.id).toBe('a');
    expect(ranked.map((r) => r.id)).toContain('b');
  });

  it('exposes alias maintenance under understandable Thai terminology', () => {
    const page = read('src/app/management/search-aliases/page.tsx');
    expect(page).toContain('คำค้นหาเพิ่มเติม');
    expect(page).toContain('/api/v1/admin/search-aliases');
    expect(read('src/lib/adminWorkspaces.ts')).toContain('/management/search-aliases');
    expect(read('src/lib/adminWorkspaces.ts')).not.toContain("href: '/management/tags'");
    expect(read('src/lib/adminNav.ts')).not.toContain("href: '/management/tags'");
    // Existing alias API routes are covered by the authorization matrix.
    const matrix = read('tests/admin-authz-matrix.test.ts');
    expect(matrix).toContain("path: '/search-aliases', perm: 'products:read'");
    expect(matrix).toContain("path: '/search-aliases', perm: 'products:write'");
  });
});

describe('S1 — effective payment configuration display', () => {
  it('marks manual transfer ready only when enabled with both account fields', () => {
    const ready = buildPaymentCapability({
      manual: manual(),
      opnConfigured: false,
      slip2goConfigured: false,
      slipokConfigured: false,
    });
    expect(ready.manualTransfer.ready).toBe(true);
    expect(ready.readyForCheckout).toBe(true);

    const disabled = buildPaymentCapability({
      manual: manual({ enabled: false }),
      opnConfigured: false,
      slip2goConfigured: false,
      slipokConfigured: false,
    });
    expect(disabled.manualTransfer.ready).toBe(false);
    expect(disabled.readyForCheckout).toBe(false);

    const missingNumber = buildPaymentCapability({
      manual: manual({ accountNumber: null }),
      opnConfigured: false,
      slip2goConfigured: false,
      slipokConfigured: false,
    });
    expect(missingNumber.manualTransfer.ready).toBe(false);
    expect(missingNumber.manualTransfer.hasAccountName).toBe(true);
    expect(missingNumber.readyForCheckout).toBe(false);
  });

  it('reports gateway and slip readiness without exposing secret values', () => {
    const capability = buildPaymentCapability({
      manual: manual({ enabled: false }),
      opnConfigured: true,
      slip2goConfigured: true,
      slipokConfigured: false,
    });
    expect(capability.gateway.configured).toBe(true);
    expect(capability.slipVerification.autoVerifyConfigured).toBe(true);
    expect(capability.readyForCheckout).toBe(true);
    const serialized = JSON.stringify(capability);
    expect(serialized).not.toMatch(/skey_|pkey_|secret|199-1-73578-6|Nong Kati Shop/i);
  });

  it('shows effective state only and keeps manual transfer editing elsewhere', () => {
    const payment = read('src/app/management/settings/sections/PaymentSettings.tsx');
    expect(payment).toContain('ช่องทางชำระเงินที่ใช้งานจริง');
    expect(payment).not.toContain("method: 'PUT'");
    expect(payment).not.toContain('omiseSecretKeyEnv');
    expect(payment).toContain('Slip2GoProbeCard');
    const route = read('src/app/api/v1/admin/settings/[key]/route.ts');
    expect(route).toContain('getPaymentCapability()');
    // manual-transfer workspace stays present and editable
    expect(read('src/app/management/settings/page.tsx')).toContain(
      '<ManualTransferSettings registerSaver={registerSaver} />',
    );
  });
});

describe('S1 — tags, email, reports, account and dev controls', () => {
  it('hides tags from primary nav/editor while preserving filter, route and stored data', () => {
    const products = read('src/app/management/products/page.tsx');
    expect(products).toContain('aria-label="กรองตามแท็ก"');
    expect(products).toContain('ตัวกรองเพิ่มเติม');
    expect(products).not.toContain('tagIds: selectedTagIds');
    expect(products).not.toContain('สร้างแท็ก');
    expect(exists('src/app/management/tags/page.tsx')).toBe(true);
    expect(read('src/app/api/v1/admin/products/[id]/route.ts')).toContain(
      "if (b['tagIds'] !== undefined)",
    );
    // Customer-facing product tag badge stays untouched and reversible.
    expect(exists('src/app/product/[slug]/page.tsx')).toBe(true);
  });

  it('removes the four dead email switches but keeps Resend readiness and compatibility', () => {
    const email = read('src/app/management/settings/sections/EmailSettings.tsx');
    expect(email).not.toContain('EMAIL_TEMPLATES');
    expect(email).not.toContain('emailTemplates');
    expect(email).toContain('liveSender');
    expect(email).toContain('emailConfigured');
    // historical/legacy API fields remain accepted for compatibility
    expect(read('src/app/api/v1/admin/settings/[key]/route.ts')).toContain('emailTemplates');
  });

  it('hides the four dead report cards and keeps the two working exports', () => {
    const reports = read('src/app/management/reports/page.tsx');
    for (const dead of ["id: 'revenue'", "id: 'products'", "id: 'payments'", "id: 'refunds'"]) {
      expect(reports, dead).not.toContain(dead);
    }
    expect(reports).not.toContain('disabled={!supported');
    expect(reports).toContain('/api/v1/admin/reports/slow-stock');
    expect(reports).toContain('/api/v1/admin/reports/customer-sales');
  });

  it('hides Reviews from account navigation while keeping its route', () => {
    expect(read('src/app/account/layout.tsx')).not.toContain('/account/reviews');
    expect(exists('src/app/account/reviews/page.tsx')).toBe(true);
  });

  it('hides ineffective Facebook contact configuration while retaining stored data', () => {
    const store = read('src/app/management/settings/sections/StoreSettings.tsx');
    expect(store).not.toContain('Facebook Page');
    expect(store).not.toContain('form.facebook');
    expect(read('src/app/api/v1/admin/settings/[key]/route.ts')).toContain("'facebook'");
  });

  it('restricts the developer component demo to non-production builds', () => {
    const layout = read('src/app/dev/layout.tsx');
    expect(layout).toContain("process.env.NODE_ENV === 'production'");
    expect(layout).toContain('notFound()');
    expect(exists('src/app/dev/components/page.tsx')).toBe(true);
  });
});
