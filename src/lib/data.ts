/**
 * Data Provider — Prisma-backed queries for the catalog.
 * Replaces the M2 seed-data mock with real database queries.
 */

import { cache } from 'react';

import { prisma } from '@/lib/db';
import { parseFaqSettings, type FaqSettings } from '@/lib/faqSettings';
import {
  DEFAULT_TRUST_BADGES,
  parseTrustBadges,
  type TrustBadgesSettings,
} from '@/lib/trustBadges';
import { DEFAULT_OG_SHARE, parseOgShare, type OgShareSettings } from '@/lib/ogShareSettings';
import {
  DEFAULT_PROMO_BANNER,
  parsePromoBanner,
  type PromoBannerSettings,
} from '@/lib/promoBanner';
import {
  DEFAULT_PRODUCT_FRAME_SETTINGS,
  parseProductFrameSettings,
  toPublicProductFrameConfig,
  type ProductFrameSettings,
  type PublicProductFrameConfig,
} from '@/lib/productFrames';
import { normalizeTier, tierPrice, type PriceTier } from '@/lib/pricing';
import { applyPromotionDiscount, getEligiblePromotions } from '@/lib/promotions';
import { sellableStock } from '@/lib/stock';
import { rankSearchProducts, type SearchableProduct } from '@/lib/search/ranking';

// ─── Tier-aware price resolution ──────────────────────

/**
 * The requesting customer's price tier for this request.
 * Reads the nk_session cookie via React.cache — one DB hit per request no
 * matter how many product fetchers run (works in server components AND
 * route handlers). Falls back to retail (base prices) for guests.
 */
const getRequestTier = cache(async (): Promise<PriceTier> => {
  const { cookies } = await import('next/headers');
  // Next 15: cookies() is async — await before reading.
  const cookieStore = await cookies();
  const token = cookieStore.get('nk_session')?.value;
  if (!token) return 'retail';
  const { getCustomerFromToken } = await import('@/api/customerAuth');
  const customer = await getCustomerFromToken(token).catch(() => null);
  return customer ? normalizeTier(customer.tier) : 'retail';
});

export function resolveTier(): Promise<PriceTier> {
  return getRequestTier();
}

// ─── Types ────────────────────────────────────────────

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  children: CategoryItem[];
  /** Aggregate product count (set by getCategoriesWithProductCounts / getCategoryBySlug). */
  productCount?: number;
  /** Representative product image for app-tile grids (client mockup style). */
  imageUrl?: string | null;
  /** Slug of that representative product — enables direct package-page links. */
  productSlug?: string | null;
}

export interface ProductVariant {
  id: string;
  label: string;
  /** Retail price — the base that tier prices fall back to. */
  price: number;
  /** Price for this request's tier (== price for retail/guests). */
  effectivePrice: number;
  stock: number;
  isActive: boolean;
  sortOrder: number;
  promotion?: {
    name: string;
    originalPriceThb: number;
    discountedPriceThb: number;
    expiresAt: string | null;
  };
}

export interface ProductItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  imageUrl: string | null;
  categoryId: string;
  category: { id: string; name: string; slug: string };
  variants: ProductVariant[];
  aliases: string[];
  tags: { id: string; name: string; slug: string }[];
  isActive: boolean;
  isFeatured: boolean;
  createdAt: string;
}

// ─── Category helpers ─────────────────────────────────

