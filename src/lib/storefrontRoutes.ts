/**
 * The storefront's known destinations, used to warn an administrator when a
 * configured call to action points at a path this app does not serve.
 *
 * Why this exists: the preview's promotional CTA was saved as `/promotions`,
 * which is an ADMIN path (`/management/promotions`) and the storefront's
 * sibling API route — not a page. The link rendered fine and answered 404.
 *
 * Policy: warn, never block. A shop may legitimately link to a page added
 * later (a campaign landing page, an external checkout), so validation must
 * not override an administrator's custom destination. The banner keeps
 * whatever was saved; this module only says whether the path is one this
 * build can answer today, and the editor shows that as an inline warning.
 *
 * External http(s) destinations are always considered valid here — they do
 * not live in this app, so this build cannot judge them.
 */

/** Static pages that render today (App Router `page.tsx` files). */
const STATIC_PATHS = new Set([
  '/',
  '/search',
  '/recommended',
  '/checkout',
  '/orders/lookup',
  '/account/codes',
  '/account/dashboard',
  '/account/downloads',
  '/account/forgot-password',
  '/account/invoices',
  '/account/login',
  '/account/magic-link',
  '/account/orders',
  '/account/overview',
  '/account/register',
  '/account/reset-password',
  '/account/reviews',
  '/account/settings',
  '/account/support',
  '/account/wallet',
  '/account/wishlist',
  '/legal/cookie-policy',
  '/legal/data-request',
  '/legal/privacy-policy',
  '/legal/refund-policy',
  '/legal/terms-of-service',
]);

/** Dynamic route prefixes: any slug under these resolves to a real page. */
const DYNAMIC_PREFIXES = [
  '/product/',
  '/category/',
  '/orders/',
  '/checkout/confirmation/',
];

/** Strip the query string, hash and any trailing slash. */
function pathnameOf(href: string): string | null {
  try {
    const url = new URL(href, 'http://storefront.local');
    const path = url.pathname.replace(/\/+$/, '');
    return path === '' ? '/' : path;
  } catch {
    return null;
  }
}

export type DestinationCheck =
  | { kind: 'external' }
  | { kind: 'known'; path: string }
  | { kind: 'unknown'; path: string }
  | { kind: 'invalid' };

/**
 * Classify a promotional CTA destination. `invalid` means it is not a usable
 * internal path or http(s) URL — `safeCtaHref` already turns those into ''.
 */
export function checkCtaDestination(href: string | null | undefined): DestinationCheck {
  const raw = (href ?? '').trim();
  if (!raw) return { kind: 'invalid' };
  if (!raw.startsWith('/') || raw.startsWith('//')) {
    try {
      const url = new URL(raw);
      if (url.protocol === 'http:' || url.protocol === 'https:') return { kind: 'external' };
    } catch {
      /* fall through */
    }
    return { kind: 'invalid' };
  }
  const path = pathnameOf(raw);
  if (!path) return { kind: 'invalid' };
  if (STATIC_PATHS.has(path) || DYNAMIC_PREFIXES.some((p) => path.startsWith(p) && path.length > p.length)) {
    return { kind: 'known', path };
  }
  return { kind: 'unknown', path };
}

/** True only when this build can answer the destination itself. */
export function isKnownStorefrontPath(href: string | null | undefined): boolean {
  const check = checkCtaDestination(href);
  return check.kind === 'known' || check.kind === 'external';
}
