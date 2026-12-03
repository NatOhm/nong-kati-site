/**
 * Consent answer, readable by the server.
 *
 * The banner is rendered in flow at the top of a phone page, so it has to be
 * in the first paint: when it mounted after hydration it pushed the whole page
 * down by its own height (CLS 0.15). The server can only know the answer from
 * a cookie — localStorage is invisible to it — so the answer is mirrored here
 * (the localStorage record stays the source of truth in the UI and is kept for
 * older clients).
 */
export const CONSENT_COOKIE = 'nk_cookie_consent';

/** One year, the lifetime of the stored consent itself. */
export const CONSENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** The cookie's own value → answered already? Accepts the stored JSON too. */
export function isConsentValue(value: string | null | undefined): boolean {
  if (!value) return false;
  let raw = value;
  try {
    raw = decodeURIComponent(value);
  } catch {
    raw = value;
  }
  if (raw === '1' || raw === 'true') return true;
  try {
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version === '1.0';
  } catch {
    return false;
  }
}

/** Browser side: record the answer so the next server render can omit the banner. */
export function writeConsentCookie(): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${CONSENT_COOKIE}=1; path=/; max-age=${CONSENT_COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch {
    // Private-mode storage can refuse writes; the localStorage record still holds.
  }
}
