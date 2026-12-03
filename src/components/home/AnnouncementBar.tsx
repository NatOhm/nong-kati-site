'use client';

import { useEffect, useState } from 'react';
import { X, Sparkles } from 'lucide-react';

import type { AnnouncementContent } from '@/lib/data';
import { useAnnouncementInitial } from '@/providers/AnnouncementProvider';

// Audit 2026-09-28: the old fallback advertised a sitewide sale that does not
// exist — a fabricated promotion shown on every page until the admin sets a
// real one. With no announcement configured the bar renders nothing.
const FALLBACK: AnnouncementContent = {
  message: '',
  href: null,
  enabled: false,
};

/**
 * The announcement strip above the page — content is admin-editable via
 * /management/settings (stored in the SiteSetting table, key 'announcement').
 *
 * The value comes from the server (AnnouncementProvider, read in the root
 * layout), so an enabled strip is part of the first paint. Fetching it here
 * used to insert a ~56px block after hydration and shift the whole page; the
 * API call below is only the fallback for a bare render with no provider.
 */
export function AnnouncementBar(): React.JSX.Element | null {
  const provided = useAnnouncementInitial();
  const [fetched, setFetched] = useState<AnnouncementContent | null>(null);
  // Only an explicit close hides the bar. It used to be "visible" state:
  // a mount effect set it to false because the first render still holds the
  // disabled FALLBACK (the admin value arrives a tick later), and nothing
  // ever set it back — so an enabled announcement stayed invisible forever.
  const [dismissed, setDismissed] = useState(false);

  // Fallback only: with a provider the server value is authoritative and the
  // live refresh happens there — one request per page load, not two.
  useEffect(() => {
    if (provided) return;
    fetch('/api/v1/announcement')
      .then((r) => (r.ok ? (r.json() as Promise<AnnouncementContent>) : null))
      .then((data) => {
        if (data) setFetched(data);
      })
      .catch(() => {});
  }, [provided]);

  const content = provided ?? fetched ?? FALLBACK;
  if (!content.enabled || dismissed) return null;

  return (
    <div className="nk-type relative bg-gradient-to-r from-peach-400 via-peach-300 to-peach-400 px-4 py-2">
      <div className="mx-auto flex max-w-[1440px] items-center justify-center gap-2 pr-12 text-center">
        <Sparkles size={16} className="shrink-0 text-peach-900" aria-hidden="true" />
        <p className="text-sm font-medium text-fg">
          <span className="font-bold">{content.message}</span>
          {content.href && (
            <>
              {' — '}
              <a
                href={content.href}
                className="-my-3 inline-flex min-h-[44px] items-center font-bold underline hover:text-peach-800"
              >
                กดซื้อเลย!
              </a>
            </>
          )}
        </p>
        {/* Audit #8: close is a bare control at the screen edge — 44×44 hit
            area (icon unchanged). */}
        <button
          onClick={() => setDismissed(true)}
          className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full transition-colors hover:bg-clay-500/20 hover:text-fg"
          aria-label="ปิดประกาศ"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