function buildCategoryTree(
  cats: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
    parentId: string | null;
    sortOrder: number;
    isActive: boolean;
  }[],
): CategoryItem[] {
  const map = new Map<string, CategoryItem>();
  const roots: CategoryItem[] = [];

  for (const cat of cats) {
    map.set(cat.id, {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      icon: cat.icon,
      parentId: cat.parentId,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
      children: [],
    });
  }

  for (const cat of cats) {
    const node = map.get(cat.id)!;
    if (cat.parentId) {
      const parent = map.get(cat.parentId);
      if (parent) parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  // Sort children by sortOrder
  function sortTree(nodes: CategoryItem[]) {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const node of nodes) sortTree(node.children);
  }
  sortTree(roots);

  return roots;
}

// ─── Category Queries ─────────────────────────────────

export async function getTopLevelCategories(): Promise<CategoryItem[]> {
  const cats = await prisma.category.findMany({ orderBy: { sortOrder: 'asc' } });
  return buildCategoryTree(cats);
}

/**
 * Get categories with product counts (for homepage cards).
 * Parent categories show the SUBTREE total (own + all descendants), so a
 * type-level group like แอปดูหนัง/ซีรีส์ counts every app nested under it.
 */
/** Representative product image + slug per category id (app-tile grids). */
async function getCategoryImageMaps(): Promise<{
  firstImage: Map<string, string>;
  firstSlug: Map<string, string>;
}> {
  const imgProducts = await prisma.product.findMany({
    where: { isActive: true, imageUrl: { not: null } },
    select: { categoryId: true, imageUrl: true, slug: true },
    orderBy: { createdAt: 'asc' },
  });
  const firstImage = new Map<string, string>();
  const firstSlug = new Map<string, string>();
  for (const p of imgProducts) {
    if (p.imageUrl && !firstImage.has(p.categoryId)) {
      firstImage.set(p.categoryId, p.imageUrl);
      firstSlug.set(p.categoryId, p.slug);
    }
  }
  return { firstImage, firstSlug };
}

/** Request-scoped cache: the search chips, the home tiles and the drawer all
 *  ask for the same list inside one render. */
export const getCategoriesWithProductCounts = cache(getCategoriesWithProductCountsUncached);

async function getCategoriesWithProductCountsUncached(): Promise<
  (CategoryItem & { productCount: number })[]
> {
  const [cats, { firstImage, firstSlug }] = await Promise.all([
    prisma.category.findMany({
      // Customer navigation offers LIVE categories only. `isActive: false` is a
      // staff-side switch (a retired or half-built group), and this reader is
      // what the homepage cards, the /search chip row and the phone drawer all
      // link from — so a deactivated record used to appear as a category link
      // with 0 products, which is the zero-product "PIX I05" entry Codex saw in
      // both preview drawers (owner correction, 2026-12-06). The product count
      // was already filtered to active products; the category itself was not.
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      // Count only sellable products: a chip counting hidden products can show
      // (2) above a listing that correctly returns none.
      include: { _count: { select: { products: { where: { isActive: true } } } } },
    }),
    // Representative product image per category (client mockup: app tiles lead
    // with the artwork). First active product image in the subtree; parents
    // inherit their first child's image. Independent of the category query, so
    // it runs alongside it instead of paying a second round trip after it.
    getCategoryImageMaps(),
  ]);
  const ownCount = new Map(cats.map((c) => [c.id, c._count.products]));
  const countMap = new Map(cats.map((c) => [c.id, c._count.products]));

  const resolveImage = (id: string): { img: string; slug: string } | null => {
    const own = firstImage.get(id);
    if (own) return { img: own, slug: firstSlug.get(id) ?? '' };
    for (const c of cats) {
      if (c.parentId === id) {
        const inherited = resolveImage(c.id);
        if (inherited) {
          firstImage.set(id, inherited.img);
          firstSlug.set(id, inherited.slug);
          return inherited;
        }
      }
    }
    return null;
  };
  for (const c of cats) resolveImage(c.id);

  // Aggregate up the tree: children first (flat list is sorted, but do a
  // proper reverse pass so depth > 2 also lands correctly).
  const byId = new Map(cats.map((c) => [c.id, c]));
  for (const c of [...cats].reverse()) {
    if (c.parentId) {
      countMap.set(c.parentId, (countMap.get(c.parentId) ?? 0) + (countMap.get(c.id) ?? 0));
    }
  }
  void byId;
  const tree = buildCategoryTree(cats);
  function enrich(nodes: CategoryItem[]): (CategoryItem & { productCount: number })[] {
    return nodes.map((n) => ({
      ...n,
      productCount: countMap.get(n.id) ?? ownCount.get(n.id) ?? 0,
      imageUrl: firstImage.get(n.id) ?? null,
      productSlug: firstSlug.get(n.id) ?? null,
      children: enrich(n.children),
    }));
  }
  return enrich(tree);
}

/** All descendant category ids of a category (excluding itself). */
async function getDescendantIds(categoryId: string): Promise<string[]> {
  const cats = await prisma.category.findMany({ select: { id: true, parentId: true } });
  const childrenOf = new Map<string, string[]>();
  for (const c of cats) {
    if (c.parentId) {
      const list = childrenOf.get(c.parentId) ?? [];
      list.push(c.id);
      childrenOf.set(c.parentId, list);
    }
  }
  const out: string[] = [];
  const walk = (id: string) => {
    for (const child of childrenOf.get(id) ?? []) {
      out.push(child);
      walk(child);
    }
  };
  walk(categoryId);
  return out;
}

export async function getCategoryTree(): Promise<CategoryItem[]> {
  const cats = await prisma.category.findMany({ orderBy: { sortOrder: 'asc' } });
  return buildCategoryTree(cats);
}

/** Request-scoped cache: generateMetadata and the page resolve the same slug. */
export const getCategoryBySlug = cache(getCategoryBySlugUncached);

async function getCategoryBySlugUncached(slug: string): Promise<{
  category: CategoryItem;
  breadcrumb: { id: string; name: string; slug: string }[];
} | null> {
  const cats = await prisma.category.findMany({ orderBy: { sortOrder: 'asc' } });
  const tree = buildCategoryTree(cats);
  const { firstImage, firstSlug } = await getCategoryImageMaps();

  function findInTree(
    nodes: CategoryItem[],
    trail: { id: string; name: string; slug: string }[],
  ): { category: CategoryItem; breadcrumb: { id: string; name: string; slug: string }[] } | null {
    for (const node of nodes) {
      const newTrail = [...trail, { id: node.id, name: node.name, slug: node.slug }];
      if (node.slug === slug) return { category: node, breadcrumb: newTrail };
      if (node.children.length > 0) {
        const found = findInTree(node.children, newTrail);
        if (found) return found;
      }
    }
    return null;
  }

  const result = findInTree(tree, []);
  if (!result) return null;
  // Enrich the found node's children with tile artwork + product counts
  // (app-tile grid needs both for the pill and package-page deep link).
  const childCounts = await prisma.category.findMany({
    where: { parentId: result.category.id },
    select: { id: true, _count: { select: { products: { where: { isActive: true } } } } },
  });
  const countOf = new Map(childCounts.map((c) => [c.id, c._count.products]));
  result.category.children = result.category.children.map((c) => ({
    ...c,
    productCount: countOf.get(c.id) ?? 0,
    imageUrl: firstImage.get(c.id) ?? null,
    productSlug: firstSlug.get(c.id) ?? null,
  }));
  return result;
}

export async function getAllCategorySlugs(): Promise<string[]> {
  // Sitemap accuracy (Package C): a deactivated category is retired or
  // half-built staff-side, so `/category/<slug>` still answers with an empty
  // shell and the sitemap was submitting those dead ends to search engines.
  // The storefront navigation already hides them (see
  // getCategoriesWithProductCounts); the sitemap now agrees.
  const cats = await prisma.category.findMany({
    where: { isActive: true },
    select: { slug: true },
  });
  return cats.map((c) => c.slug);
}

// ─── Product helpers ───────────────────────────────────

function mapProduct(
  p: any,
  cat: { id: string; name: string; slug: string } | null,
  tier: PriceTier = 'retail',
): ProductItem {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    shortDescription: p.description ? p.description.replace(/<[^>]+>/g, '').slice(0, 100) : null,
    imageUrl: p.imageUrl,
    categoryId: p.categoryId,
    category: cat ?? { id: '', name: '', slug: '' },
    variants: (p.variants ?? []).map((v: any) => ({
      id: v.id,
      label: v.label,
      price: Number(v.price),
      effectivePrice: tierPrice(Number(v.price), tier, {
        memberPrice: v.memberPrice != null ? Number(v.memberPrice) : null,
        dealerPrice: v.dealerPrice != null ? Number(v.dealerPrice) : null,
      }),
      stock: v._count ? sellableStock(v.stock, v._count.giftCodes) : v.stock,
      isActive: v.isActive,
      sortOrder: v.sortOrder,
    })),
    aliases: (p.aliases ?? []).map((a: any) => a.alias),
    tags: (p.tags ?? []).map((pt: any) => ({
      id: pt.tag.id,
      name: pt.tag.name,
      slug: pt.tag.slug,
    })),
    isActive: p.isActive,
    isFeatured: p.isFeatured,
    createdAt: p.createdAt?.toISOString?.() ?? new Date().toISOString(),
  };
}

