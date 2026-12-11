'use client';

/**
 * Admin 3.0 top bar.
 *
 * Holds the five things every workspace needs: menu search, breadcrumbs, the
 * global support notification count, the signed-in identity with its role, and
 * logout. The breadcrumb trail comes from the workspace model, so a deep page
 * always shows the workspace it belongs to — the prototype's contextual
 * navigation without a second, hand-maintained list.
 */

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, LogOut, Menu, Store } from 'lucide-react';

import { ReleaseBadge } from '@/components/layout/ReleaseBadge';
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
  onSidebarToggle?: () => void;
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

export function Admin3TopBar({
  staffName,
  staffRole,
  notificationCount = 0,
  breadcrumbs,
  onSidebarToggle,
  className,
}: Admin3TopBarProps): React.JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);

  const trail = breadcrumbs && breadcrumbs.length > 0 ? breadcrumbs : admin3Breadcrumbs(pathname);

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
        'flex h-[var(--admin-bar-h)] shrink-0 items-center justify-between gap-3 border-b border-line-subtle bg-surface-base px-4 md:px-[var(--admin-gutter)]',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={onSidebarToggle}
          className="rounded p-1 text-fg-placeholder hover:bg-surface hover:text-fg md:hidden"
          aria-label="เปิดเมนู"
        >
          <Menu size={20} strokeWidth={1.5} />
        </button>

        <nav aria-label="เส้นทาง" className="hidden min-w-0 md:block">
          <ol className="flex items-center gap-1 text-sm">
            {trail.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                {index > 0 && (
                  <span aria-hidden="true" className="text-fg-placeholder">
                    /
                  </span>
                )}
                {crumb.href ? (
                  <Link href={crumb.href} className="truncate text-fg-placeholder hover:text-fg-brand">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="truncate font-medium text-fg">
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2 md:gap-3">
        {staffRole && <NavSearch role={staffRole} className="hidden sm:block" />}
        <ReleaseBadge variant="chip" commit="responsive" />

        <Link
          href="/"
          className="rounded p-1.5 text-fg-placeholder hover:bg-surface hover:text-fg"
          aria-label="กลับหน้าร้าน"
          title="กลับหน้าร้าน"
        >
          <Store size={18} strokeWidth={1.5} />
        </Link>

        <ThemeToggle />

        <Link
          href="/management/tickets"
          className="relative rounded p-1.5 text-fg-placeholder hover:bg-surface hover:text-fg"
          aria-label={`ข้อความลูกค้า (${notificationCount})`}
          title="เปิดข้อความลูกค้า"
        >
          <Bell size={18} strokeWidth={1.5} />
          {notificationCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-crimson-500 text-[10px] font-bold text-white">
              {notificationCount > 9 ? '9+' : notificationCount}
            </span>
          )}
        </Link>

        {/* Identity + role: the role is the reason a button may be missing, so
            it is always visible from md up rather than hidden in a menu. */}
        <div className="hidden items-center gap-2 md:flex">
          <div className="max-w-[10rem] text-right">
            <p className="truncate text-sm font-medium text-fg">{staffName}</p>
            <p className="truncate text-xs text-fg-placeholder">
              {staffRole ? ADMIN3_ROLE_LABELS[staffRole] : 'กำลังตรวจสอบสิทธิ์…'}
            </p>
          </div>
        </div>

        <button
          onClick={handleLogout}
          disabled={loggingOut}
          className="rounded p-1.5 text-fg-placeholder hover:bg-surface hover:text-fg-error disabled:opacity-50"
          aria-label={loggingOut ? 'กำลังออกจากระบบ' : 'ออกจากระบบ'}
        >
          <LogOut size={18} strokeWidth={1.5} />
        </button>
      </div>
    </header>
  );
}
