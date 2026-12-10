'use client';

/**
 * Admin 3.0 shell — sidebar + top bar + content frame.
 *
 * It replaces the classic `AdminShell` as the chrome every admin page renders,
 * but NOT the pages themselves: the public props are the same shape, so the
 * ~29 existing pages keep their own content and route. Phase 01 does not
 * re-implement workspace bodies.
 *
 * Why the shell is page-mounted (unchanged from the classic shell): moving it
 * into `app/management/layout.tsx` would be a larger change than this phase
 * needs. The rail preference therefore lives in localStorage, so collapsing it
 * survives navigation and reload.
 *
 * Permission boundary: the role decides what the MENU shows. It never decides
 * what the server allows — every route keeps `checkPermission` in
 * `src/lib/rbac.ts`.
 */

import { useCallback, useEffect, useState } from 'react';
import { Admin3Sidebar } from './Admin3Sidebar';
import { Admin3TopBar } from './Admin3TopBar';
import { adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';

const SIDEBAR_COLLAPSED_KEY = 'nk_admin3_sidebar_collapsed';

export interface Admin3ShellProps {
  children: React.ReactNode;
  /** Pre-/me placeholder only; the real name from /me wins. */
  staffName?: string;
  staffRole: AdminRole;
  notificationCount?: number;
  breadcrumbs?: { label: string; href?: string }[];
  className?: string;
}

export function Admin3Shell({
  children,
  staffName: staffNameProp,
  staffRole: staffRoleProp,
  notificationCount = 0,
  breadcrumbs,
  className,
}: Admin3ShellProps): React.JSX.Element {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profile, setProfile] = useState<{ fullName: string; role: AdminRole } | null>(null);
  // Pages pass a placeholder role (most of them pass super_admin). The rail
  // must not paint from that guess: a finance viewer would see all eight
  // workspaces for a moment before /me pruned them. Resolve the live role
  // first, and fall back to the page prop only when /me cannot answer.
  const [roleResolved, setRoleResolved] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1') setSidebarCollapsed(true);
    } catch {
      /* storage unavailable — stay expanded */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/v1/auth/admin/me')
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data?.role) {
          setProfile({ fullName: data.fullName ?? data.email, role: data.role as AdminRole });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setRoleResolved(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Global support badge: cheap poll, paused while the tab is hidden, and it
  // can never break the shell.
  const [supportUnread, setSupportUnread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const refresh = async (): Promise<void> => {
      if (document.visibilityState === 'hidden') return;
      try {
        const response = await adminFetch('/api/v1/admin/tickets/unread');
        if (!response.ok) return;
        const data = (await response.json()) as { unread?: number };
        if (!cancelled) setSupportUnread(Math.max(0, Number(data.unread ?? 0) || 0));
      } catch {
        /* badge only */
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    const onVisible = (): void => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const staffName = profile?.fullName ?? staffNameProp ?? 'แอดมิน';
  const staffRole = profile?.role ?? staffRoleProp;

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        /* the collapse still applies for this mount */
      }
      return next;
    });
  }, []);

  return (
    <div className="admin-shell flex h-screen overflow-hidden bg-surface-base">
      {roleResolved ? (
        <Admin3Sidebar
          role={staffRole}
          collapsed={sidebarCollapsed}
          onToggle={toggleSidebar}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />
      ) : (
        <aside
          aria-hidden="true"
          className="hidden w-[var(--admin-rail-w)] shrink-0 border-r border-line-subtle bg-surface-nav md:block"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Admin3TopBar
          staffName={staffName}
          staffRole={staffRole}
          notificationCount={notificationCount + supportUnread}
          {...(breadcrumbs ? { breadcrumbs } : {})}
          onSidebarToggle={() => setMobileNavOpen(true)}
        />

        {/* Skip link: the first Tab stop of every admin page. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface-elevated focus:px-3 focus:py-2 focus:text-sm focus:text-fg"
        >
          ข้ามไปยังเนื้อหา
        </a>

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            'flex-1 overflow-y-auto p-[var(--admin-gutter-mobile)] outline-none md:p-[var(--admin-gutter)]',
            className,
          )}
        >
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