/** Attach only unconditional product-page promotion prices; cart thresholds are
 * evaluated against the whole eligible cart by the authoritative preview. */
async function decoratePromotionPrices(products: ProductItem[]): Promise<ProductItem[]> {
  if (products.length === 0) return products;
  const promotions = (await getEligiblePromotions(products.map((product) => product.id))).filter(
    (promotion) => promotion.minSpendThb === null || promotion.minSpendThb <= 0,
  );
  if (promotions.length === 0) return products;
  return products.map((product) => ({
    ...product,
    variants: product.variants.map((variant) => {
      const applicable = promotions.filter(
        (promotion) => promotion.scope === 'all' || promotion.productIds.includes(product.id),
      );
      const candidates = applicable
        .map((promotion) => {
          const original = variant.effectivePrice;
          const discounted = applyPromotionDiscount(
            original,
            promotion.discountType,
            promotion.discountValue,
          );
          return { promotion, original, discounted };
        })
        .filter(
          (candidate) => candidate.discounted > 0 && candidate.discounted < candidate.original,
        );
      candidates.sort((a, b) => a.discounted - b.discounted);
      const best = candidates[0];
      return best
        ? {
            ...variant,
            promotion: {
              name: best.promotion.name,
              originalPriceThb: best.original,
              discountedPriceThb: best.discounted,
              expiresAt: best.promotion.expiresAt?.toISOString() ?? null,
            },
          }
        : variant;
    }),
  }));
}

// ─── Catalog ordering (review finding #3, 2026-10-05) ───

/**
 * Lightweight ordering keys.
 *
 * Ordering is computed over the WHOLE matching set in memory and only then
 * sliced, so page N+1 continues page N's sequence exactly. That select
 * must therefore carry every field the comparators need — including
 * `stock`, which the original `getCatalogProducts` key select never
 * fetched (`variants: { select: { price: true } }`). That omission is why
 * NO sort in the app could ever have been stock-aware, and it is also why
 * a sold-out product dominated the default first page.
 */
interface CatalogOrderKey {
  id: string;
  name: string;
  createdAt: Date;
  isFeatured: boolean;
  variants: {
    label: string;
    price: unknown;
    stock: number;
    isActive: boolean;
    _count?: { giftCodes: number };
  }[];
}

const catalogOrderSelect = {
  id: true,
  name: true,
  createdAt: true,
  isFeatured: true,
  variants: {
    select: {
      label: true,
      price: true,
      stock: true,
      isActive: true,
      _count: { select: { giftCodes: { where: { status: 'available' } } } },
    },
  },
} as const;

/**
 * "At least one ACTIVE variant has something deliverable" — nominal stock AND
 * an available account. `stock > 0` alone advertised variants whose codes were
 * all sold: the PDP showed them sold out while the listing/quick view still
 * offered "ใส่ตะกร้า" (SHOP-02). Same rule the catalogue card, quick view and
 * PDP now share.
 */
const AVAILABILITY_FILTER = {
  some: {
    stock: { gt: 0 },
    isActive: true,
    giftCodes: { some: { status: 'available' } },
  },
} as const;

