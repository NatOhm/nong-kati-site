/**
 * Admin 3.0 workspace model — the eight accepted workspaces.
 *
 * Phase 01 keeps every existing route and capability. This file is only a
 * presentation layer ABOVE `adminNav.ts`: it regroups the same destinations
 * into the eight approved workspaces and adds the labels, descriptions and
 * search copy the shell needs.
 *
 * Rules that must not drift:
 *  - management pages are reachable through a destination or its workspace hub;
 *  - a workspace shows when ANY of its destinations is permitted, exactly like
 *    the classic sidebar — the section's own `permission` is a convenience for
 *    ordering, never the gate;
 *  - hiding an entry is presentation only. Server-side authorization stays in
 *    `ROUTE_PERMISSIONS` + `rbac.ts`; the menu is never the boundary.
 */

import {
  Frame,
  LayoutDashboard,
  Megaphone,
  Package,
  Settings,
  ShoppingCart,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { routeMatches } from './adminNav';
import { roleHasPermission } from './rbac';
import { type AdminRole, type Permission } from '@/types/auth';

export type Admin3WorkspaceId =
  | 'overview'
  | 'orders'
  | 'catalog'
  | 'finance'
  | 'customers'
  | 'marketing'
  | 'storefront'
  | 'settings';

export interface Admin3Destination {
  label: string;
  /** Short English label, used by the menu search so staff can type either. */
  labelEn: string;
  href: string;
  /** Existing editor URLs reached through this destination. */
  relatedPaths?: readonly string[];
  permission: Permission;
  /** One line the menu search and the empty state can show. */
  hint?: string;
}

export interface Admin3Workspace {
  id: Admin3WorkspaceId;
  label: string;
  labelEn: string;
  description: string;
  icon: LucideIcon;
  /** Permission that best describes the workspace; never used to hide it. */
  permission: Permission;
  destinations: Admin3Destination[];
}

export const ADMIN3_WORKSPACES: Admin3Workspace[] = [
  {
    id: 'overview',
    label: 'ภาพรวม',
    labelEn: 'Overview',
    description: 'สถานะร้านที่ต้องรู้ก่อนเริ่มงาน',
    icon: LayoutDashboard,
    permission: 'dashboard:read',
    destinations: [
      {
        label: 'แดชบอร์ด',
        labelEn: 'Dashboard',
        href: '/management/dashboard',
        permission: 'dashboard:read',
        hint: 'ยอดขาย คิวงาน และสุขภาพร้าน',
      },
    ],
  },
  {
    id: 'orders',
    label: 'คำสั่งซื้อ',
    labelEn: 'Orders',
    description: 'รับคำสั่งซื้อ ตรวจการชำระ และส่งมอบ',
    icon: ShoppingCart,
    permission: 'orders:read',
    destinations: [
      {
        label: 'คำสั่งซื้อ',
        labelEn: 'Orders',
        href: '/management/orders',
        permission: 'orders:read',
        hint: 'รายการคำสั่งซื้อทั้งหมด',
      },
      {
        label: 'กระทบยอด',
        labelEn: 'Reconciliation',
        href: '/management/reconciliation',
        permission: 'orders:read',
        hint: 'เทียบยอดชำระกับคำสั่งซื้อ',
      },
    ],
  },
  {
    id: 'catalog',
    label: 'สินค้าและคลัง',
    labelEn: 'Products & inventory',
    description: 'สินค้า สต๊อก และรูปแบบการส่งมอบ',
    icon: Package,
    permission: 'products:read',
    destinations: [
      {
        label: 'สินค้า',
        labelEn: 'Products',
        href: '/management/products',
        permission: 'products:read',
        hint: 'แคตตาล็อกและราคา',
      },
      {
        label: 'คลังสินค้า',
        labelEn: 'Inventory',
        href: '/management/inventory',
        permission: 'inventory:read',
        hint: 'โค้ดและสต๊อกของแต่ละตัวเลือกสินค้า',
      },
      {
        label: 'เทมเพลตการส่งมอบ',
        labelEn: 'Delivery templates',
        href: '/management/delivery-templates',
        permission: 'templates:read',
        hint: 'รูปแบบข้อความที่ส่งให้ลูกค้า',
      },
      {
        label: 'หมวดหมู่',
        labelEn: 'Categories',
        href: '/management/categories',
        permission: 'categories:read',
        hint: 'โครงสร้างหมวดของร้าน',
      },
      {
        label: 'คำค้นหาเพิ่มเติม',
        labelEn: 'Search aliases',
        href: '/management/search-aliases',
        permission: 'products:read',
        hint: 'คำค้นหาและคำสะกดเพิ่มเติมสำหรับสินค้า',
      },
    ],
  },
  {
    id: 'finance',
    label: 'การเงิน',
    labelEn: 'Finance',
    description: 'เงินเข้า เงินออก และรายงานที่ตรวจสอบได้',
    icon: Wallet,
    permission: 'orders:read',
    destinations: [
      {
        label: 'การเงิน',
        labelEn: 'Finance',
        href: '/management/finance',
        permission: 'reports:read',
        hint: 'ยอดขาย เงินเข้า และกำไรที่ตรวจสอบได้',
      },
      {
        label: 'Analytics',
        labelEn: 'Analytics',
        href: '/management/analytics',
        permission: 'reports:read',
        hint: 'พฤติกรรมลูกค้าและช่องทางขาย',
      },
      {
        label: 'ประวัติเติมเงิน',
        labelEn: 'Top-ups',
        href: '/management/topups',
        permission: 'topups:read',
        hint: 'คำขอเติมเครดิตและการอนุมัติ',
      },
      {
        label: 'รายงาน',
        labelEn: 'Reports',
        href: '/management/reports',
        permission: 'reports:read',
        hint: 'ยอดขายและสรุปทางการเงิน',
      },
      {
        label: 'ยอดซื้อรายคน',
        labelEn: 'Customer sales',
        href: '/management/reports/customer-sales',
        permission: 'reports:read',
        hint: 'ยอดซื้อสะสมของแต่ละลูกค้า',
      },
      {
        label: 'สินค้าค้างสต๊อก',
        labelEn: 'Slow stock',
        href: '/management/reports/slow-stock',
        permission: 'reports:read',
        hint: 'สินค้าที่ขายช้า',
      },
    ],
  },
  {
    id: 'customers',
    label: 'ลูกค้า',
    labelEn: 'Customers',
    description: 'ข้อมูลลูกค้า คำขอ และสิทธิ์ความเป็นส่วนตัว',
    icon: Users,
    permission: 'customers:read',
    destinations: [
      {
        label: 'ลูกค้า',
        labelEn: 'Customers',
        href: '/management/customers',
        permission: 'customers:read',
        hint: 'บัญชี ประวัติ และสถานะ',
      },
      {
        label: 'คำขอ PDPA',
        labelEn: 'PDPA requests',
        href: '/management/pdpa',
        permission: 'pdpa:read',
        hint: 'คำขอเข้าถึงหรือลบข้อมูล',
      },
      {
        label: 'ตั๋วสนับสนุน',
        labelEn: 'Support tickets',
        href: '/management/tickets',
        permission: 'tickets:read',
        hint: 'ข้อความและคำถามจากลูกค้า',
      },
    ],
  },
  {
    id: 'marketing',
    label: 'การตลาด',
    labelEn: 'Marketing',
    description: 'โปรโมชันและคูปอง',
    icon: Megaphone,
    permission: 'promotions:read',
    destinations: [
      {
        label: 'ภาพรวมการตลาด',
        labelEn: 'Marketing overview',
        href: '/management/marketing',
        permission: 'promotions:read',
        hint: 'โปรโมชันและคูปองทั้งหมดในที่เดียว',
      },
      {
        label: 'คูปองส่วนลด',
        labelEn: 'Coupons',
        href: '/management/coupons',
        permission: 'coupons:read',
        hint: 'รหัสส่วนลดและเงื่อนไข',
      },
      {
        label: 'โปรโมชัน',
        labelEn: 'Promotions',
        href: '/management/promotions',
        permission: 'promotions:read',
        hint: 'แคมเปญและของแถม',
      },
    ],
  },
  {
    id: 'storefront',
    label: 'จัดการหน้าร้าน',
    labelEn: 'Storefront',
    description: 'หน้าตา เนื้อหา และภาพที่ลูกค้าเห็น',
    icon: Frame,
    permission: 'settings:read',
    destinations: [
      {
        label: 'เนื้อหาและหน้าตา',
        labelEn: 'Storefront content',
        href: '/management/storefront',
        relatedPaths: [
          '/management/storefront/artwork',
          '/management/promo-banner',
          '/management/product-frames',
          '/management/og-share',
          '/management/trust-badges',
          '/management/faq',
        ],
        permission: 'settings:read',
        hint: 'ภาพหมวดหมู่ ป๊อปอัปประกาศ แบนเนอร์โปรโมชัน แถบประกาศ คำถามที่พบบ่อย (FAQ) ป้ายความน่าเชื่อถือ กรอบรูปสินค้า ธีม รูปแชร์ลิงก์ (OG)',
      },
    ],
  },
  {
    id: 'settings',
    label: 'ตั้งค่า',
    labelEn: 'Settings',
    description: 'บัญชีทีม การตรวจสอบ และการตั้งค่าระบบ',
    icon: Settings,
    permission: 'settings:read',
    destinations: [
      {
        label: 'ตั้งค่า',
        labelEn: 'Settings',
        href: '/management/settings',
        permission: 'settings:read',
        hint: 'การชำระเงิน การจัดส่ง และความปลอดภัย',
      },
      {
        label: 'ข้อมูลระบบ',
        labelEn: 'System information',
        href: '/management/patch-notes',
        permission: 'settings:read',
        hint: 'เวอร์ชันที่ให้บริการและบันทึกแพตช์ · Release notes',
      },
      {
        label: 'พนักงาน',
        labelEn: 'Staff',
        href: '/management/staff',
        permission: 'staff:read',
        hint: 'บัญชีทีมและบทบาท',
      },
      {
        label: 'Audit Log',
        labelEn: 'Audit log',
        href: '/management/audit',
        permission: 'audit:read',
        hint: 'ประวัติการกระทำในระบบ',
      },
    ],
  },
];

/** Every destination in document order. */
export function admin3Destinations(
  workspaces: Admin3Workspace[] = ADMIN3_WORKSPACES,
): Admin3Destination[] {
  return workspaces.flatMap((workspace) => workspace.destinations);
}

/** Every href the model can open, for reachability checks. */
export function admin3Hrefs(workspaces: Admin3Workspace[] = ADMIN3_WORKSPACES): string[] {
  return admin3Destinations(workspaces).map((destination) => destination.href);
}

/**
 * The workspaces a role may open, each pruned to reachable destinations.
 *
 * Pruning uses the role's permission set, not the workspace's declared
 * permission: a finance viewer holds `orders:read` but not `topups:read`, so
 * the finance workspace survives with Reports only.
 */
export function visibleWorkspaces(
  role: AdminRole,
  workspaces: Admin3Workspace[] = ADMIN3_WORKSPACES,
): Admin3Workspace[] {
  const out: Admin3Workspace[] = [];
  for (const workspace of workspaces) {
    const destinations = workspace.destinations.filter((destination) =>
      roleHasPermission(role, destination.permission),
    );
    if (destinations.length === 0) continue;
    out.push({ ...workspace, destinations });
  }
  return out;
}

/** Hrefs a role can actually reach — the input to active-state resolution. */
export function visibleWorkspaceHrefs(role: AdminRole): string[] {
  return admin3Hrefs(visibleWorkspaces(role));
}

function matchedPath(pathname: string, destination: Admin3Destination): string | undefined {
  return [destination.href, ...(destination.relatedPaths ?? [])]
    .filter((href) => routeMatches(pathname, href))
    .sort((a, b) => b.length - a.length)[0];
}

/** The workspace that owns the active destination. */
export function workspaceForPath(
  pathname: string | null,
  workspaces: Admin3Workspace[] = ADMIN3_WORKSPACES,
): Admin3Workspace | null {
  const destination = activeDestination(pathname, workspaces);
  return workspaces.find((workspace) => workspace.destinations.some((item) => item === destination)) ?? null;
}

/** The destination that owns the current route or its closest parent. */
export function activeDestination(
  pathname: string | null,
  workspaces: Admin3Workspace[] = ADMIN3_WORKSPACES,
): Admin3Destination | null {
  if (!pathname) return null;
  let best: Admin3Destination | null = null;
  let bestLength = 0;
  for (const destination of admin3Destinations(workspaces)) {
    const href = matchedPath(pathname, destination);
    if (href && href.length > bestLength) {
      best = destination;
      bestLength = href.length;
    }
  }
  return best;
}

/** Where a workspace header links: its first reachable destination. */
export function workspaceHref(workspace: Admin3Workspace): string | null {
  return workspace.destinations[0]?.href ?? null;
}

/** True when `pathname` sits anywhere inside the workspace. */
export function workspaceContains(workspace: Admin3Workspace, pathname: string | null): boolean {
  if (!pathname) return false;
  return workspace.destinations.some((destination) => matchedPath(pathname, destination));
}

/** What a workspace link announces via aria-current. */
export function workspaceAriaCurrent(
  pathname: string | null,
  workspace: Admin3Workspace,
): 'page' | 'location' | undefined {
  if (!workspaceContains(workspace, pathname)) return undefined;
  const href = workspaceHref(workspace);
  if (href && pathname === href) return 'page';
  return 'location';
}

/** A destination plus the workspace it belongs to, for search results. */
export interface Admin3SearchHit {
  workspaceId: Admin3WorkspaceId;
  workspaceLabel: string;
  destination: Admin3Destination;
}

/**
 * Menu search. Matches the Thai label, the English label, the hint and the
 * URL, in that priority order, so typing "inv" finds คลังสินค้า.
 */
export function searchAdmin3(
  role: AdminRole,
  query: string,
  workspaces: Admin3Workspace[] = visibleWorkspaces(role),
): Admin3SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: Array<Admin3SearchHit & { score: number }> = [];
  for (const workspace of workspaces) {
    for (const destination of workspace.destinations) {
      const haystacks: Array<[string, number]> = [
        [destination.label, 0],
        [destination.labelEn, 1],
        [workspace.label, 2],
        [workspace.labelEn, 3],
        [destination.hint ?? '', 4],
        [destination.href, 5],
        [(destination.relatedPaths ?? []).join(' '), 6],
      ];
      const match = haystacks.find(([text]) => text.toLowerCase().includes(needle));
      if (!match) continue;
      hits.push({
        workspaceId: workspace.id,
        workspaceLabel: workspace.label,
        destination,
        score: match[1] ?? 9,
      });
    }
  }
  return hits
    .sort((a, b) => a.score - b.score || a.destination.label.localeCompare(b.destination.label))
    .map(({ workspaceId, workspaceLabel, destination }) => ({
      workspaceId,
      workspaceLabel,
      destination,
    }));
}

/** Breadcrumb trail for a pathname: workspace → destination → (deeper page). */
export function admin3Breadcrumbs(pathname: string | null): { label: string; href?: string }[] {
  const workspace = workspaceForPath(pathname);
  if (!workspace) return [];
  const destination = activeDestination(pathname, [workspace]);
  const trail: { label: string; href?: string }[] = [{ label: workspace.label }];
  if (destination) {
    const exact = pathname === destination.href;
    trail.push({
      label: destination.label,
      ...(exact ? {} : { href: destination.href }),
    });
  }
  return trail;
}

/** Kept as a named re-export so pages can test the same matching rule. */
export { routeMatches };
