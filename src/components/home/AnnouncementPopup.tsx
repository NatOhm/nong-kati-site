'use client';

import { useEffect, useId, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';

import { popupReady, type AnnouncementPopupContent } from '@/lib/storefrontContent';

const SESSION_KEY = 'nk-announcement-popup-seen';
let shownThisPage = false;

export function AnnouncementPopupBody({
  popup,
  titleId,
  preview = false,
}: {
  popup: AnnouncementPopupContent;
  titleId?: string;
  preview?: boolean;
}): React.JSX.Element {
  const actionClass = 'nk-cta-orange inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2 text-sm font-bold [overflow-wrap:anywhere]';
  return (
    <div className="space-y-3">
      {popup.title && (
        <h2 id={titleId} className="pr-10 text-xl font-bold leading-snug [overflow-wrap:anywhere]">
          {popup.title}
        </h2>
      )}
      {popup.image && (
        // eslint-disable-next-line @next/next/no-img-element -- validated local media URL with a bounded display area
        <img src={popup.image} alt={popup.imageAlt} className="max-h-[min(42dvh,360px)] w-full rounded-xl bg-surface object-contain" />
      )}
      {popup.text && (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg-secondary [overflow-wrap:anywhere]">
          {popup.text}
        </p>
      )}
      {popup.actionLabel && popup.actionHref && (preview ? (
        <span className={actionClass}>{popup.actionLabel}</span>
      ) : (
        <a href={popup.actionHref} className={actionClass}>{popup.actionLabel}</a>
      ))}
    </div>
  );
}

export function AnnouncementPopup({ popup }: { popup: AnnouncementPopupContent }): React.JSX.Element | null {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const eligible = popup.enabled && popupReady(popup) &&
    (pathname === '/' || pathname === '/search' || pathname.startsWith('/category/') || pathname.startsWith('/product/'));

  useEffect(() => {
    if (!eligible) return;
    const element = dialog.current;
    if (!element) return;

    function show(): void {
      if (!element || !element.isConnected || shownThisPage) return;
      try {
        if (window.sessionStorage.getItem(SESSION_KEY)) return;
      } catch {
        // The document-level flag still prevents repeated display after route changes.
      }
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
        timer = window.setTimeout(show, 600);
        return;
      }
      element.showModal();
      close.current?.focus();
      shownThisPage = true;
      try {
        window.sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // Browsers with storage disabled retain the document-level fallback.
      }
    }

    let timer = window.setTimeout(show, 500);
    return () => {
      window.clearTimeout(timer);
      if (element.open) element.close();
    };
  }, [eligible, pathname]);

  if (!eligible) return null;

  return (
    <dialog
      ref={dialog}
      className="nk-announcement-popup fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-[1.5rem] border border-line bg-surface p-4 text-fg shadow-xl backdrop:bg-black/55 sm:p-6"
      aria-labelledby={popup.title ? titleId : undefined}
      aria-label={popup.title ? undefined : 'ประกาศจากร้าน'}
    >
      <div className="flex justify-end">
        <button
          ref={close}
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="ปิดประกาศ"
          className="grid size-11 place-items-center rounded-full border border-line bg-surface hover:bg-surface-sunken"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <AnnouncementPopupBody popup={popup} titleId={titleId} />
    </dialog>
  );
}
