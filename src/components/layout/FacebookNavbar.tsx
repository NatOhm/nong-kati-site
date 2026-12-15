'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, MessageCircle, Menu } from 'lucide-react';
import { cn } from '@/utils/cn';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { CartIcon } from '@/components/cart/CartIcon';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { NotificationsDropdown } from './NotificationsDropdown';
import { ThemeToggle } from './ThemeToggle';
import { MotionToggle } from './MotionToggle';
import { ProfileMenu } from './ProfileMenu';
import { OverflowMenu } from './OverflowMenu';
import { useCustomerSession } from './useCustomerSession';
import { BrandLockup } from '@/components/brand/BrandLockup';
import { useCart } from '@/hooks/useCart';
import { useComboboxKeyboard } from '@/hooks/useComboboxKeyboard';
import { useSearchSuggestions } from '@/hooks/useSearchSuggestions';
import { SuggestionOption } from '@/components/search/SuggestionOption';
import type { SearchSuggestion } from '@/hooks/useSearchSuggestions';

interface FacebookNavbarProps {
  onMenuToggle?: () => void;
  /** Drawer state — the two hamburgers must report it via aria-expanded. */
  menuOpen?: boolean;
  /** The drawer panel's id, owned by the layout (useId), for aria-controls. */
  drawerId?: string;
  /**
   * The category filter in force on /search, when the current view is a
   * filtered catalog. On /search?category=<slug> the สินค้าทั้งหมด entry leads
   * to a different view than the one on screen, so it must not announce
   * aria-current="page" — the selected chip owns that state (search/page.tsx).
   */
  searchCategory?: string | undefined;
  /**
   * Surface treatment (decision D2), with the homepage treatment as the
   * canonical storefront default. The bar keeps its own background, its sticky
   * offset and every action; every route shares the same rail, grid, surface and
   * action paint so navigating between pages does not move the chrome. No
   * structural move, so fixed descendants are unaffected.
   */
  surface?: 'stage' | undefined;
}

// The desktop draft's five destinations (correction 18). Home is a destination
// here, not only the logo: the draft marks it with the warm-orange label and
// its thin rule, and a logo alone can never show an active state. The entries
// that left the bar — สินค้าแนะนำ, รายการโปรด, คำสั่งซื้อ, โค้ดส่วนลด, ช่วยเหลือ —
// stay one click away in the drawer (the utility button beside the cart at xl,
// the hamburger below it), so the shorter row costs no function.
const NAV_ITEMS = [
  { href: '/', label: 'หน้าหลัก', jump: false },
  { href: '/search', label: 'สินค้าทั้งหมด', jump: false },
  { href: '/#steps', label: 'วิธีการสั่งซื้อ', jump: true },
  // Desktop Correction 01: the FAQ entry became ช่วยเหลือ, and it points at
  // the compact help card in the farewell band. The FAQ itself is still
  // rendered for phones and tablets at #faq.
  { href: '/#help', label: 'ช่วยเหลือ', jump: true },
  { href: '/account/support', label: 'ติดต่อเรา', jump: false },
];

