'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
 * Desktop overflow disclosure (owner correction, 2026-12-05; keyboard model
 * corrected after independent acceptance of Build 732).
 *
 * The bar's right-hand hamburger used to open the phone drawer, which slides in
 * from the LEFT — the trigger and the panel disagreed about which side of the
 * screen they belong to, and at 1440 px it covered the page for no reason. It
 * is now a compact panel anchored to the trigger itself.
 *
 * It deliberately does NOT repeat the five destinations the bar already shows
 * (หน้าหลัก · สินค้าทั้งหมด · วิธีการสั่งซื้อ · คำถามที่พบบ่อย · ติดต่อเรา): those
 * stay one click away in the row. Everything that left the row in the 2.0
 * draft lives here instead, so no destination lost its entry point.
 *
 * KEYBOARD MODEL — a disclosure, not a menu (Build 732 acceptance finding).
 * The panel used to claim `role="menu"` / `role="menuitem"` / `aria-haspopup`
 * while implementing none of the menu-button keyboard contract, so at build 732:
 * ArrowDown opened the panel but left focus on the trigger, Tab walked past the
 * open panel straight into the hero, and tabbing away left the overlay open over
 * the page. Rather than bolt a partial menu pattern onto links, the panel is now
 * a plain list of links behind a disclosure button — the semantics it actually
 * behaves like:
 *
 *   • open (click, Enter/Space, ArrowDown) moves focus onto the first
 *     destination, so the panel is reachable at all;
 *   • Arrow keys / Home / End walk the destinations; Tab continues through them
 *     in document order;
 *   • Tab or Shift+Tab past either end closes the panel and hands focus to the
 *     next/previous control after the trigger, rather than dead-ending;
 *   • Escape closes and returns focus to the trigger (AnchoredPopover);
 *   • focus moving anywhere outside the trigger or panel closes it, so an open
 *     overlay can never be left behind while focus is elsewhere;
 *   • outside click still dismisses it.
 *
 * The panel is portaled (AnchoredPopover) so the navbar's `overflow-hidden`
 * reflow guard cannot clip it; that is also why Tab order is managed here
 * instead of following DOM order — the portal sits at the end of <body>.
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

const PANEL_ID = 'nk-overflow-menu';

/** The browser's own tab sequence, restricted to what is actually rendered. */
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function OverflowMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const itemEls = useCallback(
    (): HTMLElement[] => [...(listRef.current?.querySelectorAll<HTMLElement>('a[href]') ?? [])],
    [],
  );

  // Opening moves focus onto the first destination. Without this the panel is
  // only reachable by a pointer, which is the defect this model fixes.
  //
  // The retry is required, not defensive padding: the panel is portaled and
  // starts `visibility: hidden` until its measured position lands (the
  // AnchoredPopover contract), and a hidden element cannot take focus. The
  // first `focus()` in the same commit can therefore be swallowed, so keep
  // asking for a few frames until the browser accepts it.
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    let attempts = 0;
    const focusFirst = (): void => {
      const first = itemEls()[0];
      if (first) first.focus();
      if (first && document.activeElement === first) return;
      if (attempts >= 6) return;
      attempts += 1;
      frame = requestAnimationFrame(focusFirst);
    };
    frame = requestAnimationFrame(focusFirst);
    return () => cancelAnimationFrame(frame);
  }, [open, itemEls]);

  // Focus leaving the panel (or its trigger) closes it: an open overlay must
  // never survive with focus somewhere else on the page.
  useEffect(() => {
    if (!open) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (listRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [open, close]);

  /**
   * Leave the panel through the document's own order: the trigger is the anchor
   * the user came from, so "next after the trigger" is where Tab would have gone
   * had the panel not existed.
   */
  const stepOut = useCallback(
    (direction: 1 | -1) => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const list = listRef.current;
      const tabbables = [...document.querySelectorAll<HTMLElement>(TABBABLE)].filter(
        (el) => !(list?.contains(el) ?? false) && el.getClientRects().length > 0,
      );
      const index = tabbables.indexOf(trigger);
      const target = index === -1 ? undefined : tabbables[index + direction];
      close(false);
      target?.focus();
    },
    [close],
  );

  const onListKeyDown = (event: React.KeyboardEvent<HTMLUListElement>): void => {
    const items = itemEls();
    const index = items.findIndex((el) => el === document.activeElement);

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (items.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
      return;
    }

    if (event.key !== 'Tab') return;
    // Inside the destinations Tab keeps walking them; the step past either end
    // hands focus back to the document instead of vanishing into <body>.
    const atEdge = event.shiftKey ? index === 0 : index === items.length - 1;
    if (!atEdge) return;
    event.preventDefault();
    stepOut(event.shiftKey ? -1 : 1);
  };

  return (
    <div ref={rootRef} className="relative hidden xl:block">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          if (open) itemEls()[0]?.focus();
          else setOpen(true);
        }}
        aria-label="เมนูเพิ่มเติม"
        title="เมนูเพิ่มเติม"
        aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined}
        className={cn(
          'transition-smart flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-fg-muted duration-interactive ease-ease-out hover:text-fg-brand active:scale-95',
          open && 'text-fg-brand',
        )}
      >
        <Menu size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <AnchoredPopover
        open={open}
        onClose={() => close(true)}
        anchorRef={rootRef}
        align="end"
        id={PANEL_ID}
        className="clay-card w-60 rounded-2xl p-1.5 shadow-clay-lg"
      >
        <ul
          ref={listRef}
          aria-label="เมนูเพิ่มเติม"
          onKeyDown={onListKeyDown}
          className="flex flex-col"
        >
          {ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => close(false)}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-fg-secondary transition-colors hover:bg-surface-sunken hover:text-fg"
                >
                  <Icon size={16} aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </AnchoredPopover>
    </div>
  );
}
