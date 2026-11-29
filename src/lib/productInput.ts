/**
 * Product-write validation shared by the admin catalogue routes (PIX-I02).
 *
 * Quick Add and Quick Edit write through the same endpoints the full editor
 * uses, so the caps, SKU normalization and duplicate handling have to live in
 * one place — a second copy is how "the quick form accepts 60 packages while
 * the API accepts 50" starts.
 */

/** A product with more than this many packages is a data-entry accident. */
export const MAX_VARIANTS_PER_PRODUCT = 50;
export const MAX_PRODUCT_NAME = 200;
export const MAX_PRODUCT_SKU = 100;
/** Descriptions are operator copy, not a document store. */
export const MAX_PRODUCT_TEXT = 5000;
export const MAX_VARIANT_LABEL = 200;

/** Trim, then cut. Keeps stored text inside the documented cap. */
export function boundedText(raw: string, max: number): string {
  const trimmed = raw.trim();
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

export type ParsedNewVariant = {
  label: string;
  price: number;
  stock: number;
  cost: number | null;
  memberPrice: number | null;
  dealerPrice: number | null;
  isActive: boolean;
};

/** Optional money field: absent/empty is null, anything else must be ≥ 0. */
export function parseTierPrice(raw: unknown): { ok: boolean; value: number | null } {
  if (raw === null || raw === undefined || raw === '') return { ok: true, value: null };
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? { ok: true, value: n } : { ok: false, value: null };
}

/**
 * A package row on create. `stock` omitted means 0 — a quick add starts with
 * no nominal stock rather than inheriting an editor default nobody typed.
 */
export function parseNewVariant(raw: Record<string, unknown>): ParsedNewVariant | null {
  const label =
    typeof raw['label'] === 'string' ? boundedText(raw['label'], MAX_VARIANT_LABEL) : '';
  if (!label) return null;

  const price = typeof raw['price'] === 'number' ? raw['price'] : Number.NaN;
  const stockRaw = raw['stock'] === undefined || raw['stock'] === null ? 0 : raw['stock'];
  const stock = typeof stockRaw === 'number' ? stockRaw : Number.NaN;
  if (!Number.isFinite(price) || price < 0) return null;
  if (!Number.isInteger(stock) || stock < 0) return null;

  const cost = parseTierPrice(raw['cost']);
  const member = parseTierPrice(raw['memberPrice']);
  const dealer = parseTierPrice(raw['dealerPrice']);
  if (!cost.ok || !member.ok || !dealer.ok) return null;

  return {
    label,
    price,
    stock,
    cost: cost.value,
    memberPrice: member.value,
    dealerPrice: dealer.value,
    isActive: raw['isActive'] !== false,
  };
}

/**
 * SKU normalization matches PUT /products/[id]: uppercase, empty means "no
 * SKU". Create used to store the raw case, so `abc` and `ABC` depended on the
 * database collation for uniqueness — one rule now.
 */
export function normalizeSku(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false };
  const sku = raw.trim().toUpperCase();
  if (sku === '') return { ok: true, value: null };
  if (sku.length > MAX_PRODUCT_SKU) return { ok: false };
  return { ok: true, value: sku };
}

/** Prisma unique-constraint violation, optionally narrowed to one field. */
export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: unknown; meta?: { target?: unknown } };
  if (e.code !== 'P2002') return false;
  if (!field) return true;
  const target = e.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return fields.some((f) => f.toLowerCase().includes(field.toLowerCase()));
}

/** Slug base from a product name; Thai characters survive (URL-encoded). */
export function slugBaseFor(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9\u0E00-\u0E7F]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'product'
  );
}