export function FacebookNavbar({
  onMenuToggle,
  menuOpen = false,
  drawerId,
  searchCategory,
  surface,
}: FacebookNavbarProps) {
  const pathname = usePathname();
  // Real session state — the support desk and profile links depend on it
  const sessionState = useCustomerSession();
  const isAuthenticated = sessionState === 'authed';
  const { cart, updateQuantity, removeItem, itemCount } = useCart();
  const [searchFocused, setSearchFocused] = useState(false);
  /* a11y gate (duplicate-ID): listbox id is per-instance (useId). */
  const suggestListId = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const { suggestions, loading, searched } = useSearchSuggestions(searchQuery);
  const searchable = searchQuery.trim().length >= 2;
  const showSuggestions =
    searchFocused && searchable && (loading || suggestions.length > 0 || searched);
  const [cartOpen, setCartOpen] = useState(false);
  /* The homepage bar reads as part of the hero until content scrolls under it;
     once it does, this flag adds the separating edge and soft shadow. */
  const [scrolled, setScrolled] = useState(false);
  /* Anchor for the portaled suggestion list (see AnchoredPopover). */
  const searchAnchorRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let frame = 0;
    const sync = () => {
      frame = 0;
      setScrolled(window.scrollY > 8);
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      window.location.href = `/search?q=${encodeURIComponent(searchQuery.trim())}`;
    }
  };

  /* Close the suggestion list. Wired into the popover's outside-click/Escape
     handling AND the combobox keyboard; typing reopens it. */
  const closeSuggestions = useCallback(() => setSearchFocused(false), []);

  const goToProduct = useCallback((slug: string) => {
    window.location.href = `/product/${slug}`;
  }, []);

  /* Per-option ids for aria-activedescendant. Scoped to this instance's
     useId, so the navbar box and the /search box never collide even though
     /search renders both DOM trees. */
  const searchOptionIds = suggestions.map((_, i) => `${suggestListId}-opt-${i}`);

  // Arrow keys + Enter. This box previously accepted only Escape and the
  // mouse, so there was no keyboard path to a suggestion at all.
  const {
    activeIndex: searchActiveIndex,
    activeDescendantId: searchActiveDescendantId,
    onKeyDown: onSearchKeyDown,
  } = useComboboxKeyboard({
    optionIds: searchOptionIds,
    onSelect: (i) => goToProduct(suggestions[i]?.slug ?? ''),
    onCommit: () => {
      if (searchQuery.trim()) {
        window.location.href = `/search?q=${encodeURIComponent(searchQuery.trim())}`;
      }
    },
    onClose: closeSuggestions,
    resetKey: searchQuery,
  });

  return (
    <>
      {/* Slightly darker than the page base — anchors the chrome without going dark */}
      {/* Sticky offset clears the status bar in an installed/standalone shell;
          0 in a normal browser, so nothing moves on desktop or Android. */}
      <nav
        data-nav-surface={surface ?? 'stage'}
        data-scrolled={scrolled ? 'true' : undefined}
        className={cn(
          'nk-type sticky top-0 z-50 border-b border-line bg-surface-nav shadow-clay-sm backdrop-blur-md',
          // The approved homepage header is the canonical storefront header.
          // Every route shares its rail, 3-column desktop grid, cream surface
          // and phone hero tone, so the bar keeps one geometry across pages.
          'nk-nav-hero',
        )}
        style={{ top: 'var(--nk-safe-top)' }}
      >
        {/* overflow-hidden is the reflow safety net (WCAG 1.4.10 audit): the
            justify-between row must never push the document wider than the
            viewport — the widest cluster still fits from lg up. */}
        <div className="nk-nav-row mx-auto flex h-14 items-center justify-between overflow-hidden px-4 md:h-[58px] md:px-6">
          {/* Left: Logo + Search */}
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile menu button - opens sidebar drawer.
                Audit #8: ≥44×44 hit area (icon stays 22px). */}
            {/* Menu on the left for tablet/small laptop only. On a phone the
                client's reference puts it at the far right (see the action
                cluster), so this one stops at md. */}
            <button
              type="button"
              onClick={onMenuToggle}
              aria-expanded={menuOpen}
              aria-controls={drawerId}
              className="clay-btn nav-matte transition-smart hidden h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-fg-muted duration-interactive ease-ease-out hover:-translate-y-0.5 hover:text-fg-brand active:translate-y-0 active:scale-95 active:shadow-clay-press md:flex xl:hidden"
              aria-label="เปิดเมนู"
            >
              <Menu size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>

            {/* Logo — clay hamster mark + text wordmark (audit #7: the mark
                alone built no brand recall; the name must be readable
                above the fold on desktop AND mobile).

                PA-R03: the approved mark grows to 38px desktop / 31px phone and
                the circular plate behind it is gone — the drawing sits directly
                on the bar surface, lifted half a pixel to meet the wordmark's
                cap height. Sizes come from `.nav-brand-mark` so the built-in
                mark and an admin upload stay identical; the header's height,
                the navigation and the 44px menu target are untouched.

                The mark itself is NavBrandMark — the approved `mascot-base`
                artwork, not the icon-only clay face the navbar alone drew — and
                the footer renders the same component, so the header, the footer,
                the admin shell and the login card carry one mascot. The
                admin-uploaded mark (ตั้งค่า → ธีมและแอนิเมชัน) still wins inside
                the component. */}
            <Link
              href="/"
              aria-label="Nong-Kati หน้าหลัก"
              className="group flex min-h-[44px] shrink-0 items-center"
            >
              <BrandLockup
                markClassName="transition-transform duration-interactive ease-spring group-hover:scale-105 group-active:scale-95"
                wordmarkClassName="text-fg-brand-strong"
              />
            </Link>

            {/* Search bar — suggestions slide down Google-style as you type.
                Hidden on /search itself, where the page-level field replaces
                it (audit #9: one search control per viewport). */}
            <form
              onSubmit={handleSearch}
              ref={searchAnchorRef}
              className={cn(
                'relative hidden min-w-0 md:block',
                pathname?.startsWith('/search') && 'md:hidden',
                pathname === '/' && 'xl:hidden',
              )}
            >
              <div
                className={cn(
                  'group/search transition-smart relative flex min-h-11 min-w-0 items-center gap-2 rounded-full border bg-surface-elevated px-3.5 py-2 shadow-inset-sm duration-interactive ease-ease-out',
                  searchFocused
                    ? 'border-peach-500 shadow-clay-sm'
                    : 'border-line hover:border-line-strong',
                )}
              >
                <Search size={16} className="shrink-0 text-fg-placeholder" />
                <input
                  type="text"
                  role="combobox"
                  aria-expanded={showSuggestions}
                  aria-controls={suggestListId}
                  aria-activedescendant={searchActiveDescendantId}
                  aria-autocomplete="list"
                  aria-label="ค้นหาสินค้า"
                  placeholder="ค้นหาสินค้า…"
                  autoComplete="off"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onKeyDown={onSearchKeyDown}
                  className="w-56 min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-muted lg:w-72 xl:w-56"
                />
              </div>

              {/* Suggestion dropdown — mousedown navigates before the input's
                  blur can hide the list. Portaled: as an `absolute top-full`
                  child of this row it lost 55/70px to the row's
                  overflow-hidden. */}
              <AnchoredPopover
                open={showSuggestions}
                onClose={closeSuggestions}
                anchorRef={searchAnchorRef}
                align="start"
                matchAnchorWidth
                role="listbox"
                ariaLabel="คำค้นแนะนำ"
                id={suggestListId}
                className="clay-card suggest-drop min-w-[20rem] max-w-[calc(100vw-1rem)] max-h-[min(24rem,calc(100vh-1rem))] overflow-y-auto overscroll-contain rounded-2xl p-1.5"
              >
                {loading && suggestions.length === 0 ? (
                  <div
                    className="flex min-h-[56px] items-center gap-2.5 px-3 text-sm text-fg-muted"
                    role="presentation"
                    aria-live="polite"
                  >
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-peach-400/40 border-t-peach-400" />
                    กำลังค้นหา…
                  </div>
                ) : suggestions.length > 0 ? (
                  suggestions.map((s: SearchSuggestion, i: number) => (
                    <SuggestionOption
                      key={s.slug}
                      suggestion={s}
                      id={searchOptionIds[i]!}
                      active={searchActiveIndex === i}
                      onSelect={(picked) => goToProduct(picked.slug)}
                    />
                  ))
                ) : searched ? (
                  <div className="px-3 py-3 text-center" role="presentation">
                    <p className="text-sm font-medium text-fg">
                      ไม่พบสินค้าที่ตรงกับ “{searchQuery.trim()}”
                    </p>
                    <p className="mt-1 text-xs text-fg-muted">
                      กด Enter เพื่อดูผลการค้นหา หรือลองใช้คำอื่น
                    </p>
                  </div>
                ) : null}
              </AnchoredPopover>
            </form>
          </div>

          {/* Center: Navigation text links — client ask (ข้อความแทนไอคอน).
              xl, not md: measured, the three clusters need ~1180px to coexist
              without squeezing. Below that a shrinking flex child crushed these
              Thai labels to one glyph per line (audit 2026-10-03). Between md
              and xl the drawer (hamburger above) carries the same links.
              shrink-0 + whitespace-nowrap keep every label on one line. */}
          <nav
            className="nk-nav-links hidden shrink-0 items-center gap-1 xl:flex"
            aria-label="เมนูหลัก"
          >
            {NAV_ITEMS.map((item) => {
              // A section jump is never the current page: on the homepage the
              // active destination stays หน้าหลัก, exactly as the draft draws it.
              const isActive = item.jump
                ? false
                : item.href === '/'
                  ? pathname === '/'
                  : item.href === '/search'
                    ? (pathname === '/search' && !searchCategory) ||
                      pathname?.startsWith('/category/')
                    : pathname === item.href || pathname?.startsWith(item.href + '/');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'nk-t-nav transition-smart relative shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold duration-interactive ease-ease-out',
                    isActive
                      ? // Same active treatment as the sidebar: the fixed peach-100
                        // needs dark overrides — text-fg-brand-strong flips light in
                        // dark mode and lands ~1.2:1 on the unchanged light chip.
                        'bg-peach-100 text-peach-800 dark:bg-peach-900/40 dark:text-peach-200'
                      : 'text-fg-secondary hover:-translate-y-0.5 hover:bg-surface-sunken hover:text-fg active:translate-y-0 active:scale-95',
                  )}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Actions — on phones only the cart stays here; account,
              notifications and support live in the sidebar + bottom taskbar,
              so the bar doesn't crowd. From md up everything fits. shrink-0 so
              the action cluster never gives up width to the nav (see above). */}
          <div data-nav-actions className="flex shrink-0 items-center gap-1">
            {/* Phone search — the reference's compact magnifier. It opens the
                /search page (the same destination the desktop field submits
                to); the drawer and the page keep their own search entry.

                Desktop Correction 01: the homepage no longer draws its own
                magnifier and divider at xl. The approved header is the same
                surface สินค้าทั้งหมด uses, and the catalogue search beside the
                featured shelf is the desktop search entry on this route. */}
            <Link
              href="/search"
              aria-label="ค้นหาสินค้า"
              className="transition-smart flex h-11 w-11 items-center justify-center rounded-lg text-fg-muted duration-interactive ease-ease-out active:scale-95 md:hidden"
            >
              <Search size={20} strokeWidth={1.75} />
            </Link>

            {/* Cart — opens cart drawer, badge = live quantity */}
            <CartIcon count={itemCount} onClick={() => setCartOpen(true)} />

            {/* Notifications — the ONLY home of the active coupon codes
                (/(api/v1/notifications returns live coupons + promotions), so it
                renders at every width. It used to be `hidden md:block`, which
                meant a phone had no way to see a promo code at all — client
                feedback 2026-11-01: "โค้ดส่วนลดมันอยู่ตรงไหนของมือถือ". The
                panel is portaled and clamps itself to the viewport (see
                AnchoredPopover), so a 320px bar is safe: menu + logo + cart +
                bell measure ~310px. */}
            {/* Notifications moved into the phone's menu: the client's header
                keeps only wordmark · search · cart · menu. md+ keeps the bell.
                The drawer carries the coupon codes entry for phones. */}
            <div className="hidden md:block">
              <NotificationsDropdown />
            </div>

            {/* Messenger — support contact (md+). The support desk lives inside
                the logged-in area; guests are sent to login first and land back
                on the support form after signing in. */}
            <Link
              href={
                isAuthenticated ? '/account/support' : '/account/login?next=%2Faccount%2Fsupport'
              }
              aria-label="ฝ่ายสนับสนุน"
              title="ฝ่ายสนับสนุน"
              className="clay-btn transition-smart hidden h-11 w-11 items-center justify-center rounded-full text-fg-muted duration-interactive ease-ease-out hover:-translate-y-0.5 hover:text-fg-brand active:translate-y-0 active:scale-95 active:shadow-clay-press md:flex"
            >
              <MessageCircle size={20} strokeWidth={1.75} />
            </Link>

            {/* Profile popover — identity, credit, top-up, settings, history,
                logout (client ask). Phones use the taskbar บัญชี button. */}
            <ProfileMenu />

            {/* Menu — far right on phones, exactly as the reference draws it.
                Same drawer, same 44px target as the tablet button above. */}
            <button
              type="button"
              onClick={onMenuToggle}
              aria-label="เปิดเมนู"
              aria-expanded={menuOpen}
              aria-controls={drawerId}
              className="transition-smart flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-fg-muted duration-interactive ease-ease-out active:scale-95 md:hidden"
            >
              <Menu size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>

            {/* Light/dark (lg+) — phone/tablet users switch via device/system
                theme. lg, not md: with the md navbar just opened (768–1023px)
                this cluster overflowed the bar and forced a horizontal scroll
                (WCAG 1.4.10 audit, 2026-09-28). */}
            <div className="hidden lg:block">
              <ThemeToggle />
            </div>

            {/* Motion on/off (lg+) — overrides the OS reduce-motion setting;
                same 768–1023px squeeze as the theme toggle above. */}
            <div className="hidden lg:block">
              <MotionToggle />
            </div>

            {/* Overflow (xl). The draft keeps only the destinations and the
                search · cart pair on the bar, so everything that is not a
                destination opens here. Owner correction (2026-12-05): it opens
                a compact dropdown anchored to this trigger, not the left-hand
                phone drawer — the trigger sits on the right edge and so does
                its panel. Secondary destinations only; the five main ones stay
                in the row above. */}
            <OverflowMenu />
          </div>
        </div>
      </nav>

      {/* Cart drawer */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart?.items ?? []}
        onUpdateQty={(variantId, qty) => updateQuantity(variantId, qty)}
        onRemoveItem={(variantId) => removeItem(variantId)}
      />
    </>
  );
}
