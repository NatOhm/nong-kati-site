'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminSidebar } from './AdminSidebar';
import { AdminTopBar } from './AdminTopBar';
import { adminFetch } from '@/lib/adminSession';
import { cn } from '@/utils/cn';
import type { AdminRole } from '@/types/auth';

/**
 * Where the collapsed-rail preference is stored.
 *
 * This shell is rendered by each admin page rather than by the route layout, so
 * React state dies at every navigation: collapsing the rail and then clicking
 * anything snapped it straight back open. The rail is a stored preference
 * rather than view state, so localStorage owns it — the one store that
 * outlives both the remount and a reload. Moving the shell into
 * src/app/management/layout.tsx would also fix it, but only by editing ~17
 * pages to drop their own wrapper, which is a far larger change than the bug
 * warrants.
 */
const SIDEBAR_COLLAPSED_KEY = 'nk_admin_sidebar_collapsed';

export interface AdminShellProps {
  children: React.ReactNode;
  /**
   * Pre-/me placeholder ONLY. Pages used to hardcode "Founder" here — a fake
   * identity that flashed on every load and stuck permanently if /me failed
   * (review 2026-10-24). Omit it: the signed-in admin's real name from /me
   * wins, and until then the neutral "แอดมิน" shows instead of a lie.
   */
  staffName?: string;
  staffRole: AdminRole;
  notificationCount?: number;
  breadcrumbs?: { label: string; href?: string }[];
  className?: string;
}

/**
 * 05-components.md §1.7 — Admin Shell.
 * Wraps admin pages with sidebar + top bar.
 */
export function AdminShell({
  children,
  staffName: staffNameProp,
  staffRole: staffRoleProp,
  notificationCount = 0,
  breadcrumbs,
  className,
}: AdminShellProps): React.JSX.Element {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Restored after mount rather than during the initial state so the
  // server-rendered markup stays deterministic (reading storage during render
  // would desynchronise hydration).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1') setSidebarCollapsed(true);
    } catch {
      /* storage unavailable (private mode, disabled) — stay expanded */
    }
  }, []);
  // Mobile drawer (< md): the fixed rail used to pin itself over the whole
  // phone viewport, squeezing the page content to a sliver (visual audit
  // 2026-09-28) — the hamburger now opens the sidebar as an off-canvas
  // drawer instead.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Pages may pass static props; the signed-in admin's real identity (from
  // the DB via /me) wins once loaded. Keeps role-gated sidebar/nav accurate
  // for limited accounts without every page fetching its own profile.
  const [profile, setProfile] = useState<{ fullName: string; role: AdminRole } | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminFetch('/api/v1/auth/admin/me')
      .then(async (r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.role) {
          setProfile({ fullName: data.fullName ?? data.email, role: data.role as AdminRole });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Global support badge. The tickets page has its own per-ticket unread
   * markers; this is the one every OTHER management page shows (top-bar bell),
   * so an admin editing products still notices a customer reply. Polling is
   * cheap, 30s, and pauses while the tab is hidden.
   */
  const [supportUnread, setSupportUnread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const refresh = async (): Promise<void> => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await adminFetch('/api/v1/admin/tickets/unread');
        if (!res.ok) return;
        const data = (await res.json()) as { unread?: number };
        if (!cancelled) setSupportUnread(Math.max(0, Number(data.unread ?? 0) || 0));
      } catch {
        /* a badge must never break the shell */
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
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable — the collapse still applies for this mount */
    }
  }, [sidebarCollapsed]);

  return (
    <div className="admin-shell flex h-screen overflow-hidden bg-surface-base">
      {/* Sidebar — rail on md+, off-canvas drawer below md */}
      <AdminSidebar
        role={staffRole}
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      {/* Main content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <AdminTopBar
          staffName={staffName}
          staffRole={staffRole}
          notificationCount={notificationCount + supportUnread}
          breadcrumbs={breadcrumbs ?? []}
          onSidebarToggle={() => setMobileNavOpen(true)}
        />

        {/* Page content */}
        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            // Shell gutter from the admin scope (B02): 16px on phones, 24px from md.
            'flex-1 overflow-y-auto p-[var(--admin-gutter-mobile)] outline-none md:p-[var(--admin-gutter)]',
            className,
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
