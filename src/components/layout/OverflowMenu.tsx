'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Heart,
  Headset,
  Menu,
  PackageSearch,
  ShoppingBag,
  Sparkles,
  Ticket,
} from 'lucide-react';

import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { cn } from '@/utils/cn';

/**
 * Desktop overflow menu (owner correction, 2026-12-05).
 *
 * The bar's right-hand hamburger used to open the phone drawer, which slides in
 * from the LEFT — the trigger and the panel disagreed about which side of the
 * screen they belong to, and at 1440 px it covered the page for no reason. It
 * is now a compact dropdown anchored to the trigger itself.
 *
 * It deliberately does NOT repeat the five destinations the bar already shows
 * (หน้าหลัก · สินค้าทั้งหมด · วิธีการสั่งซื้อ · คำถามที่พบบ่อย · ติดต่อเรา): those
 * stay one click away in the row. Everything that left the row in the 2.0
 * draft lives here instead, so no destination lost its entry point.
 *
 * Behaviour is the same contract the drawer keeps: outside click and Escape
 * close it (AnchoredPopover), the trigger reports `aria-expanded`, and focus
 * returns to the trigger on close so a keyboard user is never dropped at the
 * top of the document.
 */
const ITEMS = [
  { href: '/recommended', label: 'สินค้าแนะนำ', icon: Sparkles },
  { href: '/account/wishlist', label: 'รายการโปรด', icon: Heart },
  { href: '/account/orders', label: 'คำสั่งซื้อของฉัน', icon: ShoppingBag },
  { href: '/orders/lookup', label: 'ติดตามคำสั่งซื้อ', icon: PackageSearch },
  // /account/codes lists PURCHASED gift codes, so the label says so. The entry
  // used to read โค้ดส่วนลดของฉัน and point at /account/coupons (a 404): there is
  // no customer-facing discount-coupon page in the app (discount codes are
  // published in the notification bell and entered at checkout), and pointing a
  // coupon label at a gift-code page would be a working link to the wrong thing.
  { href: '/account/codes', label: 'โค้ดที่ซื้อ', icon: Ticket },
  { href: '/account/support', label: 'ช่วยเหลือ', icon: Headset },
] as const;

export function OverflowMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = 'nk-overflow-menu';

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  return (
    <div ref={rootRef} className="relative hidden xl:block">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-label="เมนูเพิ่มเติม"
        title="เมนูเพิ่มเติม"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={cn(
          'transition-smart flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-fg-muted duration-interactive ease-ease-out hover:text-fg-brand active:scale-95',
          open && 'text-fg-brand',
        )}
      >
        <Menu size={22} />
      </button>

      <AnchoredPopover
        open={open}
        onClose={() => close(true)}
        anchorRef={rootRef}
        align="end"
        role="menu"
        ariaLabel="เมนูเพิ่มเติม"
        id={panelId}
        className="clay-card w-60 rounded-2xl p-1.5 shadow-clay-lg"
      >
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              onClick={() => close(false)}
              className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-fg-secondary transition-colors hover:bg-surface-sunken hover:text-fg"
            >
              <Icon size={16} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </AnchoredPopover>
    </div>
  );
}
