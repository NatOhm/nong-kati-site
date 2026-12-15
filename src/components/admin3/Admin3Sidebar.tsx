'use client';

/**
 * Admin 3.0 sidebar — the eight workspaces, with the active one expanded.
 *
 * Desktop rail (md+) collapses to icons; below md it is an off-canvas drawer
 * with the same focus rules as the classic sidebar: focus enters, Tab cycles
 * inside, Escape closes, focus returns to the opener, background does not
 * scroll.
 *
 * Permission-aware: `visibleWorkspaces(role)` prunes. Hiding is presentation
 * only — the server still answers 403 for a route the role may not open.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Store, X } from 'lucide-react';

import { BrandImage } from '@/components/brand/BrandImage';
import { ReleaseBadge } from '@/components/layout/ReleaseBadge';
import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';
import {
  type Admin3Workspace,
  type Admin3WorkspaceId,
  activeDestination,
  visibleWorkspaces,
  workspaceAriaCurrent,
  workspaceContains,
  workspaceHref,
} from '@/lib/adminWorkspaces';

const DRAWER_FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function drawerFocusables(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(DRAWER_FOCUSABLE)].filter((el) => {
    if (el.closest('[hidden]')) return false;
    return typeof el.checkVisibility === 'function' ? el.checkVisibility() : true;
  });
}

/**
 * Brand block — 36 px mascot on its cream plate, name and shop subtitle.
 * Copied from the approved prototype `.brand` rule: no divider under it, the
 * rail's own 22 px top padding is the whole offset.
 */
function Brand({ collapsed = false }: { collapsed?: boolean }): React.JSX.Element {
  return (
    <div className={cn('flex shrink-0 items-center gap-2.5', collapsed && 'justify-center')}>
      <Link
        href="/management/dashboard"
        aria-label="Nong-Kati Admin"
        className={cn(
          'flex min-w-0 items-center gap-2.5 rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fg-brand',
          collapsed && 'justify-center',
        )}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#edddca]">
          <BrandImage asset="mascot-base" sizes="36px" className="h-9 w-9" priority />
        </span>
        {!collapsed && (
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-[18px] font-semibold tracking-tight text-fg">
              Nong-Kati
            </span>
            <span className="block truncate text-[11px] text-fg-muted">จัดการร้านค้า</span>
          </span>
        )}
      </Link>
    </div>
  );
}

interface WorkspaceProps {
  workspace: Admin3Workspace;
  pathname: string | null;
  open: boolean;
  onToggle: (id: Admin3WorkspaceId) => void;
  onNavigate?: () => void;
  collapsed?: boolean;
}

