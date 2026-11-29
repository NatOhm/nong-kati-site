'use client';

import { useSyncExternalStore } from 'react';

/**
 * The admin list breakpoint (PIX-I04).
 *
 * Below 1024 px a 5–9 column table cannot be operated without horizontal
 * scrolling — even the 900 px inventory table does not fit a portrait tablet —
 * so the two catalogue lists swap to compact cards. The swap is a
 * RENDER decision, not a CSS one: rendering both trees and hiding one would
 * duplicate every row action's accessible name (two "แก้ไข …" buttons), which
 * is both a testing trap and a screen-reader trap. One tree at a time keeps
 * exactly one owner of each control.
 *
 * `getServerSnapshot` is `false` (desktop table), so the server and the first
 * client frame agree; `useSyncExternalStore` then re-renders with the real
 * viewport after hydration. Environments without `matchMedia` (jsdom, older
 * embedded browsers) report desktop, which is the safe, fully featured layout.
 */

const QUERY = '(max-width: 1023px)';

type LegacyMql = MediaQueryList & {
  addListener?: (listener: () => void) => void;
  removeListener?: (listener: () => void) => void;
};

function supportsMediaQuery(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function';
}

function subscribe(onChange: () => void): () => void {
  if (!supportsMediaQuery()) return () => {};
  const mql = window.matchMedia(QUERY) as LegacyMql;
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }
  // Safari < 14 / older WebViews expose only the deprecated listener API.
  mql.addListener?.(onChange);
  return () => mql.removeListener?.(onChange);
}

function getSnapshot(): boolean {
  if (!supportsMediaQuery()) return false;
  return window.matchMedia(QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/** True when the viewport is narrower than Tailwind's `lg` breakpoint. */
export function useCompactViewport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