/** Sellable units across ACTIVE variants only (never nominal stock alone). */
function totalStock(key: CatalogOrderKey): number {
  return key.variants.reduce(
    (sum, v) =>
      v.isActive
        ? sum +
          (v._count
            ? sellableStock(Number(v.stock ?? 0), Number(v._count.giftCodes ?? 0))
            : Number(v.stock ?? 0))
        : sum,
    0,
  );
}

/**
 * Leading comparator for every sort: anything purchasable outranks
 * anything sold out. Applied before the requested sort rather than as one
 * more option, because burying a purchasable product under sold-out ones
 * was the complaint — it should not be reachable by forgetting a sort.
 */
function byAvailability(a: CatalogOrderKey, b: CatalogOrderKey): number {
  const aIn = totalStock(a) > 0;
  const bIn = totalStock(b) > 0;
  if (aIn !== bIn) return aIn ? -1 : 1;
  return 0;
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, 'th');
}

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Total, deterministic ordering. Every path ends in `byName || byId` so
 * equal-key products never swap places between two requests — without
 * that, page 1 of the catalog could repeat or drop an item.
 */
function orderCatalogKeys<T extends CatalogOrderKey>(keys: T[], sort: CatalogSort): T[] {
  const minPriceOf = (p: T): number | null =>
    p.variants.length ? Math.min(...p.variants.map((v) => Number(v.price))) : null;

  const cmp: (a: T, b: T) => number =
    sort === 'price-asc' || sort === 'price-desc'
      ? (a, b) => {
          // Products without variants sink to the bottom in either direction.
          const pa = minPriceOf(a);
          const pb = minPriceOf(b);
          if (pa === null && pb === null) return byName(a, b) || byId(a, b);
          if (pa === null) return 1;
          if (pb === null) return -1;
          const d = sort === 'price-asc' ? pa - pb : pb - pa;
          return d !== 0 ? d : byName(a, b) || byId(a, b);
        }
      : sort === 'name-asc'
        ? (a, b) => byName(a, b) || byId(a, b)
        : sort === 'newest'
          ? (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || byName(a, b) || byId(a, b)
          : sort === 'available'
            ? // Best-stocked first; the most likely to actually be bought.
              (a, b) => totalStock(b) - totalStock(a) || byName(a, b) || byId(a, b)
            : // featured: featured first, then name, then id — deterministic
              (a, b) => Number(b.isFeatured) - Number(a.isFeatured) || byName(a, b) || byId(a, b);

  // byAvailability wraps EVERY sort, including 'available' itself (where
  // it is a no-op because the stock comparison already separates them).
  return [...keys].sort((a, b) => byAvailability(a, b) || cmp(a, b));
}

// ─── Product Queries ───────────────────────────────────

export async function getFeaturedProducts(): Promise<ProductItem[]> {
  // Independent work, one round trip each — resolve the tier alongside the query.
  const [products, tier] = await Promise.all([
    prisma.product.findMany({
      where: { isFeatured: true, isActive: true },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        variants: {
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
      },
        aliases: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    resolveTier(),
  ]);

  return decoratePromotionPrices(products.map((p) => mapProduct(p, p.category, tier)));
}

export async function getProductsByCategory(
  slug: string,
  page: number = 1,
  limit: number = 24,
  sort: CatalogSort = 'featured',
  availableOnly: boolean = false,
): Promise<{ products: ProductItem[]; total: number }> {
  const cat = await prisma.category.findUnique({ where: { slug } });
  if (!cat) return { products: [], total: 0 };

  // Type-level parent categories show every product in their subtree.
  const descendantIds = await getDescendantIds(cat.id);
  const categoryIds = [cat.id, ...descendantIds];
  const where: CatalogWhere = { categoryId: { in: categoryIds }, isActive: true };
  if (availableOnly) where.variants = AVAILABILITY_FILTER;

  const tier = await resolveTier();

  // Same global-ordering-then-slice shape as getCatalogProducts: before this
  // the category page ordered with a plain `createdAt desc` skip/take, so a
  // product's position could differ between page 1 and page 2 of the same
  // listing and nothing was ordered by stock at all (review finding #3).
  const keys = await prisma.product.findMany({
    where,
    select: catalogOrderSelect,
  });
  const ordered = orderCatalogKeys(keys, sort);
  const total = ordered.length;
  const pageIds = ordered.slice((page - 1) * limit, page * limit).map((k) => k.id);
  if (pageIds.length === 0) return { products: [], total };

  const rows = await prisma.product.findMany({
    where: { id: { in: pageIds } },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      variants: {
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
      },
      aliases: true,
    },
  });
  const rowById = new Map(rows.map((r) => [r.id, r]));

  return {
    products: await decoratePromotionPrices(
      pageIds
        .map((id) => rowById.get(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .map((p) => mapProduct(p, p.category, tier)),
    ),
    total,
  };
}

export async function getProductBySlug(slug: string): Promise<ProductItem | null> {
  // The product row and the request's price tier are independent — running
  // them in parallel saves one remote-MySQL round trip (~200 ms) on every
  // product page (client ask 2026-11-13: "ทำไงให้เว็บมันเปิดไว ๆ").
  const [p, tier] = await Promise.all([
    prisma.product.findUnique({
      where: { slug, isActive: true },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        variants: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
          // Deliverable units, so the stock badge and quantity cap match what
          // the pricing resolver accepts (a manual restock with no codes must
          // not advertise stock).
          include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
        },
        aliases: true,
        tags: { include: { tag: true } },
      },
    }),
    resolveTier(),
  ]);

  if (!p) return null;
  return (await decoratePromotionPrices([mapProduct(p, p.category, tier)]))[0] ?? null;
}

export async function getAllProductSlugs(): Promise<string[]> {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    select: { slug: true },
  });
  return products.map((p) => p.slug);
}

