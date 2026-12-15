'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Headset, Home, LayoutGrid, ShieldCheck, Tag, User, UserCog } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useCustomerSession } from '@/components/layout/useCustomerSession';
import {
  useAdminIdentity,
  ADMIN_ROLE_LABELS,
  formatLastLogin,
} from '@/components/layout/useAdminIdentity';

/**
 * Mobile taskbar — the client's five-item navigation (2026-12-03).
 *
 * หน้าหลัก · สินค้า · โปรโมชั่น · ช่วยเหลือ · บัญชี
 *
 * Every destination is a real, checked route: `/` and `/search` are pages,
 * `/#promo` is the live campaign band on the homepage (PromoBanner carries the
 * id; when the shop has no campaign the link still lands on the homepage, never
 * a 404), ช่วยเหลือ is the support desk (guests are sent through login with a
 * `next` back to it, exactly like the header's messenger control), and บัญชี is
 * the customer dashboard or the login screen.
 *
 * Icons are the client's: Home / Grid / Tag / Headset / User. The acorn and paw
 * marks are brand art, not navigation icons, and no longer stand in for them.
 */
const PRIMARY = [
  { icon: Home, href: '/', label: 'หน้าหลัก' },
  { icon: LayoutGrid, href: '/search', label: 'สินค้า' },
  { icon: Tag, href: '/#promo', label: 'โปรโมชั่น' },
] as const;

