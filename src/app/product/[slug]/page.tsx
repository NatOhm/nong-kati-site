import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';

import { FacebookLayout } from '@/components/layout/FacebookLayout';

export const dynamic = 'force-dynamic';
import { Footer } from '@/components/layout/Footer';
import { PageShell } from '@/components/layout/PageShell';
import { Breadcrumb } from '@/components/data-display/Breadcrumb';
import { StructuredData } from '@/components/data-display/StructuredData';
import { ProductDetailClient } from '@/components/product/ProductDetailClient';
import { formatThb } from '@/utils/format';
import { decodeSlugParam } from '@/utils/slugParam';

import { getProductBySlug, getProductWishCount, getMostWishedProducts } from '@/lib/data';
import { publicOrigin } from '@/lib/siteConfig';
import { WishCounterBadge } from '@/components/product/WishCounterBadge';
import { AlsoWished } from '@/components/product/AlsoWished';
import { RecentlyViewedTracker } from '@/components/product/RecentlyViewedTracker';
import { BrandImage } from '@/components/brand/BrandImage';
import { categoryIllustration } from '@/lib/categoryArt';
import { cn } from '@/utils/cn';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  // Next percent-encodes dynamic segments — decode before the DB lookup, or
  // every non-ASCII slug (Thai product names) 404s. See utils/slugParam.ts.
  const slug = decodeSlugParam(rawSlug);
  let product: Awaited<ReturnType<typeof getProductBySlug>> = null;
  try {
    product = await getProductBySlug(slug);
  } catch {
    return { title: 'สินค้า' };
  }

  // Metadata runs BEFORE any Suspense boundary flushes, so calling
  // notFound() here (and not only in the component) is what actually yields
  // a genuine 404 status — after streaming has begun Next can no longer set
  // the status code and a missing product would ship as a soft-404 HTTP 200.
  if (!product) {
    notFound();
  }

  const siteUrl = publicOrigin();
  // Canonical/OG must be a valid encoded URL — the decoded slug may be Thai.
  const productUrl = `${siteUrl}/product/${encodeURIComponent(slug)}`;

  return {
    title: `${product.name} — ซื้อบัตรออนไลน์`,
    description:
      product.shortDescription || `ซื้อ ${product.name} ออนไลน์ โอนเงินแล้วทีมงานยืนยันและส่งโค้ด`,
    alternates: { canonical: productUrl },
    openGraph: {
      title: product.name,
      description: product.shortDescription || `ซื้อ ${product.name} ออนไลน์`,
      type: 'website',
      url: productUrl,
      ...(product.imageUrl && { images: [{ url: product.imageUrl }] }),
    },
  };
}