export type CatalogSort =
  | 'featured'
  | 'price-asc'
  | 'price-desc'
  | 'name-asc'
  | 'newest'
  /** Best-stocked first. Availability already leads every other sort. */
  | 'available';

/** Shared `where` shape for the catalog queries. */
type CatalogWhere = {
  isActive: boolean;
  OR?: Array<
    | { name: { contains: string } }
    | { description: { contains: string } }
    | { aliases: { some: { alias: { contains: string } } } }
  >;
  categoryId?: string | { in: string[] };
  variants?: { some: { stock: { gt: number }; isActive: boolean } };
};

/**
 * Full catalog query with sorting — used by the "สินค้าทั้งหมด" page.
 * When query is empty, returns every active product.
 *
 * Ordering is computed over the ENTIRE matching set before pagination, so
 * page N+1 continues page N's sequence exactly. Sort keys are fetched with a
 * lightweight select, sorted with deterministic tiebreakers, then only the
 * requested page's ids are hydrated with full includes.
 */
export async function getCatalogProducts(
  query: string,
  categorySlug: string | undefined,
  sort: CatalogSort,
  page: number = 1,
  limit: number = 24,
  availableOnly: boolean = false,
  /** Ignore duration/seat constraints — only for the empty-result near matches. */
  relaxed: boolean = false,
): Promise<{ products: ProductItem[]; total: number }> {
  const trimmed = query.trim();
  const where: CatalogWhere = { isActive: true };

  if (categorySlug) {
    const cat = await prisma.category.findUnique({ where: { slug: categorySlug } });
    if (!cat) return { products: [], total: 0 };
    // Match the chip counts and /category/[...slug]: a category listing shows
    // the whole subtree, not only direct children (client feedback 19 Oct —
    // "work space (2)" rendered an empty /search result list because both
    // products sat in child categories).
    const descendantIds = await getDescendantIds(cat.id);
    where.categoryId = { in: [cat.id, ...descendantIds] };
  }
  if (availableOnly) where.variants = AVAILABILITY_FILTER;

  let ordered: CatalogOrderKey[];
  if (trimmed) {
    // Relevance search runs in application code after one lightweight select:
    // name, description, aliases, variant labels and category are needed to
    // normalize Thai/English text, recognize durations/seats, tolerate typos
    // and rank exact matches. Visibility rules stay in `where` above.
    const keys = await prisma.product.findMany({
      where,
      select: {
        ...catalogOrderSelect,
        slug: true,
        description: true,
        category: { select: { name: true, slug: true } },
        aliases: { select: { alias: true } },
      },
    });
    const searchable: SearchableProduct[] = keys.map((k) => ({
      id: k.id,
      name: k.name,
      slug: k.slug,
      description: k.description ?? null,
      aliases: (k.aliases ?? []).map((a) => a.alias),
      categoryName: k.category?.name ?? '',
      categorySlug: k.category?.slug ?? '',
      variants: (k.variants ?? []).map((v) => ({ label: v.label ?? '' })),
    }));
    const ranked = rankSearchProducts(searchable, trimmed, { relaxed });
    const scoreById = new Map(ranked.map((r) => [r.id, r.score]));
    const matched = keys.filter((k) => scoreById.has(k.id));
    if (sort === 'featured') {
      // Default search order: availability first (existing storefront rule),
      // then relevance, then deterministic name/id tie-breakers.
      ordered = [...matched].sort(
        (a, b) =>
          byAvailability(a, b) ||
          (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0) ||
          byName(a, b) ||
          byId(a, b),
      );
    } else {
      ordered = orderCatalogKeys(matched, sort);
    }
  } else {
    // Lightweight pass: only the fields needed to order the full matching set.
    const keys = await prisma.product.findMany({ where, select: catalogOrderSelect });
    ordered = orderCatalogKeys(keys, sort);
  }

  const total = ordered.length;
  const pageIds = ordered.slice((page - 1) * limit, page * limit).map((k) => k.id);
  if (pageIds.length === 0) return { products: [], total };

  const tier = await resolveTier();

  const rows = await prisma.product.findMany({
    where: { id: { in: pageIds } },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      variants: {
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
      },
      aliases: true,
    },
  });
  const rowById = new Map(rows.map((r) => [r.id, r]));

  return {
    products: await decoratePromotionPrices(
      pageIds
        .map((id) => rowById.get(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .map((p) => mapProduct(p, p.category, tier)),
    ),
    total,
  };
}

export async function searchProducts(
  query: string,
  page: number = 1,
  limit: number = 24,
): Promise<{ products: ProductItem[]; total: number; query: string }> {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return { products: [], total: 0, query: '' };

  const where = {
    isActive: true,
    OR: [
      { name: { contains: trimmed } },
      { description: { contains: trimmed } },
      { aliases: { some: { alias: { contains: trimmed } } } },
    ],
  };

  const tier = await resolveTier();
  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, slug: true } },
        variants: {
        orderBy: { sortOrder: 'asc' },
        include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
      },
        aliases: true,
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products: await decoratePromotionPrices(products.map((p) => mapProduct(p, p.category, tier))),
    total,
    query: trimmed,
  };
}

