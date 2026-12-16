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
 *
 * Identity: `staffRole` is a page placeholder (most pages pass super_admin),
 * never a verified role. The rail and the menu search wait for
 * `/api/v1/auth/admin/me`. If that call fails, the shell reuses the role it
 * verified earlier in THIS tab session (sessionStorage) — never the page prop —
 * and otherwise shows a recoverable error instead of a guessed menu.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { Admin3Sidebar } from './Admin3Sidebar';
import { Admin3TopBar } from './Admin3TopBar';
import { BrandImage } from '@/components/brand/BrandImage';
import { useToast } from '@/hooks/useToast';
import { adminFetch, logoutAdminSession } from '@/lib/adminSession';
import {
  cacheVerifiedIdentity,
  clearVerifiedIdentity,
  readVerifiedIdentity,
  type VerifiedIdentity,
} from '@/lib/admin3Identity';
import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';

const SIDEBAR_COLLAPSED_KEY = 'nk_admin3_sidebar_collapsed';
/**
 * Where the rail starts compact, as the approved V2 prototype does: at tablet
 * widths (≤ 1040 px) the 66 px icon rail is the default, and a desktop starts
 * expanded. An explicit toggle is remembered and wins over this default.
 */
const TABLET_RAIL_QUERY = '(max-width: 1040px)';

export interface Admin3ShellProps {
  children: React.ReactNode;
  /** Pre-/me placeholder only; the real name from /me wins. */
  staffName?: string;
  /** Placeholder only. Never rendered as a role before /me verifies one. */
  staffRole: AdminRole;
  notificationCount?: number;
  breadcrumbs?: { label: string; href?: string }[];
  className?: string;
}

type IdentityState =
  | { status: 'pending' }
  | { status: 'ready'; identity: VerifiedIdentity }
  | { status: 'error' };

export function Admin3Shell({
  children,
  staffName: staffNameProp,
  staffRole: staffRoleProp,
  notificationCount = 0,
  breadcrumbs,
  className,
}: Admin3ShellProps): React.JSX.Element {
  const router = useRouter();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [identityState, setIdentityState] = useState<IdentityState>({ status: 'pending' });
  const [attempt, setAttempt] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    } catch {
      /* storage unavailable — fall through to the width default */
    }
    if (stored === '1') setSidebarCollapsed(true);
    else if (stored === '0') setSidebarCollapsed(false);
    else setSidebarCollapsed(window.matchMedia(TABLET_RAIL_QUERY).matches);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIdentityState({ status: 'pending' });

    const keepVerifiedRoleOrFail = (): void => {
      const cached = readVerifiedIdentity();
      if (cached) setIdentityState({ status: 'ready', identity: cached });
      else setIdentityState({ status: 'error' });
    };

    adminFetch('/api/v1/auth/admin/me')
      .then(async (response) => {
        if (cancelled) return;
        if (response.ok) {
          const data = (await response.json()) as {
            fullName?: string | null;
            email?: string | null;
            role?: string | null;
          };
          if (typeof data.role === 'string' && data.role.length > 0) {
            const next: VerifiedIdentity = {
              fullName: data.fullName ?? data.email ?? 'แอดมิน',
              role: data.role as AdminRole,
            };
            cacheVerifiedIdentity(next);
            setIdentityState({ status: 'ready', identity: next });
            return;
          }
          // A 200 without a role is not a verification.
          keepVerifiedRoleOrFail();
          return;
        }
        // 401/403 mean the session is no longer valid: a cached role must not
        // cover that. 5xx/429 are transient, so an already-verified role in
        // this tab still holds.
        if (response.status >= 500 || response.status === 429) keepVerifiedRoleOrFail();
        else setIdentityState({ status: 'error' });
      })
      .catch(() => {
        if (!cancelled) keepVerifiedRoleOrFail();
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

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

  const retryIdentity = useCallback(() => setAttempt((n) => n + 1), []);

  const handleLogout = useCallback(async (): Promise<void> => {
    setLoggingOut(true);
    if (!(await logoutAdminSession())) {
      toast.error('ออกจากระบบจัดการร้านไม่สำเร็จ กรุณาลองอีกครั้ง');
      setLoggingOut(false);
      return;
    }
    clearVerifiedIdentity();
    router.replace('/management/login');
  }, [router, toast]);

  if (identityState.status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-base p-6">
        <div className="w-full max-w-md rounded-[12px] border border-line-subtle bg-surface p-6 shadow-clay-lg">
          <div className="mb-3 flex items-center gap-2">
            <BrandImage asset="mascot-base" sizes="32px" className="h-8 w-8" />
            <span className="font-display text-[17px] font-semibold text-fg">Nong-Kati</span>
          </div>
          <h1 className="flex items-center gap-2 text-base font-semibold text-fg">
            <ShieldAlert size={18} strokeWidth={1.5} aria-hidden="true" />
            ตรวจสอบสิทธิ์ไม่สำเร็จ
          </h1>
          <p className="mt-2 text-sm text-fg-muted" role="alert">
            เราไม่สามารถยืนยันสิทธิ์ของเซสชันนี้ได้ ระบบจึงไม่แสดงเมนูที่ยังไม่ยืนยัน
            ลองอีกครั้ง หรือออกจากระบบแล้วเข้าสู่ระบบใหม่
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={retryIdentity}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-surface-brand-subtle px-3 py-2 text-sm font-medium text-fg-brand"
            >
              <RefreshCw size={15} strokeWidth={1.5} aria-hidden="true" />
              ลองอีกครั้ง
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-sm font-medium text-fg-muted hover:bg-surface"
            >
              <LogOut size={15} strokeWidth={1.5} aria-hidden="true" />
              ออกจากระบบ
            </button>
            <Link
              href="/management/login"
              className="inline-flex items-center rounded-[8px] px-3 py-2 text-sm text-fg-placeholder hover:text-fg"
            >
              ไปหน้าเข้าสู่ระบบ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const identity = identityState.status === 'ready' ? identityState.identity : null;
  const staffRole: AdminRole | null = identity?.role ?? null;
  const staffName = identity?.fullName ?? staffNameProp ?? 'แอดมิน';

  return (
    <div className="admin-shell relative flex h-screen overflow-hidden bg-surface-base">
      {staffRole ? (
        <Admin3Sidebar
          role={staffRole}
          collapsed={sidebarCollapsed}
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
          sidebarCollapsed={sidebarCollapsed}
          onToggleRail={toggleSidebar}
        />

        {/* Skip link: the first Tab stop of every admin page. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-[6px] focus:bg-surface-elevated focus:px-3 focus:py-2 focus:text-sm focus:text-fg"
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
          <div className="mx-auto w-full max-w-[1510px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
