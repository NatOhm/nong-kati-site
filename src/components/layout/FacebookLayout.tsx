'use client';

import { useId, useState } from 'react';
import { FacebookNavbar } from './FacebookNavbar';
import { FacebookSidebar } from './FacebookSidebar';
import { PageTransition } from './PageTransition';
import { AnnouncementBar } from '@/components/home/AnnouncementBar';

interface FacebookLayoutProps {
  children: React.ReactNode;
  /**
   * The active /search category filter, if the page is a filtered catalog
   * view. Only /search passes it; the chrome needs it so สินค้าทั้งหมด does not
   * advertise itself as the current page while the grid shows one category.
   */
  searchCategory?: string | undefined;
  /**
   * Chrome surface variant. Only the homepage passes `stage`: it continues the
   * Immersive Storefront environment into the navbar (decision D2 — a surface,
   * not a DOM move) and leaves every other route on the existing chrome.
   */
  surface?: 'stage' | undefined;
}

/**
 * Storefront chrome shared by every public page: announcement strip,
 * Facebook-style navbar with clay hamster logo, sidebar, and the page
 * transition. The green grass field that used to sit under the content was
 * removed in the 2026-11-26 refinement: the footer band is now the single
 * page→footer environmental transition (D15), and two competing strips made
 * the page end twice. `HamsterGrassScene` is kept on disk with its click-squeak
 * easter egg for a future home.
 *
 * The layout is a client component, so it cannot fetch the announcement
 * server-side; the bar hydrates from the API on mount. Pages that already
 * render <AnnouncementBar initial={...}> server-side pass the DB value down
 * through context-free duplication (the bar ignores a second mount's fetch).
 */
export function FacebookLayout({ children, searchCategory, surface }: FacebookLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // The drawer's id is owned here: the two triggers live in the navbar and the
  // panel lives in the sidebar, so `aria-controls` and the panel must agree on
  // one value. `useId()` keeps it unique per mount (R6) instead of a literal id.
  const drawerId = useId();

  return (
    <>
      {/* Skip link — first focusable element (audit #4).
          2026-10-14: `focus:` → `focus-visible:` — a plain `:focus` reveal
          pops this pill out over the navbar logo on touch taps / screen-reader
          exploration / restored focus ("appears in a weird way"), which is
          never useful to a touch user. Keyboard Tab still reveals it
          (focus-visible matches), and it now renders `fixed` below the sticky
          navbar at any scroll depth instead of covering the logo at top-left. */}
      {/* The skip link lives in app/layout.tsx now — it has to precede the
          consent banner, which is rendered before this shell. */}
      {/* Announcement strip — admin-editable via /management/settings */}
      <AnnouncementBar />

      {/* Top navigation */}
      <FacebookNavbar
        onMenuToggle={() => setSidebarOpen(true)}
        menuOpen={sidebarOpen}
        drawerId={drawerId}
        searchCategory={searchCategory}
        surface={surface}
      />

      {/* Main content area with sidebar */}
      <div className="flex">
        {/* Left sidebar - fixed on desktop, drawer on mobile */}
        <FacebookSidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          id={drawerId}
        />

        {/* Main content - centered in the remaining space, with a 550ms
            ease-out transition on navigation */}
        {/* tabIndex={-1} makes the landmark focusable so fragment navigation
            from the skip link actually moves keyboard focus there (SPA jumps
            don't do it on their own). */}
        <main
          id="main-content"
          tabIndex={-1}
          className={surface === 'stage'
            ? 'nk-type relative min-w-0 flex-1 bg-surface-base outline-none'
            : 'nk-type relative min-w-0 flex-1 bg-surface-base pb-[calc(4rem_+_var(--nk-safe-bottom))] outline-none lg:pb-0'}
        >
          <div className={surface === 'stage' ? 'relative' : 'relative mx-auto max-w-[1440px]'}>
            <PageTransition>{children}</PageTransition>
          </div>
        </main>
      </div>
    </>
  );
}
