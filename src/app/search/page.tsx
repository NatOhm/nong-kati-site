import { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { FacebookLayout } from '@/components/layout/FacebookLayout';
import { Footer } from '@/components/layout/Footer';
import { PageShell } from '@/components/layout/PageShell';
import { SearchProductCard } from '@/components/product/SearchProductCard';
import { Breadcrumb } from '@/components/data-display/Breadcrumb';
import { CatalogSearchBox } from '@/components/search/CatalogSearchBox';
import { SearchToolbar } from '@/components/search/SearchToolbar';
import { SiteMascot } from '@/components/ui/SiteMascot';
import { HamsterWorried } from '@/components/ui/ClayIcons';
import { BrandImage } from '@/components/brand/BrandImage';
import { categoryIllustration } from '@/lib/categoryArt';

import { getCatalogProducts, getCategoriesWithProductCounts, type CatalogSort } from '@/lib/data';

export const dynamic = 'force-dynamic';

interface SearchPageProps {
  searchParams: Promise<{
    q?: string;
    page?: string;
    sort?: string;
    category?: string;
    available?: string;
  }>;
}

const SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: 'featured', label: 'แนะนำ' },
  { value: 'available', label: 'มีของเยอะก่อน' },
  { value: 'price-asc', label: 'ราคาต่ำ → สูง' },
  { value: 'price-desc', label: 'ราคาสูง → ต่ำ' },
  { value: 'name-asc', label: 'ชื่อ A → Z' },
  { value: 'newest', label: 'ใหม่มาก่อน' },
];

type SearchProducts = Awaited<ReturnType<typeof getCatalogProducts>>['products'];
type CategoryNode = Awaited<ReturnType<typeof getCategoriesWithProductCounts>>[number];

/** Find a category at any depth of the tree (top-level chips stay top-level). */
function findCategory(nodes: CategoryNode[], slug: string): CategoryNode | null {
  for (const node of nodes) {
    if (node.slug === slug) return node;
    const nested = findCategory((node.children ?? []) as CategoryNode[], slug);
    if (nested) return nested;
  }
  return null;
}

/** Result tiles — active variants only, matching the sellable-stock rule. */
function ProductGrid({ products }: { products: SearchProducts }): React.JSX.Element {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {products.map((product) => {
        const activeVariants = product.variants.filter((v) => v.isActive);
        const displayVariants = activeVariants.length > 0 ? activeVariants : product.variants;
        return (
          <SearchProductCard
            key={product.id}
            id={product.id}
            name={product.name}
            slug={product.slug}
            imageUrl={product.imageUrl}
            categorySlug={product.category?.slug ?? null}
            price={displayVariants[0]?.effectivePrice ?? 0}
            stock={activeVariants.reduce((sum, v) => sum + v.stock, 0)}
            variantId={activeVariants[0]?.id}
            variantCount={activeVariants.length}
            variants={activeVariants.map((v) => ({
              id: v.id,
              label: v.label,
              price: v.effectivePrice,
              effectivePrice: v.effectivePrice,
              stock: v.stock,
            }))}
          />
        );
      })}
    </div>
  );
}

function buildUrl(params: {
  q?: string | undefined;
  page?: number | undefined;
  sort?: string | undefined;
  category?: string | undefined;
  available?: boolean | undefined;
}): string {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.category) sp.set('category', params.category);
  if (params.sort && params.sort !== 'featured') sp.set('sort', params.sort);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  if (params.available) sp.set('available', '1');
  const s = sp.toString();
  return `/search${s ? `?${s}` : ''}`;
}

export async function generateMetadata({ searchParams }: SearchPageProps): Promise<Metadata> {
  const { q, category } = await searchParams;
  const query = q || '';

  return {
    title: query ? `ค้นหา "${query}"` : `สินค้าทั้งหมด`,
    description: query
      ? `ผลการค้นหา "${query}" — แอคดูหนัง ซีรีส์ ออนไลน์`
      : 'เลือกซื้อสินค้าทั้งหมด gift card ออนไลน์ โอนเงินแล้วทีมงานยืนยันและส่งโค้ด',
    robots: { index: false, follow: true },
    alternates: { canonical: '/search' },
    other: category ? { category } : {},
  };
}