function WorkspaceNode({
  workspace,
  pathname,
  open,
  onToggle,
  onNavigate,
  collapsed = false,
}: WorkspaceProps): React.JSX.Element | null {
  const href = workspaceHref(workspace);
  if (!href) return null;
  const Icon = workspace.icon;
  const current = workspaceAriaCurrent(pathname, workspace);
  const active = current !== undefined;
  const selected = activeDestination(pathname, [workspace]);

  if (collapsed) {
    return (
      <li>
        <Link
          href={href}
          aria-current={current}
          aria-label={workspace.label}
          title={workspace.label}
          className={cn(
            'flex h-10 items-center justify-center rounded-[8px] transition-colors',
            active
              ? 'bg-[var(--admin-nav-active-bg)] text-[var(--admin-nav-active-fg)]'
              : 'text-fg-muted hover:bg-[var(--admin-nav-hover-bg)] hover:text-fg',
          )}
        >
          <Icon size={20} strokeWidth={1.65} aria-hidden="true" />
        </Link>
      </li>
    );
  }

  return (
    <li>
      <div
        className={cn(
          'flex items-center rounded-[8px] transition-colors',
          active
            ? 'bg-[var(--admin-nav-active-bg)] text-[var(--admin-nav-active-fg)]'
            : 'text-fg-muted hover:bg-[var(--admin-nav-hover-bg)] hover:text-fg',
        )}
      >
        <Link
          href={href}
          {...(onNavigate ? { onClick: onNavigate } : {})}
          aria-current={current}
          className="flex min-w-0 flex-1 items-center gap-[11px] px-[11px] py-[10px] text-[15px] font-semibold"
        >
          <Icon
            size={19}
            strokeWidth={1.65}
            aria-hidden="true"
            className={active ? 'text-[var(--admin-nav-active-fg)]' : undefined}
          />
          <span className="truncate">{workspace.label}</span>
        </Link>
        <button
          type="button"
          onClick={() => onToggle(workspace.id)}
          aria-expanded={open}
          aria-controls={`admin3-panel-${workspace.id}`}
          aria-label={`${open ? 'ย่อ' : 'ขยาย'}เมนู ${workspace.label}`}
          className="shrink-0 rounded-[6px] p-1.5 pr-2.5 text-fg-placeholder hover:text-fg"
        >
          <ChevronDown
            size={14}
            strokeWidth={1.5}
            aria-hidden="true"
            className={cn('transition-transform', open && 'rotate-180')}
          />
        </button>
      </div>
      <ul
        id={`admin3-panel-${workspace.id}`}
        hidden={!open}
        className="mt-1 space-y-0.5 pb-1 pl-2"
      >
        {workspace.destinations.map((destination) => {
          const isPage = pathname === destination.href;
          const isLocation = !isPage && selected === destination;
          return (
            <li key={destination.href}>
              <Link
                href={destination.href}
                {...(onNavigate ? { onClick: onNavigate } : {})}
                aria-current={isPage ? 'page' : isLocation ? 'location' : undefined}
                className={cn(
                  'flex items-center rounded-[6px] border-l-2 py-1.5 pl-[9px] pr-2 text-[13px] transition-colors',
                  // The approved V2 selection is a warm filled row, not a plain
                  // text colour: it has to read as "you are here" from across
                  // the room, in the expanded rail too.
                  isPage
                    ? 'border-l-[var(--admin-nav-active-fg)] bg-[var(--admin-nav-active-bg)] font-semibold text-[var(--admin-nav-active-fg)]'
                    : isLocation
                      ? 'border-l-transparent font-medium text-fg hover:bg-[var(--admin-nav-hover-bg)]'
                      : 'border-l-transparent text-fg-muted hover:bg-[var(--admin-nav-hover-bg)] hover:text-fg',
                )}
              >
                <span className="truncate">{destination.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function SidebarNav({
  role,
  collapsed,
  onNavigate,
}: {
  role: AdminRole;
  collapsed: boolean;
  onNavigate?: () => void;
}): React.JSX.Element {
  const pathname = usePathname();
  const workspaces = useMemo(() => visibleWorkspaces(role), [role]);
  const activeId = useMemo(() => {
    return workspaces.find((workspace) => workspaceContains(workspace, pathname))?.id ?? null;
  }, [workspaces, pathname]);

  const [openIds, setOpenIds] = useState<Set<Admin3WorkspaceId>>(
    () => new Set(activeId ? [activeId] : []),
  );

  // Navigating re-opens the workspace the user is standing in, even if they
  // closed it earlier; it never closes the others by itself.
  useEffect(() => {
    if (!activeId) return;
    setOpenIds((prev) => (prev.has(activeId) ? prev : new Set(prev).add(activeId)));
  }, [activeId]);

  const toggle = (id: Admin3WorkspaceId) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Contextual navigation: the current destination's neighbours only. It sits
  // above the workspace list so a long menu never hides where you are.
  return (
    <nav aria-label="เมนูแอดมิน" className="flex-1 overflow-y-auto">
      <ul className="space-y-[5px]">
        {workspaces.map((workspace) => (
          <WorkspaceNode
            key={workspace.id}
            workspace={workspace}
            pathname={pathname}
            open={openIds.has(workspace.id)}
            onToggle={toggle}
            {...(onNavigate ? { onNavigate } : {})}
            collapsed={collapsed}
          />
        ))}
      </ul>
    </nav>
  );
}

export interface Admin3SidebarProps {
  role: AdminRole;
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  className?: string;
}

export function Admin3Sidebar({
  role,
  collapsed,
  mobileOpen,
  onCloseMobile,
  className,
}: Admin3SidebarProps): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const prevOpenRef = useRef(mobileOpen);
  const shown = mobileOpen || closing;

  useEffect(() => {
    if (!mobileOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => panelRef.current?.focus());

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const stops = drawerFocusables(panel);
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) return;
      const activeEl = document.activeElement;
      const outside = !activeEl || !panel.contains(activeEl) || activeEl === panel;
      if (event.shiftKey) {
        if (outside || activeEl === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (outside || activeEl === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [mobileOpen, onCloseMobile]);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = mobileOpen;
    if (!wasOpen || mobileOpen) return;
    setClosing(true);
    const timer = setTimeout(() => setClosing(false), 700);
    return () => clearTimeout(timer);
  }, [mobileOpen]);

  useEffect(() => {
    if (mobileOpen) setClosing(false);
  }, [mobileOpen]);

  const pathname = usePathname();
  const prevPathRef = useRef(pathname);
  useEffect(() => {
    if (mobileOpen && prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      onCloseMobile();
    }
  }, [pathname, mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Padding, gap and the missing divider follow the prototype `.layout`
          and `aside` rules: 22 px top, 13 px sides, 24 px between blocks. */}
      <aside
        className={cn(
          'hidden h-full flex-col gap-6 border-r border-line-subtle bg-surface-nav pt-[22px] pb-[14px] transition-[width] md:flex',
          collapsed
            ? 'w-[var(--admin-rail-w-collapsed)] px-[10px]'
            : 'w-[var(--admin-rail-w)] px-[13px]',
          className,
        )}
      >
        <Brand collapsed={collapsed} />
        <SidebarNav role={role} collapsed={collapsed} />
        <div className="mt-auto shrink-0">
          <ReleaseBadge
            variant="chip"
            commit={collapsed ? 'none' : 'always'}
            minimal={collapsed}
            className={cn('w-full', collapsed && 'justify-center px-0 text-center')}
          />
        </div>
      </aside>

      {shown && (
        <>
          <div
            className={cn(
              'fixed inset-0 z-40 bg-clay-950/50 backdrop-blur-sm md:hidden',
              closing ? 'drawer-backdrop-out' : 'drawer-backdrop',
            )}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="เมนูแอดมิน"
            tabIndex={-1}
            className={cn(
              'fixed left-0 top-0 z-50 flex h-full w-[var(--admin-drawer-w)] flex-col border-r border-line-subtle bg-surface-nav shadow-clay-lg outline-none md:hidden',
              closing ? 'drawer-panel-out' : 'drawer-panel',
            )}
          >
            <div className="flex h-[var(--admin-bar-h)] shrink-0 items-center justify-between gap-2 border-b border-line-subtle px-4">
              <span className="flex items-center gap-2">
                <BrandImage asset="mascot-base" sizes="32px" className="h-8 w-8" priority />
                <span className="font-display text-[17px] font-semibold leading-none tracking-tight text-fg">
                  Nong-Kati
                </span>
              </span>
              <button
                onClick={onCloseMobile}
                className="rounded-[6px] p-2 text-fg-placeholder hover:bg-surface hover:text-fg"
                aria-label="ปิดเมนู"
              >
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>
            <div className="shrink-0 px-2 pt-3">
              <Link
                href="/"
                onClick={onCloseMobile}
                className="flex items-center gap-3 rounded-[8px] px-3 py-2.5 text-sm font-medium text-fg-muted hover:bg-surface hover:text-fg"
              >
                <Store size={20} strokeWidth={1.5} aria-hidden="true" />
                <span>กลับหน้าร้าน</span>
              </Link>
            </div>
            <SidebarNav role={role} collapsed={false} onNavigate={onCloseMobile} />
            <div className="shrink-0 border-t border-line-subtle px-2 py-2">
              <ReleaseBadge variant="chip" commit="always" className="w-full" />
            </div>
          </div>
        </>
      )}
    </>
  );
}
