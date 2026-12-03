'use client';

import { createContext, useContext, useEffect, useState } from 'react';

import type { AnnouncementContent } from '@/lib/data';

/**
 * The announcement strip is chrome rendered inside the client storefront
 * shell, but its content lives in SiteSetting — reading it on the client meant
 * the bar appeared only after hydration and pushed the whole page down
 * (CLS +0.07 on a phone). The root layout reads it on the server and provides
 * it here, so the strip is in the first paint and never inserts later.
 *
 * The provider still refreshes from /api/v1/announcement so an admin edit
 * shows up without a reload; an unchanged payload is ignored (a re-render with
 * equal content would be wasted work, not a shift).
 */
const AnnouncementContext = createContext<AnnouncementContent | null>(null);

function isSame(a: AnnouncementContent, b: AnnouncementContent): boolean {
  return a.message === b.message && a.href === b.href && a.enabled === b.enabled;
}

export function AnnouncementProvider({
  initial,
  children,
}: {
  initial: AnnouncementContent | null;
  children: React.ReactNode;
}): React.JSX.Element {
  const [announcement, setAnnouncement] = useState<AnnouncementContent | null>(initial);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/announcement')
      .then((r) => (r.ok ? (r.json() as Promise<AnnouncementContent>) : null))
      .then((data) => {
        if (cancelled || !data) return;
        setAnnouncement((prev) => (prev && isSame(prev, data) ? prev : data));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AnnouncementContext.Provider value={announcement}>{children}</AnnouncementContext.Provider>
  );
}

/** Null outside the storefront shell (e.g. a bare render in a unit test). */
export function useAnnouncementInitial(): AnnouncementContent | null {
  return useContext(AnnouncementContext);
}