export interface SearchSuggestion {
  name: string;
  slug: string;
  categoryName: string;
  categorySlug: string;
  imageUrl: string | null;
  /** Lowest effective price of a sellable (or otherwise active) variant. */
  price: number;
  available: boolean;
  /** Sellable units across active variants (same number the result card shows). */
  stock: number;
}

export async function getSearchSuggestions(
  query: string,
  limit: number = 6,
): Promise<SearchSuggestion[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // Reuse the real catalog reader so suggestions follow the same visibility,
  // pricing and ranking rules as the search results page.
  const { products } = await getCatalogProducts(trimmed, undefined, 'featured', 1, Math.max(limit, 6));

  return products.slice(0, limit).map((p) => {
    const active = p.variants.filter((v) => v.isActive);
    const sellable = active.filter((v) => v.stock > 0);
    const priced = sellable.length > 0 ? sellable : active.length > 0 ? active : p.variants;
    const price = priced.length > 0 ? Math.min(...priced.map((v) => v.effectivePrice)) : 0;
    const stock = active.reduce((sum, v) => sum + v.stock, 0);
    return {
      name: p.name,
      slug: p.slug,
      categoryName: p.category.name,
      categorySlug: p.category.slug,
      imageUrl: p.imageUrl,
      price,
      available: stock > 0,
      stock,
    };
  });
}

/**
 * Wishlist products for the profile รายการโปรด tab — newest wish first.
 */
export async function getWishlistProducts(customerId: string): Promise<ProductItem[]> {
  const wishes = await prisma.wishlistItem.findMany({
    where: { customerId },
    orderBy: { createdAt: 'desc' },
    include: {
      product: {
        include: {
          category: { select: { id: true, name: true, slug: true } },
          variants: {
            where: { isActive: true },
            orderBy: { sortOrder: 'asc' },
            include: { _count: { select: { giftCodes: { where: { status: 'available' } } } } },
          },
          aliases: true,
        },
      },
    },
  });
  const tier = await resolveTier();
  return decoratePromotionPrices(
    wishes
      .filter((w) => w.product.isActive)
      .map((w) => mapProduct(w.product, w.product.category, tier)),
  );
}

/** Ids the customer has wished — for heart states on cards. */
export async function getWishlistIds(customerId: string): Promise<string[]> {
  const rows = await prisma.wishlistItem.findMany({
    where: { customerId },
    select: { productId: true },
  });
  return rows.map((r) => r.productId);
}

/** How many customers have this product on their wishlist (social proof). */
export async function getProductWishCount(productId: string): Promise<number> {
  return prisma.wishlistItem.count({ where: { productId } });
}

export interface WishRankedProduct {
  product: ProductItem;
  wishCount: number;
}

/**
 * Most-wished active products — the "ลูกค้าคนอื่นก็ถูกใจ" social-proof row.
 * Wishlist ties are broken by newest wish so fresh interest bubbles up.
 */
export async function getMostWishedProducts(
  excludeProductId: string,
  limit = 6,
): Promise<WishRankedProduct[]> {
  const ranked = await prisma.wishlistItem.groupBy({
    by: ['productId'],
    where: { product: { isActive: true, id: { not: excludeProductId } } },
    _count: { productId: true },
    orderBy: [{ _count: { productId: 'desc' } }, { _max: { createdAt: 'desc' } }],
    take: limit,
  });
  if (ranked.length === 0) return [];
  const ids = ranked.map((r) => r.productId);
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, isActive: true },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
      aliases: true,
    },
  });
  const tier = await resolveTier();
  const decorated = await decoratePromotionPrices(
    products.map((p) => mapProduct(p, p.category, tier)),
  );
  const byId = new Map(decorated.map((p) => [p.id, p]));
  return ranked.flatMap((r) => {
    const product = byId.get(r.productId);
    return product ? [{ product, wishCount: r._count.productId }] : [];
  });
}

// ─── Site Settings (announcement bar etc.) ──────────────

export interface AnnouncementContent {
  message: string;
  href: string | null;
  enabled: boolean;
}

/**
 * Read the storefront announcement bar from the DB (SiteSetting key
 * 'announcement'). Falls back to the built-in default when unset or
 * malformed, so the bar never breaks the page render.
 */
export async function getAnnouncement(): Promise<AnnouncementContent> {
  // No fabricated fallback (audit 2026-09-28): the old default announced a
  // specific discount — pointing at a stale product slug — on every page
  // until an admin happened to configure a real announcement. With nothing
  // configured the bar simply does not render.
  const disabled: AnnouncementContent = { message: '', href: null, enabled: false };
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'announcement' } });
    if (!row) return disabled;
    const parsed = JSON.parse(row.value) as Partial<AnnouncementContent>;
    if (typeof parsed.message !== 'string' || parsed.message.trim() === '') return disabled;
    return {
      message: parsed.message,
      href: typeof parsed.href === 'string' ? parsed.href : null,
      enabled: parsed.enabled !== false,
    };
  } catch {
    return disabled;
  }
}

