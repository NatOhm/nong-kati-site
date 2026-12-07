'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, LogOut, Menu, Store } from 'lucide-react';
import { clearAdminSession } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';
import { ThemeToggle } from './ThemeToggle';
import { ReleaseBadge } from './ReleaseBadge';

export interface AdminTopBarProps {
  staffName: string;
  staffRole: AdminRole;
  notificationCount?: number;
  breadcrumbs?: { label: string; href?: string }[];
  onSidebarToggle?: () => void;
  className?: string;
}

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  catalogue_manager: 'Catalogue Manager',
  order_manager: 'Order Manager',
  finance_viewer: 'Finance Viewer',
  support_agent: 'Support Agent',
  marketing_manager: 'Marketing Manager',
};

/**
 * 05-components.md §1.9 — Admin Top Bar.
 * Shows breadcrumbs, notifications, user info, and logout.
 */
export function AdminTopBar({
  staffName,
  staffRole,
  notificationCount = 0,
  breadcrumbs,
  onSidebarToggle,
  className,
}: AdminTopBarProps): React.JSX.Element {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  /**
   * Logout (production review, Medium): the old handler fired the revocation
   * fetch fire-and-forget and navigated immediately — a throttled/dropped
   * request left the stolen-or-copied refresh token server-valid while the
   * UI claimed success. Now the revocation is AWAITED (bounded) before any
   * local cleanup/navigation, with a keepalive fallback for unload races.
   */
  const handleLogout = useCallback(async (): Promise<void> => {
    setLoggingOut(true);
    // Cookie session (security review CRITICAL-1): the refresh credential
    // rides in its HttpOnly cookie — revoke server-side (awaited, bounded
    // inside the helper) and let the response clear the cookies. No token
    // was ever JS-readable to begin with.
    await clearAdminSession();
    localStorage.removeItem('nk_admin_email');
    router.push('/management/login');
  }, [router]);

  return (
    <header
      className={cn(
        'flex h-[var(--admin-bar-h)] items-center justify-between border-b border-line-subtle bg-surface-base px-4 md:px-[var(--admin-gutter)]',
        className,
      )}
    >
      <div className="flex items-center gap-4">
        {/* Mobile sidebar toggle */}
        <button
          onClick={onSidebarToggle}
          className="rounded p-1 text-fg-placeholder hover:bg-surface hover:text-fg md:hidden"
          aria-label="เปิดเมนู"
        >
          <Menu size={20} strokeWidth={1.5} />
        </button>

        {/* Breadcrumbs */}
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumbs" className="hidden md:block">
            <ol className="flex items-center gap-1 text-sm">
              {breadcrumbs.map((crumb, idx) => (
                <li key={idx} className="flex items-center gap-1">
                  {idx > 0 && <span className="text-clay-400">/</span>}
                  {crumb.href ? (
                    <a href={crumb.href} className="text-fg-placeholder hover:text-fg-brand">
                      {crumb.label}
                    </a>
                  ) : (
                    <span className="text-fg-secondary">{crumb.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
      </div>

      <div className="flex items-center gap-4">
        {/* Release identity — visible on EVERY admin page (this header sits
            inside AdminShell). `responsive` drops the commit half below sm so
            the 390px header can still hold the bell and logout. */}
        <ReleaseBadge variant="chip" commit="responsive" />

        {/* Client ask: quick jump back to the storefront. */}
        <Link
          href="/"
          className="rounded p-1.5 text-fg-placeholder hover:bg-surface hover:text-fg"
          aria-label="กลับหน้าร้าน"
          title="กลับหน้าร้าน"
        >
          <Store size={18} strokeWidth={1.5} />
        </Link>

        {/* Light/dark toggle — admin follows the sitewide theme */}
        <ThemeToggle />

        {/* Notifications — opens the customer conversations the count comes
            from (the badge is global; the per-ticket markers live there). */}
        <Link
          href="/management/tickets"
          className="relative rounded p-1.5 text-fg-placeholder hover:bg-surface hover:text-fg"
          aria-label={`การแจ้งเตือน (${notificationCount})`}
          title="เปิดข้อความลูกค้า"
        >
          <Bell size={18} strokeWidth={1.5} />
          {notificationCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-crimson-500 text-[10px] font-bold text-white">
              {notificationCount > 9 ? '9+' : notificationCount}
            </span>
          )}
        </Link>

        {/* User info — md→lg on 2026-10-29: the release chip adds 144px to
            this row, and between 768–1023px the name wrapped to two lines and
            spilled past the 56px bar. Below lg the role still reads in the
            sidebar's gated nav and the chip stays, which is the worse of the
            two to lose. */}
        <div className="hidden items-center gap-2 lg:flex">
          <div className="text-right">
            <p className="text-sm font-medium text-fg">{staffName}</p>
            <p className="text-xs text-fg-placeholder">{ROLE_LABELS[staffRole]}</p>
          </div>
        </div>

        {/* Logout */}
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
