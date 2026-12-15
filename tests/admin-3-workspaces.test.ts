/**
 * Admin 3.0 workspace model gate (Phase 01, 2026-12-11).
 *
 * The eight accepted workspaces regroup existing routes; they do not replace
 * them. This suite pins the three properties that make that safe:
 *
 *  1. coverage — every `/management/**` page on disk is a destination, so the
 *     new menu cannot make a capability unreachable (the classic nav had the
 *     same test for its 7 sections);
 *  2. permission honesty — every declared permission exists in the registry
 *     and super_admin holds it, and the role pruning follows ROLE_PERMISSIONS
 *     rather than the workspace's own declared permission;
 *  3. active state + search — a deep route resolves to the right workspace and
 *     the search never returns a page the role cannot open.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  ADMIN3_WORKSPACES,
  activeDestination,
  admin3Breadcrumbs,
  admin3Destinations,
  admin3Hrefs,
  searchAdmin3,
  visibleWorkspaceHrefs,
  visibleWorkspaces,
  workspaceAriaCurrent,
  workspaceForPath,
  workspaceHref,
} from '@/lib/adminWorkspaces';
import { AdminRole, ALL_PERMISSIONS, ROLE_PERMISSIONS } from '@/types/auth';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string): string => fs.readFileSync(path.join(REPO, rel), 'utf8');

function managementPages(): string[] {
  const root = path.join(REPO, 'src', 'app', 'management');
  const found: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    if (fs.existsSync(path.join(dir, 'page.tsx'))) found.push(prefix);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(dir, entry.name), `${prefix}/${entry.name}`);
    }
  };
  walk(root, '/management');
  return found.sort();
}

const WORKSPACE_IDS = [
  'overview',
  'orders',
  'catalog',
  'finance',
  'customers',
  'marketing',
  'storefront',
  'settings',
] as const;

describe('admin 3.0 — the eight workspaces', () => {
  it('is exactly the eight accepted workspaces, in order', () => {
    expect(ADMIN3_WORKSPACES.map((workspace) => workspace.id)).toEqual([...WORKSPACE_IDS]);
  });

  it('uses the accepted Thai labels', () => {
    expect(ADMIN3_WORKSPACES.map((workspace) => workspace.label)).toEqual([
      'ภาพรวม',
      'คำสั่งซื้อ',
      'สินค้าและคลัง',
      'การเงิน',
      'ลูกค้า',
      'การตลาด',
      'จัดการหน้าร้าน',
      'ตั้งค่า',
    ]);
  });

  it('gives every workspace at least one destination and a unique href set', () => {
    for (const workspace of ADMIN3_WORKSPACES) {
      expect(workspace.destinations.length, workspace.id).toBeGreaterThan(0);
      expect(workspaceHref(workspace), workspace.id).toBeTruthy();
    }
    const hrefs = admin3Hrefs();
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('covers admin pages through a destination or its workspace hub', () => {
    const pages = managementPages();
    const hrefs = admin3Destinations().flatMap((destination) => [
      destination.href,
      ...(destination.relatedPaths ?? []),
    ]);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    // /management is the redirect door, /management/login is the gate, and
    // dev-seed 404s in production by design. None is a menu destination.
    expect(pages.filter((page) => !hrefs.includes(page))).toEqual([
      '/management',
      '/management/dev-seed',
      '/management/login',
      // Tags are intentionally hidden from primary navigation (S1) while the
      // route and existing assignments stay in place for compatibility.
      '/management/tags',
    ]);
    for (const href of hrefs) expect(pages, href).toContain(href);
  });

  it('only declares permissions that exist and that super_admin holds', () => {
    const granted = new Set<string>(ALL_PERMISSIONS);
    for (const destination of admin3Destinations()) {
      expect(granted, destination.href).toContain(destination.permission);
    }
    for (const workspace of ADMIN3_WORKSPACES) {
      expect(granted, workspace.id).toContain(workspace.permission);
    }
  });
});

describe('admin 3.0 — permission-aware navigation', () => {
  it.each(Object.values(AdminRole))('%s: shows only permitted destinations', (role) => {
    const shown = visibleWorkspaces(role).flatMap((workspace) => workspace.destinations);
    for (const destination of shown) {
      expect(ROLE_PERMISSIONS[role], `${role} cannot open ${destination.href}`).toContain(
        destination.permission,
      );
    }
    // Nothing permitted may be dropped: the menu must not hide an ability.
    const expected = admin3Destinations().filter((destination) =>
      ROLE_PERMISSIONS[role].includes(destination.permission),
    );
    expect(shown.map((destination) => destination.href).sort()).toEqual(
      expected.map((destination) => destination.href).sort(),
    );
  });

  it.each(Object.values(AdminRole))('%s: never renders an empty workspace', (role) => {
    for (const workspace of visibleWorkspaces(role)) {
      expect(workspace.destinations.length, `${role}/${workspace.id}`).toBeGreaterThan(0);
    }
  });

  it('every role can still reach the dashboard', () => {
    for (const role of Object.values(AdminRole)) {
      expect(visibleWorkspaceHrefs(role)).toContain('/management/dashboard');
    }
  });

  it('finance_viewer keeps the finance workspace through finance, analytics and reports, not top-ups', () => {
    const finance = visibleWorkspaces(AdminRole.FINANCE_VIEWER).find((w) => w.id === 'finance');
    expect(finance?.destinations.map((destination) => destination.href)).toEqual([
      '/management/finance',
      '/management/analytics',
      '/management/reports',
      '/management/reports/customer-sales',
      '/management/reports/slow-stock',
    ]);
  });

  it('support_agent keeps customer conversations and top-up history', () => {
    const hrefs = visibleWorkspaceHrefs(AdminRole.SUPPORT_AGENT);
    expect(hrefs).toContain('/management/tickets');
    expect(hrefs).toContain('/management/topups');
    expect(hrefs).toContain('/management/customers');
  });
});

describe('admin 3.0 — S2/S3 canonical grouping and cross-links', () => {
  const workspace = (id: string) => ADMIN3_WORKSPACES.find((w) => w.id === id);
  const hrefs = (id: string) => workspace(id)?.destinations.map((d) => d.href) ?? [];

  it('keeps overview operational and makes Finance the reporting home', () => {
    expect(hrefs('overview')).toEqual(['/management/dashboard']);
    expect(hrefs('finance')).toEqual([
      '/management/finance',
      '/management/analytics',
      '/management/topups',
      '/management/reports',
      '/management/reports/customer-sales',
      '/management/reports/slow-stock',
    ]);
    expect(workspaceForPath('/management/analytics')?.id).toBe('finance');
  });

  it('keeps marketing campaigns separate and puts homepage placements under the Storefront content hub', () => {
    expect(hrefs('marketing')).toEqual([
      '/management/marketing',
      '/management/coupons',
      '/management/promotions',
    ]);
    expect(hrefs('storefront')).toEqual(['/management/storefront']);
    expect(workspace('storefront')?.destinations[0]?.relatedPaths).toContain(
      '/management/promo-banner',
    );
    expect(hrefs('storefront')).not.toContain('/management/patch-notes');
    expect(hrefs('settings')).toContain('/management/patch-notes');
    expect(workspaceForPath('/management/promo-banner')?.id).toBe('storefront');
    expect(activeDestination('/management/promo-banner')?.href).toBe('/management/storefront');
    expect(workspaceForPath('/management/patch-notes')?.id).toBe('settings');
  });

  it('links canonical destinations without duplicating controls', () => {
    expect(read('src/app/management/reports/page.tsx')).toContain('href="/management/finance"');
    expect(read('src/app/management/analytics/page.tsx')).toContain('href="/management/finance"');
    expect(read('src/app/management/finance/page.tsx')).toContain('href="/management/reports"');
    expect(read('src/app/management/dashboard/page.tsx')).toContain('href="/management/finance"');
    expect(read('src/app/management/reports/slow-stock/page.tsx')).toContain('href="/management/inventory"');
    expect(read('src/app/management/reports/customer-sales/page.tsx')).toContain('href="/management/customers"');
    expect(read('src/app/management/settings/page.tsx')).not.toContain('settings?tab=banner');
  });
});

describe('admin 3.0 — active state and breadcrumbs', () => {
  it('keeps storefront editor deep links under one menu and system history under Settings', () => {
    const workspaces = visibleWorkspaces(AdminRole.SUPER_ADMIN);
    const storefront = workspaces.find((workspace) => workspace.id === 'storefront');
    expect(storefront?.destinations.map((entry) => entry.href)).toEqual(['/management/storefront']);
    for (const path of storefront?.destinations[0]?.relatedPaths ?? []) {
      expect(workspaceForPath(path, workspaces)?.id).toBe('storefront');
      expect(activeDestination(path, workspaces)?.href).toBe('/management/storefront');
      expect(workspaceAriaCurrent(path, storefront!)).toBe('location');
      expect(searchAdmin3(AdminRole.SUPER_ADMIN, path)[0]?.destination.href).toBe('/management/storefront');
    }
    expect(workspaceForPath('/management/patch-notes', workspaces)?.id).toBe('settings');
  });

  it('resolves a workspace from a deep route', () => {
    expect(workspaceForPath('/management/orders/ord-1')?.id).toBe('orders');
    expect(workspaceForPath('/management/reports/customer-sales')?.id).toBe('finance');
    expect(workspaceForPath('/management/settings')?.id).toBe('settings');
    expect(workspaceForPath('/management/unknown')).toBeNull();
    expect(workspaceForPath(null)).toBeNull();
  });

  it('prefers the deepest destination', () => {
    expect(activeDestination('/management/reports/customer-sales')?.href).toBe(
      '/management/reports/customer-sales',
    );
    expect(activeDestination('/management/orders/ord-1')?.href).toBe('/management/orders');
    expect(activeDestination('/management')).toBeNull();
  });

  it('announces "page" only on the workspace landing page', () => {
    const orders = ADMIN3_WORKSPACES.find((workspace) => workspace.id === 'orders');
    const finance = ADMIN3_WORKSPACES.find((workspace) => workspace.id === 'finance');
    expect(orders && workspaceAriaCurrent('/management/orders', orders)).toBe('page');
    expect(orders && workspaceAriaCurrent('/management/orders/ord-9', orders)).toBe('location');
    expect(orders && workspaceAriaCurrent('/management/products', orders)).toBeUndefined();
    // A workspace entered through a page that is not its landing page: the
    // announcement must be "location", never "page" for somewhere else.
    expect(finance && workspaceAriaCurrent('/management/reports/slow-stock', finance)).toBe(
      'location',
    );
    expect(finance && workspaceAriaCurrent('/management/topups', finance)).toBe('location');
    expect(finance && workspaceAriaCurrent('/management/finance', finance)).toBe('page');
  });

  it('builds a workspace trail that links back from a deep page', () => {
    // A destination the model knows exactly is the last crumb.
    expect(admin3Breadcrumbs('/management/reports/slow-stock')).toEqual([
      { label: 'การเงิน' },
      { label: 'สินค้าค้างสต๊อก' },
    ]);
    // A page BELOW a destination links back to it instead of dead-ending.
    expect(admin3Breadcrumbs('/management/reports/slow-stock/2026')).toEqual([
      { label: 'การเงิน' },
      { label: 'สินค้าค้างสต๊อก', href: '/management/reports/slow-stock' },
    ]);
    expect(admin3Breadcrumbs('/management/orders')).toEqual([
      { label: 'คำสั่งซื้อ' },
      { label: 'คำสั่งซื้อ' },
    ]);
    expect(admin3Breadcrumbs('/management/login')).toEqual([]);
  });
});

describe('admin 3.0 — menu search', () => {
  it('finds a page by its English name, inside the permitted set', () => {
    const hits = searchAdmin3(AdminRole.SUPER_ADMIN, 'inventory');
    expect(hits[0]?.destination.href).toBe('/management/inventory');
  });

  it('finds a Thai label', () => {
    const hits = searchAdmin3(AdminRole.SUPER_ADMIN, 'เติมเงิน');
    expect(hits.map((hit) => hit.destination.href)).toContain('/management/topups');
  });

  it('never returns a page the role cannot open', () => {
    const hits = searchAdmin3(AdminRole.MARKETING_MANAGER, 'staff');
    expect(hits).toEqual([]);
    const allowed = new Set(visibleWorkspaceHrefs(AdminRole.MARKETING_MANAGER));
    for (const hit of searchAdmin3(AdminRole.MARKETING_MANAGER, 'management')) {
      expect(allowed.has(hit.destination.href)).toBe(true);
    }
  });

  it('returns nothing for an empty query or a miss', () => {
    expect(searchAdmin3(AdminRole.SUPER_ADMIN, '   ')).toEqual([]);
    expect(searchAdmin3(AdminRole.SUPER_ADMIN, 'zzzz-no-such-page')).toEqual([]);
  });
});