export interface ManualTransferInfo {
  enabled: boolean;
  /**
   * Automatic wallet credit from a verified slip. DISABLED unless an operator
   * turns it on after a controlled live-slip check: an unproven auto-credit
   * must never reach all customers just because a build deployed.
   */
  autoTopupEnabled: boolean;
  /** Name on the receiving account — shown as-is. */
  accountName: string | null;
  accountNumber: string | null;
  /** 'promptpay' | 'bank' — controls the icon/label in checkout. */
  accountType: 'promptpay' | 'bank';
  bankName: string | null;
  /**
   * Optional STATIC bank-QR image (uploaded via /api/v1/admin/upload) shown
   * beside the account details — for QRs the bank issues against the raw
   * account (no amount embedded). Served same-origin, admin-controlled.
   */
  qrImageUrl: string | null;
}

/**
 * Manual bank-transfer instructions shown in checkout when the real Omise
 * gateway is not implemented yet (customers transfer and upload a slip;
 * the admin confirms). Read from the SiteSetting key 'manual-transfer'
 * (admin-editable via /api/v1/admin/settings/manual-transfer); unset or
 * malformed rows render nothing rather than breaking checkout.
 */
export async function getManualTransferInfo(): Promise<ManualTransferInfo> {
  const empty: ManualTransferInfo = {
    enabled: false,
    autoTopupEnabled: false,
    accountName: null,
    accountNumber: null,
    accountType: 'promptpay',
    bankName: null,
    qrImageUrl: null,
  };
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'manual-transfer' } });
    if (!row) return empty;
    const parsed = JSON.parse(row.value) as Partial<ManualTransferInfo>;
    const type = parsed.accountType === 'bank' ? 'bank' : 'promptpay';
    return {
      enabled: parsed.enabled === true,
      autoTopupEnabled: parsed.autoTopupEnabled === true,
      accountName: typeof parsed.accountName === 'string' ? parsed.accountName : null,
      accountNumber: typeof parsed.accountNumber === 'string' ? parsed.accountNumber : null,
      accountType: type,
      bankName: typeof parsed.bankName === 'string' ? parsed.bankName : null,
      // Only accept upload-produced paths — defence in depth (the settings
      // validator already enforces this at write time).
      qrImageUrl:
        typeof parsed.qrImageUrl === 'string' &&
        /^\/api\/v1\/images\/[0-9a-z-]+$/i.test(parsed.qrImageUrl)
          ? parsed.qrImageUrl
          : null,
    };
  } catch {
    return empty;
  }
}

// ─── Storefront stats (homepage StatsCounter) ───────────

export interface StorefrontStats {
  customers: number;
  products: number;
  itemsSold: number;
  stock: number;
}

/** Real counts for the homepage stats band (client ask: plain numbers). */
export async function getStorefrontStats(): Promise<StorefrontStats> {
  const [customers, products, sold, stock] = await Promise.all([
    prisma.customer.count(),
    prisma.product.count({ where: { isActive: true } }),
    prisma.orderItem.aggregate({
      where: { order: { status: 'completed' } },
      _sum: { quantity: true },
    }),
    prisma.productVariant.aggregate({
      where: { product: { isActive: true } },
      _sum: { stock: true },
    }),
  ]);
  return {
    customers,
    products,
    itemsSold: sold._sum.quantity ?? 0,
    stock: stock._sum.stock ?? 0,
  };
}

// ─── Hero carousel (admin-managed slides) ───────────────

export interface HeroSlideContent {
  id: string;
  /** Image banner; null = text deal card (label only). */
  imageUrl: string | null;
  /** object-position for the cover crop; null = centred. */
  imageFocus: string | null;
  /** Promo deal text — the old ticker's role, now admin-editable per slide. */
  label: string | null;
  href: string | null;
  alt: string;
}

/**
 * Active homepage carousel slides in display order. Empty list is normal
 * (carousel not configured yet) — callers hide the section.
 */
export async function getHeroSlides(): Promise<HeroSlideContent[]> {
  try {
    const rows = await prisma.heroSlide.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      imageUrl: r.imageUrl,
      imageFocus: r.imageFocus,
      label: r.label,
      href: r.href,
      alt: r.alt,
    }));
  } catch (e) {
    console.error('[data] getHeroSlides failed:', e instanceof Error ? e.message : e);
    return [];
  }
}

// ─── FAQ (admin-managed, public storefront accordion) ───────

/**
 * Read the FAQ settings (SiteSetting key 'faq') for the storefront accordion:
 * the section's visibility flag plus its rows. The admin API stays
 * permission-gated, so the force-dynamic homepage reads the row directly here
 * — visitors never hit the authenticated endpoint.
 * Answers come back sanitized via parseFaqSettings (see lib/faqRichText).
 */
export async function getFaqSettings(): Promise<FaqSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'faq' } });
    if (!row) return { enabled: true, items: [] };
    return parseFaqSettings(row.value);
  } catch (e) {
    console.error('[data] getFaqSettings failed:', e instanceof Error ? e.message : e);
    return { enabled: true, items: [] };
  }
}

// ─── Trust badges (admin-managed homepage "ทำไมต้อง Nong-Kati?" section) ──

/**
 * Read the trust-badge settings (SiteSetting key 'trustBadges'): section
 * visibility + heading + the badge rows. Same reasoning as getFaqSettings —
 * the force-dynamic homepage reads the row directly, visitors never hit the
 * authenticated admin endpoint. No row / failure falls back to the built-in
 * section so the storefront keeps the copy that shipped hardcoded.
 */
