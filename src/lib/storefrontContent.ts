import { safeRedirect } from '@/lib/safeRedirect';

export const STOREFRONT_CONTENT_KEY = 'storefrontContent';
export const STOREFRONT_CONTENT_ENDPOINT = '/api/v1/admin/settings/storefront-content';
export const STOREFRONT_UPLOAD_ENDPOINT = '/api/v1/admin/settings/storefront-content/image';

export interface AnnouncementPopupContent {
  enabled: boolean;
  title: string;
  text: string;
  image: string | null;
  imageAlt: string;
  actionLabel: string;
  actionHref: string;
}

export interface StorefrontContent {
  // Category IDs survive slug changes.
  categoryImages: Record<string, string>;
  heroImage: string | null;
  promoImage: string | null;
  popup: AnnouncementPopupContent;
}

export const EMPTY_STOREFRONT_CONTENT: StorefrontContent = {
  categoryImages: {},
  heroImage: null,
  promoImage: null,
  popup: {
    enabled: false,
    title: '',
    text: '',
    image: null,
    imageAlt: '',
    actionLabel: '',
    actionHref: '',
  },
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

export function storefrontImageKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return /^\/api\/v1\/images\/(storefront-[0-9a-f]{32}-(?:png|jpg|webp))$/.exec(value)?.[1] ?? null;
}

function image(value: unknown): string | null {
  return storefrontImageKey(value) ? (value as string) : null;
}

function actionHref(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || raw.length > 512) return '';
  if (safeRedirect(raw, '')) return raw;
  if (!/^https?:\/\//i.test(raw)) return '';
  try {
    const url = new URL(raw);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : '';
  } catch {
    return '';
  }
}

export function normalizeStorefrontContent(value: unknown): StorefrontContent {
  const raw = record(value);
  const popup = record(raw['popup']);
  const entries = Object.entries(record(raw['categoryImages'])).flatMap(([id, src]) => {
    const url = image(src);
    return url && id.length <= 191 ? [[id, url]] : [];
  });
  return {
    categoryImages: Object.fromEntries(entries),
    heroImage: image(raw['heroImage']),
    promoImage: image(raw['promoImage']),
    popup: {
      enabled: popup['enabled'] === true,
      title: text(popup['title'], 100),
      text: text(popup['text'], 700),
      image: image(popup['image']),
      imageAlt: text(popup['imageAlt'], 160),
      actionLabel: text(popup['actionLabel'], 40),
      actionHref: actionHref(popup['actionHref']),
    },
  };
}

export function parseStorefrontContent(value: string | undefined): StorefrontContent {
  try {
    return value ? normalizeStorefrontContent(JSON.parse(value)) : EMPTY_STOREFRONT_CONTENT;
  } catch {
    return EMPTY_STOREFRONT_CONTENT;
  }
}

export function popupReady(popup: AnnouncementPopupContent): boolean {
  return Boolean(popup.title || popup.text || (popup.image && popup.imageAlt));
}