export function MobileBottomNav(): React.JSX.Element | null {
  const pathname = usePathname();
  const sessionState = useCustomerSession();
  const isAuthenticated = sessionState === 'authed';
  // Admin session present → บัญชี opens a chooser mirroring the desktop
  // ProfileMenu: identity + recent activity, then dashboard vs admin profile.
  // The management layout handles expiry/redirect itself on arrival.
  const { isAdmin, identity: adminIdentity } = useAdminIdentity();
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [hash, setHash] = useState('');
  const adminMenuRef = useRef<HTMLDivElement>(null);

  // `/#promo` is the only hash destination, so the taskbar tracks it to keep
  // its active state honest on the homepage.
  useEffect(() => {
    const sync = (): void => setHash(window.location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [pathname]);

  useEffect(() => setAdminMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!adminMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setAdminMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [adminMenuOpen]);

  // Sitewide taskbar except the admin panel (which has its own chrome).
  if (pathname?.startsWith('/management')) return null;

  const supportHref = isAuthenticated
    ? '/account/support'
    : '/account/login?next=%2Faccount%2Fsupport';
  const accountHref = isAuthenticated ? '/account/dashboard' : '/account/login';

  const isActive = (href: string): boolean => {
    if (href === '/#promo') return pathname === '/' && hash === '#promo';
    if (href === '/') return pathname === '/' && hash !== '#promo';
    // Help and Account both live under /account. The broad prefix check used
    // to light BOTH tabs on /account/support (and Help on every account page).
    if (href === '/account/support') {
      return pathname === '/account/support' || (pathname?.startsWith('/account/support/') ?? false);
    }
    if (href.startsWith('/account')) {
      return (
        (pathname?.startsWith('/account') ?? false) &&
        !(pathname?.startsWith('/account/support') ?? false)
      );
    }
    return pathname === href || (pathname?.startsWith(`${href}/`) ?? false);
  };

  // Client polish (2026-12-04): the inactive row is DARK CHOCOLATE, not the
  // mid-tone clay it had (clay-700 measured 3.4:1 on the cream bar for a 10 px
  // label). Active keeps one hue for icon and label: a golden-orange FILLED
  // icon (the reference's solid home) over a chocolate-orange label that stays
  // readable — #a8431a is 5.9:1 on the bar, where peach-600 was 3.3:1.
  const itemClass = (active: boolean): string =>
    cn(
      'flex min-h-[52px] flex-1 basis-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors',
      active
        ? 'text-[#a8431a] dark:text-peach-200'
        : 'text-[#5b3726] hover:text-[#3f2418] dark:text-clay-200 dark:hover:text-clay-50',
    );
  const iconClass = (active: boolean): string =>
    active ? 'text-[#f7941d] dark:text-[#ffb648]' : '';

  return (
    <nav
      data-mobile-taskbar
      className="nk-type fixed bottom-0 left-0 right-0 z-50 border-t border-[#f0e0cd] bg-[#fffaf1] lg:hidden dark:border-line-subtle dark:bg-surface-base"
      style={{
        paddingBottom: 'var(--nk-safe-bottom)',
        paddingLeft: 'var(--nk-safe-left)',
        paddingRight: 'var(--nk-safe-right)',
      }}
      aria-label="เมนูหลักมือถือ"
    >
      <div className="flex items-stretch">
        {PRIMARY.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={itemClass(active)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon
                size={23}
                strokeWidth={active ? 2.2 : 1.7}
                fill={active ? 'currentColor' : 'none'}
                className={iconClass(active)}
                aria-hidden="true"
              />
              <span className={cn('text-[10px] leading-tight', active ? 'font-bold' : 'font-medium')}>
                {item.label}
              </span>
            </Link>
          );
        })}

        <Link
          href={supportHref}
          className={itemClass(isActive('/account/support'))}
          aria-current={isActive('/account/support') ? 'page' : undefined}
        >
          <Headset size={23} strokeWidth={1.7} aria-hidden="true" />
          <span className="text-[10px] font-medium leading-tight">ช่วยเหลือ</span>
        </Link>

        {isAdmin ? (
          <div ref={adminMenuRef} className="relative flex flex-1 basis-0">
            <button
              type="button"
              onClick={() => setAdminMenuOpen((o) => !o)}
              aria-expanded={adminMenuOpen}
              aria-haspopup="menu"
              aria-label="เมนูผู้ดูแลระบบ"
              className={itemClass(adminMenuOpen || isActive('/account'))}
            >
              <User size={23} strokeWidth={adminMenuOpen ? 2.4 : 1.7} aria-hidden="true" />
              <span className={cn('text-[10px] leading-tight', adminMenuOpen ? 'font-bold' : 'font-medium')}>
                บัญชี
              </span>
            </button>

            {adminMenuOpen && (
              <div
                role="menu"
                aria-label="เมนูผู้ดูแลระบบ"
                className="clay-card suggest-drop absolute bottom-full right-0 z-50 mb-2 w-64 rounded-2xl p-2"
              >
                {adminIdentity && (
                  <div className="border-b border-line-subtle px-3 pb-2.5 pt-1.5">
                    <p className="truncate text-sm font-bold text-fg">{adminIdentity.fullName}</p>
                    <p className="truncate text-xs text-fg-secondary">
                      {adminIdentity.email} · {ADMIN_ROLE_LABELS[adminIdentity.role]}
                    </p>
                    {adminIdentity.lastLoginAt && (
                      <p className="mt-1 text-[11px] text-fg-secondary">
                        เข้าสู่ระบบล่าสุด: {formatLastLogin(adminIdentity.lastLoginAt)}
                      </p>
                    )}
                    {typeof adminIdentity.activeSessions === 'number' && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-fg-secondary">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-jade-500" />
                        Sessions ที่ใช้งานอยู่: {adminIdentity.activeSessions}
                      </p>
                    )}
                  </div>
                )}
                <Link
                  href="/management/dashboard"
                  role="menuitem"
                  onClick={() => setAdminMenuOpen(false)}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-fg-brand-strong transition-colors hover:bg-surface-sunken"
                >
                  <ShieldCheck size={16} /> เข้าหน้าแอดมิน
                </Link>
                <Link
                  href="/management/settings?tab=security"
                  role="menuitem"
                  onClick={() => setAdminMenuOpen(false)}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fg-secondary transition-colors hover:bg-surface-sunken hover:text-fg"
                >
                  <UserCog size={16} /> โปรไฟล์ผู้ดูแล (รหัสผ่าน/2FA)
                </Link>
              </div>
            )}
          </div>
        ) : (
          <Link
            href={accountHref}
            className={itemClass(isActive('/account'))}
            aria-current={isActive('/account') ? 'page' : undefined}
          >
            <User size={23} strokeWidth={1.7} aria-hidden="true" />
            <span className="text-[10px] font-medium leading-tight">บัญชี</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
