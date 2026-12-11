'use client';

/**
 * Admin 3.0 top bar — laid out from the approved V2 prototype.
 *
 * The prototype draws one row on the paper surface: the rail toggle, the
 * breadcrumb, then menu search, the notification count and the signed-in
 * account. Every control is a 34 px outlined square with an 8 px radius, and
 * the account is an avatar plus name and role. The secondary operational
 * controls (theme, storefront, sign-out) keep the same square so the row reads
 * as one set.
 *
 * Permission boundary: the role here is the one `/me` verified. The bar never
 * decides what the server allows — every route keeps `checkPermission`.
 */

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Store } from 'lucide-react';

import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { clearAdminSession } from '@/lib/adminSession';
import { clearVerifiedIdentity } from '@/lib/admin3Identity';
import { admin3Breadcrumbs } from '@/lib/adminWorkspaces';
import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';
import { NavSearch } from './NavSearch';

export interface Admin3TopBarProps {
  staffName: string;
  /** null until `/me` verifies a role: no role label and no menu search then. */
  staffRole: AdminRole | null;
  notificationCount?: number;
  /** Page-supplied trail. When omitted the workspace trail is derived. */
  breadcrumbs?: { label: string; href?: string }[];
  /** Opens the off-canvas drawer below `md`. */
  onSidebarToggle?: () => void;
  /** Desktop rail state; the toggle only renders when its handler is given. */
  sidebarCollapsed?: boolean;
  onToggleRail?: () => void;
  className?: string;
}

export const ADMIN3_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  catalogue_manager: 'Catalogue Manager',
  order_manager: 'Order Manager',
  finance_viewer: 'Finance Viewer',
  support_agent: 'Support Agent',
  marketing_manager: 'Marketing Manager',
};

/** One control shape for the whole row, as the prototype draws it. */
const SQUARE =
  'grid h-[35px] w-[35px] shrink-0 place-items-center rounded-[8px] border border-line-subtle bg-surface text-fg-muted transition-colors hover:bg-surface-base hover:text-fg';

export function Admin3TopBar({
  staffName,
  staffRole,
  notificationCount = 0,
  breadcrumbs,
  onSidebarToggle,
  sidebarCollapsed = false,
  onToggleRail,
  className,
}: Admin3TopBarProps): React.JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);

  const trail = breadcrumbs && breadcrumbs.length > 0 ? breadcrumbs : admin3Breadcrumbs(pathname);
  const initial = staffName.trim().slice(0, 1) || 'ก';

  const handleLogout = useCallback(async (): Promise<void> => {
    setLoggingOut(true);
    // Await the server-side revocation before clearing local state, the same
    // rule the classic shell follows: a dropped request must not look like a
    // successful logout.
    await clearAdminSession();
    // A signed-out tab must not keep the role /me verified for it.
    clearVerifiedIdentity();
    localStorage.removeItem('nk_admin_email');
    router.push('/management/login');
  }, [router]);

  return (
    <header
      className={cn(
        'flex h-[var(--admin-bar-h)] shrink-0 items-center gap-3 border-b border-line-subtle bg-surface px-4 md:px-[var(--admin-gutter)]',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {onToggleRail && (
          <button
            type="button"
            onClick={onToggleRail}
            aria-label={sidebarCollapsed ? 'ขยาย sidebar' : 'ย่อ sidebar'}
            aria-pressed={sidebarCollapsed}
            className={cn(SQUARE, 'hidden md:grid')}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={17} strokeWidth={1.65} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={17} strokeWidth={1.65} aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onSidebarToggle}
          className={cn(SQUARE, 'md:hidden')}
          aria-label="เปิดเมนู"
        >
          <Menu size={18} strokeWidth={1.65} aria-hidden="true" />
        </button>

        <nav aria-label="เส้นทาง" className="hidden min-w-0 md:block">
          <ol className="flex items-center gap-1 text-[15px]">
            {trail.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1">
                {index > 0 && (
                  <span aria-hidden="true" className="text-fg-placeholder">
                    /
                  </span>
                )}
                {crumb.href ? (
                  <Link href={crumb.href} className="truncate text-fg-muted hover:text-fg">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="truncate font-semibold text-fg">
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-[9px]">
        {staffRole && <NavSearch role={staffRole} className="hidden sm:block" />}

        {/* Secondary controls step aside below `lg`, as the prototype hides its
            label-only tools under 850 px, so the breadcrumb keeps its room. */}
        <Link
          href="/"
          className={cn(SQUARE, 'hidden lg:grid')}
          aria-label="กลับหน้าร้าน"
          title="กลับหน้าร้าน"
        >
          <Store size={17} strokeWidth={1.65} aria-hidden="true" />
        </Link>

        <ThemeToggle className={cn(SQUARE, 'hidden lg:grid')} />

        <Link
          href="/management/tickets"
          className={cn(SQUARE, 'relative')}
          aria-label={`ข้อความลูกค้า (${notificationCount})`}
          title="เปิดข้อความลูกค้า"
        >
          <Bell size={17} strokeWidth={1.65} aria-hidden="true" />
          {notificationCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-crimson-500 px-1 text-[10px] font-bold leading-none text-white">
              {notificationCount > 9 ? '9+' : notificationCount}
            </span>
          )}
        </Link>

        {/* Identity + role: the role is the reason a button may be missing, so
            it stays visible from md up rather than hidden in a menu. */}
        <div className="hidden items-center gap-[7px] rounded-[8px] border border-line-subtle bg-surface py-1 pl-1 pr-2.5 md:flex">
          <span
            aria-hidden="true"
            className="grid h-[25px] w-[25px] shrink-0 place-items-center rounded-full bg-[var(--admin-avatar-bg)] text-xs font-bold text-[var(--admin-avatar-fg)]"
          >
            {initial}
          </span>
          <span className="hidden max-w-[11rem] leading-tight lg:block">
            <span className="block truncate text-sm font-semibold text-fg">{staffName}</span>
            <span className="block truncate text-[11px] text-fg-muted">
              {staffRole ? ADMIN3_ROLE_LABELS[staffRole] : 'กำลังตรวจสอบสิทธิ์…'}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className={cn(SQUARE, 'hover:text-fg-error disabled:opacity-50')}
          aria-label={loggingOut ? 'กำลังออกจากระบบ' : 'ออกจากระบบ'}
        >
          <LogOut size={17} strokeWidth={1.65} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
