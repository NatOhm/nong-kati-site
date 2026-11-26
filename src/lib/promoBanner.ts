/**
 * Homepage promotional banner (D16) — stored under SiteSetting key
 * `promoBanner`. Mirrors `src/lib/trustBadges.ts`: one parse function for
 * stored rows and one normalize function for PUT bodies, shared by the
 * server (GET/PUT route, getPromoBannerSettings) and the client editor
 * (/management/promo-banner) so validation cannot drift.
 *
 * Fail-closed by design (nk-04 §2.1): the banner is OFF until an operator
 * turns it on, `parsePromoBanner` never throws, and `enabled` without a
 * headline renders nothing rather than an empty band. Copy is plain text —
 * never HTML, markdown or entity-decoded — and a CTA destination is either an
 * internal path or an absolute http(s) URL, nothing else.
 */

export type PromoBannerTone = 'coral' | 'peach';

export interface PromoBannerSettings {
  /** Storefront visibility. Default false: the section must not exist until
   *  an operator turns it on. */
  enabled: boolean;
  /** Required when enabled; trimmed; rendered as text. */
  headline: string;
  /** Optional supporting copy; trimmed; plain text. */
  body: string;
  /** Optional CTA label — rendered only together with a valid href. */
  ctaLabel: string;
  /** Optional CTA destination: internal path or http(s) URL. */
  ctaHref: string;
  /** Surface tone; coral is the approved default. */
  tone: PromoBannerTone;
}

export const PROMO_HEADLINE_MAX = 80;
export const PROMO_BODY_MAX = 200;
export const PROMO_CTA_LABEL_MAX = 24;

export const DEFAULT_PROMO_BANNER: PromoBannerSettings = {
  enabled: false,
  headline: '',
  body: '',
  ctaLabel: '',
  ctaHref: '',
  tone: 'coral',
};

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function tone(value: unknown): PromoBannerTone {
  return value === 'peach' ? 'peach' : 'coral';
}

/**
 * A CTA destination that is safe to render. Internal paths must be absolute
 * (`/search`) and never protocol-relative (`//evil.example`); external links
 * must parse as http(s). Anything else becomes '' — the CTA then renders as
 * text only, never as a link to something unvalidated.
 */
export function safeCtaHref(value: unknown): string {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
  } catch {
    return '';
  }
  return '';
}

/** Parse the stored `promoBanner` value. Never throws; unknown → defaults. */
export function parsePromoBanner(value: string): PromoBannerSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ...DEFAULT_PROMO_BANNER };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_PROMO_BANNER };
  }
  const r = parsed as Record<string, unknown>;
  return {
    enabled: r['enabled'] === true,
    headline: text(r['headline'], PROMO_HEADLINE_MAX),
    body: text(r['body'], PROMO_BODY_MAX),
    ctaLabel: text(r['ctaLabel'], PROMO_CTA_LABEL_MAX),
    ctaHref: safeCtaHref(r['ctaHref']),
    tone: tone(r['tone']),
  };
}

/**
 * Build the normalized settings a PUT accepts. Fields absent from the body
 * keep their stored value, so a partial save cannot silently blank the copy.
 */
export function normalizePromoBannerBody(
  body: Record<string, unknown>,
  current: PromoBannerSettings,
): PromoBannerSettings {
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
  return {
    enabled: typeof body['enabled'] === 'boolean' ? body['enabled'] : current.enabled,
    headline: has('headline') ? text(body['headline'], PROMO_HEADLINE_MAX) : current.headline,
    body: has('body') ? text(body['body'], PROMO_BODY_MAX) : current.body,
    ctaLabel: has('ctaLabel') ? text(body['ctaLabel'], PROMO_CTA_LABEL_MAX) : current.ctaLabel,
    ctaHref: has('ctaHref') ? safeCtaHref(body['ctaHref']) : current.ctaHref,
    tone: has('tone') ? tone(body['tone']) : current.tone,
  };
}

/** A CTA renders only when it has both a label and a validated destination. */
export function hasPromoBannerCta(settings: PromoBannerSettings): boolean {
  return settings.ctaLabel.length > 0 && settings.ctaHref.length > 0;
}

/**
 * The storefront renders nothing unless the banner is on AND has a headline.
 * Trim-aware on purpose: a whitespace-only headline is not a headline, however
 * the value reached this function.
 */
export function promoBannerVisible(settings: PromoBannerSettings): boolean {
  return settings.enabled && settings.headline.trim().length > 0;
}