export async function getTrustBadgesSettings(): Promise<TrustBadgesSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'trustBadges' } });
    if (!row) return structuredClone(DEFAULT_TRUST_BADGES);
    return parseTrustBadges(row.value);
  } catch (e) {
    console.error('[data] getTrustBadgesSettings failed:', e instanceof Error ? e.message : e);
    return structuredClone(DEFAULT_TRUST_BADGES);
  }
}

/**
 * Read the homepage promotional banner (SiteSetting key 'promoBanner').
 * Off by default: no row, a malformed row or a read failure all answer the
 * disabled default, and the storefront then renders no section at all.
 */
export async function getPromoBannerSettings(): Promise<PromoBannerSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'promoBanner' } });
    if (!row) return { ...DEFAULT_PROMO_BANNER };
    return parsePromoBanner(row.value);
  } catch (e) {
    console.error('[data] getPromoBannerSettings failed:', e instanceof Error ? e.message : e);
    return { ...DEFAULT_PROMO_BANNER };
  }
}

/**
 * Read the product-frame settings (SiteSetting key 'productFrames').
 *
 * Off by default: no row, a malformed row or a read failure all answer the
 * disabled default, so deploying this feature changes nothing on the
 * storefront until an administrator turns it on.
 */
export async function getProductFrameSettings(): Promise<ProductFrameSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'productFrames' } });
    if (!row) return { ...DEFAULT_PRODUCT_FRAME_SETTINGS };
    return parseProductFrameSettings(row.value);
  } catch (e) {
    console.error('[data] getProductFrameSettings failed:', e instanceof Error ? e.message : e);
    return { ...DEFAULT_PRODUCT_FRAME_SETTINGS };
  }
}

/** The storefront-safe subset the ProductFrameProvider hands to the browser. */
export async function getPublicProductFrameConfig(): Promise<PublicProductFrameConfig> {
  return toPublicProductFrameConfig(await getProductFrameSettings());
}

// ─── Share-preview copy (OG card + homepage link preview) ─────────────────

/**
 * Read the share-preview settings (SiteSetting key 'ogShare'): weblink card
 * headline/channels/pills + homepage og:title/og:description. Same reasoning
 * as getTrustBadgesSettings — the force-dynamic homepage (and the
 * opengraph-image route) reads the row directly, visitors never hit the
 * authenticated admin endpoint. No row / failure falls back to the copy that
 * shipped hardcoded.
 */
export async function getOgShareSettings(): Promise<OgShareSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'ogShare' } });
    if (!row) return structuredClone(DEFAULT_OG_SHARE);
    return parseOgShare(row.value);
  } catch (e) {
    console.error('[data] getOgShareSettings failed:', e instanceof Error ? e.message : e);
    return structuredClone(DEFAULT_OG_SHARE);
  }
}

// ─── Appearance (runtime theme) ─────────────────────────

export interface AppearanceContent {
  /** Accent color as "#rrggbb"; null = built-in peach. */
  accent: string | null;
  /** Global animation speed: slow | normal | fast | off. */
  speed: 'slow' | 'normal' | 'fast' | 'off';
  /** Admin-uploaded mascot image (path under /api/v1/images/) — null = built-in hamster. */
  mascotUrl: string | null;
}

const SPEEDS = ['slow', 'normal', 'fast', 'off'] as const;

/**
 * Read the runtime theme settings (SiteSetting key 'appearance'). Admin sets
 * accent color + animation speed + mascot image; the layout turns this into
 * CSS vars, and the mascot swap reads it directly.
 */
export async function getAppearance(): Promise<AppearanceContent> {
  const fallback: AppearanceContent = { accent: null, speed: 'normal', mascotUrl: null };
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'appearance' } });
    if (!row) return fallback;
    const parsed = JSON.parse(row.value) as Partial<AppearanceContent>;
    return {
      accent:
        typeof parsed.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accent)
          ? parsed.accent
          : null,
      speed: SPEEDS.includes(parsed.speed as (typeof SPEEDS)[number])
        ? (parsed.speed as AppearanceContent['speed'])
        : 'normal',
      mascotUrl:
        typeof parsed.mascotUrl === 'string' && parsed.mascotUrl.startsWith('/api/v1/images/')
          ? parsed.mascotUrl
          : null,
    };
  } catch {
    return fallback;
  }
}

// ─── Store info (footer/contact) ─────────────────────────

export interface StoreInfoContent {
  name: string | null;
  description: string | null;
  email: string | null;
  phone: string | null;
  line: string | null;
  lineUrl: string | null;
  facebook: string | null;
}

/**
 * Read editable store info (SiteSetting key 'store-info') used by the
 * footer and contact surfaces. Nulls mean "use the built-in default".
 */
export async function getStoreInfo(): Promise<StoreInfoContent> {
  const empty: StoreInfoContent = {
    name: null,
    description: null,
    email: null,
    phone: null,
    line: null,
    lineUrl: null,
    facebook: null,
  };
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'store-info' } });
    if (!row) return empty;
    const parsed = JSON.parse(row.value) as Partial<StoreInfoContent>;
    const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null);
    return {
      name: str(parsed.name),
      description: str(parsed.description),
      email: str(parsed.email),
      phone: str(parsed.phone),
      line: str(parsed.line),
      lineUrl: str(parsed.lineUrl),
      facebook: str(parsed.facebook),
    };
  } catch {
    return empty;
  }
}