export default async function SearchPage({
  searchParams,
}: SearchPageProps): Promise<React.JSX.Element> {
  const { q, page: pageParam, sort: sortParam, category, available } = await searchParams;
  const query = q || '';
  const page = parseInt(pageParam || '1', 10);
  const limit = 24;
  const sort: CatalogSort = SORT_OPTIONS.find((o) => o.value === sortParam)?.value ?? 'featured';
  // ?available=1 → hide sold-out products (review #3).
  const availableOnly = available === '1';

  let products: SearchProducts = [];
  let nearMatches: SearchProducts = [];
  let total = 0;
  let categories: Awaited<ReturnType<typeof getCategoriesWithProductCounts>> = [];
  // ?category= is only a filter if a chip can represent it. The chip row is
  // this page's statement of "you are here", and 1.1.6 makes the navbar's
  // /search entry inert whenever a slug is set — so an unknown slug used to
  // leave the page with ZERO aria-current: a grid filtered to nothing, under a
  // heading naming a category that does not exist, with nothing announcing
  // where the visitor stands. Resolve the slug against the chip list and drop
  // it when it matches nothing (1.1.7); the grid, heading, breadcrumb, chips
  // and chrome all read this one value.
  let categorySlug: string | undefined = category;
  let selectedCategory: CategoryNode | null = null;
  let dbDown = false;
  try {
    categories = await getCategoriesWithProductCounts();
    selectedCategory = category ? findCategory(categories, category) : null;
    categorySlug = selectedCategory ? category : undefined;
    const result = await getCatalogProducts(
      query,
      categorySlug,
      sort,
      page,
      limit,
      availableOnly,
    );
    products = result.products;
    total = result.total;
    // Helpful empty state: when duration/seat constraints excluded everything,
    // show the closest products without those constraints (labelled clearly).
    if (query && products.length === 0) {
      try {
        const relaxed = await getCatalogProducts(
          query,
          categorySlug,
          'featured',
          1,
          4,
          availableOnly,
          true,
        );
        nearMatches = relaxed.products;
      } catch {
        nearMatches = [];
      }
    }
  } catch {
    // DB unavailable — audit #2: an outage must not masquerade as an empty
    // store; the render below distinguishes the two states. A failed count
    // query leaves no chips, so keep the requested slug for the heading.
    dbDown = true;
    categories = [];
    categorySlug = category;
  }
  const totalPages = Math.ceil(total / limit);

  return (
    <>
      <FacebookLayout searchCategory={categorySlug}>
        {/* The layout owns the single <main> landmark (audit #4). */}
        <div>
          <PageShell>
            {/* Breadcrumb */}
            <Breadcrumb
              className="py-4"
              items={[
                { label: 'หน้าหลัก', href: '/' },
                categorySlug
                  ? { label: `หมวดหมู่: ${categorySlug}`, href: `/category/${categorySlug}` }
                  : { label: query ? 'ค้นหาสินค้า' : 'สินค้าทั้งหมด' },
              ]}
            />

            {/* Visible page anchor (audit #8): 24px mobile / 28px desktop. */}
            <h1 className="pb-4 pt-1 text-2xl font-bold text-fg md:text-[28px]">
              {query
                ? `ผลการค้นหา "${query}"`
                : categorySlug
                  ? `หมวดหมู่: ${categorySlug}`
                  : 'สินค้าทั้งหมด'}
            </h1>

            {/* Reference-grid toolbar (img 2): search left, sort dropdown + 1/N pager right.
                Audit #6: during an outage the sort/pager controls are HIDDEN —
                they operate on nothing and imply a loaded result set. */}
            <section className="pb-4">
              <Suspense fallback={<div className="h-11 w-full md:max-w-md" />}>
                <SearchToolbar
                  page={page}
                  totalPages={dbDown ? 1 : totalPages}
                  currentSort={sort}
                  sortOptions={SORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                  hideControls={dbDown}
                  basePath="/search"
                >
                  <CatalogSearchBox className="w-full" />
                </SearchToolbar>
              </Suspense>
              {/* "Available only" toggle (review #3) — hidden during an outage
                  for the same reason the sort/pager are. */}
              {!dbDown && (
                <div className="mt-3">
                  {/* Active state is the CLEAR action: it must omit
                      `available`, not echo the flag back (SHOP-01 — the
                      toggle re-applied its own filter and could never be
                      turned off). */}
                  {availableOnly ? (
                    <Link
                      href={buildUrl({
                        q: query || undefined,
                        category: categorySlug,
                        sort,
                      })}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-line-brand bg-peach-50 px-3 py-1.5 text-sm font-medium text-fg-brand"
                      aria-pressed="true"
                      aria-label="ล้างตัวกรองเฉพาะที่มีของ"
                    >
                      ✓ เฉพาะที่มีของ
                    </Link>
                  ) : (
                    <Link
                      href={buildUrl({
                        q: query || undefined,
                        category: categorySlug,
                        sort,
                        available: true,
                      })}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-line px-3 py-1.5 text-sm text-fg-secondary transition-colors hover:border-line-brand hover:text-fg-brand"
                    >
                      เฉพาะที่มีของ
                    </Link>
                  )}
                </div>
              )}
            </section>

            {/* Category chips — the active filter must be both VISIBLE and
                ANNOUNCED. Landing from the drawer (/search?category=<slug>)
                used to filter the grid with no aria-current anywhere, so the
                one-tap route read as an unfiltered catalog to assistive tech
                while the navbar's สินค้าทั้งหมด link claimed to be the current
                page. The peach classes are the visual half; aria-current is
                the same state for screen readers — never one without the
                other. */}
            <section className="pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={buildUrl({ q: query || undefined, sort, available: availableOnly })}
                  aria-current={!categorySlug ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center rounded-full border px-3 text-sm transition-colors ${
                    !categorySlug
                      ? 'border-peach-500 bg-peach-100 text-peach-800'
                      : 'border-line bg-surface text-fg-secondary hover:border-peach-400 hover:text-fg-brand'
                  }`}
                >
                  ทั้งหมด
                </Link>
                {/* A nested category (e.g. ?category=video-streaming) filters
                    the page correctly but has no top-level chip of its own —
                    name it so exactly one element still announces current. */}
                {selectedCategory &&
                  !categories.some((c) => c.slug === selectedCategory!.slug) && (
                    <Link
                      href={buildUrl({
                        q: query || undefined,
                        category: selectedCategory.slug,
                        sort,
                        available: availableOnly,
                      })}
                      aria-current="page"
                      className="inline-flex min-h-[44px] items-center rounded-full border border-peach-500 bg-peach-100 px-3 text-sm text-peach-800"
                    >
                      {selectedCategory.name}{' '}
                      <span className="text-fg-muted">({selectedCategory.productCount})</span>
                    </Link>
                  )}
                {/* DB outage: no chips loaded, but ?category= still filters the
                    page — name it, with no count to show. */}
                {dbDown && categorySlug && (
                  <span
                    aria-current="page"
                    className="inline-flex min-h-[44px] items-center rounded-full border border-peach-500 bg-peach-100 px-3 text-sm text-peach-800"
                  >
                    {categorySlug}
                  </span>
                )}
                {categories.map((cat) => {
                  const selected = categorySlug === cat.slug;
                  return (
                    <Link
                      key={cat.id}
                      href={buildUrl({
                        q: query || undefined,
                        category: cat.slug,
                        sort,
                        available: availableOnly,
                      })}
                      aria-current={selected ? 'page' : undefined}
                      className={`inline-flex min-h-[44px] items-center rounded-full border px-3 text-sm transition-colors ${
                        selected
                          ? 'border-peach-500 bg-peach-100 text-peach-800'
                          : 'border-line bg-surface text-fg-secondary hover:border-peach-400 hover:text-fg-brand'
                      }`}
                    >
                      {categoryIllustration(cat.slug) && (
                        <BrandImage
                          asset={categoryIllustration(cat.slug)!}
                          className="mr-1 h-5 w-5"
                          sizes="20px"
                        />
                      )}
                      {cat.name} <span className="text-fg-muted">({cat.productCount})</span>
                    </Link>
                  );
                })}
              </div>
            </section>

            {/* Results — dense reference-grid tiles (5 up on desktop) */}
            {products.length > 0 ? (
              <section className="pb-16">
                <ProductGrid products={products} />
              </section>
            ) : query || category ? (
              <section className="py-12 text-center">
                <SiteMascot size={96} className="mascot-sniff mx-auto mb-4" />
                <h2 className="mb-2 text-lg font-semibold text-fg">
                  {query ? <>ไม่พบสินค้า &ldquo;{query}&rdquo;</> : 'ไม่พบสินค้าในหมวดหมู่นี้'}
                </h2>
                <p className="mx-auto max-w-md text-sm text-fg-placeholder">
                  {query
                    ? 'ลองใช้คำที่สั้นลง ตรวจสอบการสะกด หรือเลือกหมวดหมู่ด้านล่าง'
                    : 'ลองเลือกหมวดหมู่อื่น หรือดูสินค้าทั้งหมด'}
                </p>
                {query && nearMatches.length > 0 && (
                  <div className="mx-auto mt-8 max-w-5xl text-left">
                    <h3 className="mb-3 text-center text-sm font-semibold text-fg">
                      สินค้าที่ใกล้เคียง
                    </h3>
                    <ProductGrid products={nearMatches} />
                  </div>
                )}
                {query && nearMatches.length === 0 && (
                  <div className="mt-5 flex justify-center">
                    <Link
                      href="/search"
                      className="transition-smart inline-flex min-h-[44px] items-center justify-center rounded-full border border-line bg-surface px-6 text-sm font-semibold text-fg hover:border-clay-400"
                    >
                      ดูสินค้าทั้งหมด
                    </Link>
                  </div>
                )}
              </section>
            ) : dbDown ? (
              // Audit round 2 #1: the outage state must stay inside the normal
              // shell. A button onClick here CRASHES a server component
              // ("Event handlers cannot be passed to Client Component props")
              // and took the whole /search frame down during a DB outage —
              // anchors are the correct primitive in a server tree.
              <section className="py-16 text-center" role="alert">
                {/* Recoverable outage → worried hamster (retry possible); the
                    sleeping one is reserved for fatal 404/error pages. */}
                <HamsterWorried size={96} className="mx-auto mb-4" />
                <h2 className="mb-2 text-2xl font-bold text-fg">โหลดสินค้าไม่สำเร็จ</h2>
                <p className="mx-auto max-w-md text-base text-fg-muted">
                  ไม่สามารถโหลดสินค้าได้ในขณะนี้ (ไม่ใช่เพราะสินค้าหมด) — ลองกดรีเฟรชหรือกลับหน้าแรก
                  หากยังมีปัญหาติดต่อฝ่ายสนับสนุนทาง LINE
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    href="/search"
                    className="transition-smart inline-flex min-h-[44px] items-center justify-center rounded-full bg-peach-500 px-6 text-sm font-semibold text-white shadow-clay-sm hover:bg-peach-400"
                  >
                    ลองอีกครั้ง
                  </Link>
                  <Link
                    href="/"
                    className="transition-smart inline-flex min-h-[44px] items-center justify-center rounded-full border border-line bg-surface px-6 text-sm font-semibold text-fg hover:border-clay-400"
                  >
                    กลับหน้าแรก
                  </Link>
                </div>
              </section>
            ) : (
              <section className="py-16 text-center">
                <SiteMascot size={96} className="mascot-sniff mx-auto mb-4" />
                <h2 className="mb-2 text-lg font-semibold text-fg">ยังไม่มีสินค้าในร้าน</h2>
                <p className="text-sm text-fg-placeholder">
                  น้องแฮมสเตอร์กำลังเก็บสินค้ามาวาง — กลับมาใหม่ภายหลังนะ
                </p>
              </section>
            )}
          </PageShell>
        </div>
      </FacebookLayout>

      <Footer />
    </>
  );
}