export default async function ProductPage({
  params,
}: ProductPageProps): Promise<React.JSX.Element> {
  const { slug: rawSlug } = await params;
  const slug = decodeSlugParam(rawSlug);
  let product: Awaited<ReturnType<typeof getProductBySlug>> = null;
  try {
    product = await getProductBySlug(slug);
  } catch {
    // DB unavailable — render a retryable error state. NOTE: `notFound()` is
    // deliberately OUTSIDE this try — it throws Next's own control-flow
    // error, which a catch here would swallow and turn a missing product
    // into a fake "system down" page (audit 2026-09-28: soft-404 with
    // misleading copy + HTTP 200).
    return (
      <>
        <FacebookLayout>
          <PageShell>
            <section className="py-16 text-center">
              <h1 className="text-2xl font-bold text-fg">โหลดสินค้าไม่สำเร็จ</h1>
              <p className="mt-4 text-fg-muted">ลองรีเฟรชอีกครั้ง หรือกลับมาใหม่ภายหลัง</p>
              <Link href="/" className="mt-4 inline-block text-fg-brand hover:underline">
                กลับหน้าหลัก
              </Link>
            </section>
          </PageShell>
        </FacebookLayout>
        <Footer />
      </>
    );
  }
  if (!product) notFound();
  const siteUrl = publicOrigin();
  const productUrl = `${siteUrl}/product/${encodeURIComponent(slug)}`;
  const totalStock = product.variants.reduce((sum, v) => sum + v.stock, 0);
  // Social proof: real wishlist table (both degrade gracefully to empty).
  const [wishCount, alsoWished] = await Promise.all([
    getProductWishCount(product.id).catch(() => 0),
    getMostWishedProducts(product.id, 6).catch(() => []),
  ]);

  return (
    <>
      <RecentlyViewedTracker
        product={{
          slug,
          name: product.name,
          imageUrl: product.imageUrl,
          price: product.variants[0]?.price ?? 0,
        }}
      />

      <StructuredData
        type="product"
        data={{
          name: product.name,
          description: product.description || product.shortDescription || '',
          url: productUrl,
          image: product.imageUrl || undefined,
          brand: 'Nong-Kati',
          category: product.category.name,
          offers: {
            price: product.variants[0]?.price ?? 0,
            priceCurrency: 'THB',
            availability:
              totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            url: productUrl,
          },
        }}
      />

      <StructuredData
        type="organization"
        data={{
          name: 'Nong-Kati',
          url: siteUrl,
        }}
      />

      <FacebookLayout>
        <PageShell>
          {/* Breadcrumb */}
          <Breadcrumb
            className="py-4"
            items={[
              { label: 'หน้าหลัก', href: '/' },
              { label: product.category.name, href: `/category/${product.category.slug}` },
              { label: product.name },
            ]}
          />

          {/* Product Detail — reference layout (img 2): wide banner + overlaid
              title/heart left with description under it; numbered buy steps right */}
          <div className="grid gap-8 pb-16 md:grid-cols-5">
            {/* Banner + description */}
            <div className="flex flex-col gap-5 md:col-span-2">
              <div className="relative overflow-hidden rounded-2xl border border-line-subtle bg-surface shadow-clay-sm">
                <div className="aspect-[16/9] w-full">
                  {product.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images or inline QR; next/image optimizer has no remote pattern for these hosts
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    // No admin image: the product's own category illustration
                    // fills the banner instead of a floating gamepad emoji, so
                    // the page carries approved artwork on the surface a
                    // customer looks at first. `categoryIllustration` reuses the
                    // same keyword mapping as the listing chips.
                    <div
                      className={cn(
                        'flex h-full w-full items-center justify-center',
                        'bg-gradient-to-br from-peach-50 via-surface to-blush-50',
                        'dark:from-peach-900/30 dark:via-surface dark:to-coral-900/25',
                      )}
                    >
                      {categoryIllustration(product.category.slug) ? (
                        <BrandImage
                          asset={categoryIllustration(product.category.slug)!}
                          className="h-28 w-28 md:h-36 md:w-36"
                          sizes="(min-width: 768px) 144px, 112px"
                          priority
                        />
                      ) : null}
                    </div>
                  )}
                </div>
                {/* Title over a scrim (img 2) — heart stays clickable */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-4 pb-3.5 pt-14">
                  <h1 className="font-display text-xl font-bold text-white drop-shadow-sm md:text-2xl">
                    {product.name}
                  </h1>
                </div>
                <div className="absolute bottom-3.5 right-3.5">
                  <WishCounterBadge productId={product.id} initialCount={wishCount} />
                </div>
              </div>

              {/* Description under the banner (img 2) */}
              {product.description && (
                <div className="max-w-none text-sm leading-relaxed text-fg-muted">
                  {/* Admin descriptions are multi-line (7 products carry
                      newlines); without pre-line the browser collapsed them
                      into one run-on sentence, e.g. the "1. … 2. …" redeem
                      steps on YouTube Premium. */}
                  <p className="whitespace-pre-line break-words">{product.description}</p>
                </div>
              )}

              {/* Tags — free-form labels beyond the category (client ask) */}
              {product.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {product.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="rounded-full bg-peach-100 px-2.5 py-1 text-xs font-medium text-peach-800"
                    >
                      #{tag.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Buy steps */}
            <div className="md:col-span-3">
              <ProductDetailClient
                productId={product.id}
                productName={product.name}
                productSlug={product.slug}
                categorySlug={product.category.slug}
                categoryName={product.category.name}
                thumbnailUrl={product.imageUrl}
                variants={product.variants}
              />
            </div>
          </div>

          {/* Wishlist social proof — most-wished products (hidden when empty) */}
          <AlsoWished items={alsoWished} />
        </PageShell>
      </FacebookLayout>

      <Footer />
    </>
  );
}
