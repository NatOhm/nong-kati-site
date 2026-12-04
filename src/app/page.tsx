import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { FacebookLayout } from '@/components/layout/FacebookLayout';
import { Footer } from '@/components/layout/Footer';
import { ProductCard } from '@/components/product/ProductCard';
import { ProductGrid } from '@/components/product/ProductGrid';
import { StructuredData } from '@/components/data-display/StructuredData';

import { HeroCarousel } from '@/components/home/HeroCarousel';
import { HeroStage } from '@/components/home/HeroStage';
import { StepsSection } from '@/components/home/StepsSection';
import { CategoryShowcase } from '@/components/home/CategoryShowcase';
import { PromoBanner } from '@/components/home/PromoBanner';
import { FarewellSection } from '@/components/home/FarewellSection';
import { FAQAccordion } from '@/components/home/FAQAccordion';
import { StatsCounter } from '@/components/home/StatsCounter';
import { LINEChatButton } from '@/components/home/LINEChatButton';
import { ScrollToTop } from '@/components/home/ScrollToTop';
import { HomeArt } from '@/components/brand/HomeArt';
import { HomeThemeLettering } from '@/components/brand/HomeScene';

import {
  getCategoriesWithProductCounts,
  getFaqSettings,
  getFeaturedProducts,
  getHeroSlides,
  getStorefrontStats,
  getTrustBadgesSettings,
  getOgShareSettings,
  getPromoBannerSettings,
} from '@/lib/data';
import { DEFAULT_TRUST_BADGES } from '@/lib/trustBadges';
import { DEFAULT_PROMO_BANNER } from '@/lib/promoBanner';
import { filterEmptyAppGroups, splitAppGroups } from '@/lib/appGroups';
import { publicOrigin } from '@/lib/siteConfig';

export const dynamic = 'force-dynamic';

/**
 * Section heading for the product band.
 *
 * The reference uses two approved lettering exports: สินค้าขายดีแนะนำ on
 * desktop and the shorter สินค้าแนะนำ on a phone. Both are decorative images;
 * the Thai words stay as a hidden heading so the section keeps a real name for
 * search engines and screen readers.
 */
function FeaturedHeading(): React.JSX.Element {
  return (
    <div className="mb-2 flex items-center justify-between gap-3 md:mb-4">
      <div className="flex min-w-0 items-center gap-1.5">
        <HomeArt asset="section-gold-crown" className="h-5 w-5 shrink-0 md:h-7 md:w-7" />
        <HomeThemeLettering light="gt-04-featured" dark="gt-04-featured-night-cream" className="h-6 md:hidden" />
        <HomeThemeLettering light="gt-04-featured-bestsellers" dark="gt-04-featured-bestsellers-night-cream" className="hidden h-8 md:inline-block" />
        <h2 className="sr-only">สินค้าขายดีแนะนำ</h2>
      </div>
      <Link
        href="/recommended"
        className="-my-3 inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-fg-brand-strong shadow-clay-xs transition-colors hover:border-peach-300 hover:shadow-clay-sm"
      >
        ดูทั้งหมด
        <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </div>
  );
}

/**
 * og:title / og:description are admin-editable at /management/og-share
 * (SiteSetting['ogShare'], see lib/ogShareSettings). The search snippet
 * (title/description) stays fixed — only the share-preview copy moves.
 */
export async function generateMetadata(): Promise<Metadata> {
  const og = await getOgShareSettings();
  return {
    // No manual brand suffix — the root template appends "— Nong-Kati" (audit #12).
    title: 'ซื้อแอคดูหนัง ซีรีส์ Netflix Spotify และอื่นๆ ราคาดี',
    description:
      'ซื้อแอคดูหนัง ซีรีส์ Netflix Spotify YouTube ราคาดี โอนเงินพร้อมส่งสลิปยืนยัน ทีมงานยืนยันแล้วส่งโค้ดถึงอีเมล',
    openGraph: {
      title: og.ogTitle,
      description: og.ogDescription,
      type: 'website',
      locale: 'th_TH',
      url: './',
    },
    alternates: { canonical: './' },
  };
}

export default async function HomePage(): Promise<React.JSX.Element> {
  // These six are independent, and every query costs a full round trip to the
  // remote MySQL (~200 ms each). Run them together instead of back to back:
  // the serial version measured 2.4 s of DB time on the homepage, the parallel
  // one ~1 s. allSettled keeps the old partial-degrade behaviour — one bad
  // fetcher no longer costs the sections that did load.
  const [categoriesR, featuredR, heroR, statsR, faqR, trustR, promoR] = await Promise.allSettled([
    getCategoriesWithProductCounts(),
    getFeaturedProducts(),
    getHeroSlides(),
    getStorefrontStats(),
    getFaqSettings(),
    getTrustBadgesSettings(),
    getPromoBannerSettings(),
  ] as const);

  const settle = <T,>(r: PromiseSettledResult<T>, fallback: T, label: string): T => {
    if (r.status === 'fulfilled') return r.value;
    console.error(
      `[HomePage] ${label} failed, rendering degraded state:`,
      r.reason instanceof Error ? r.reason.message : r.reason,
    );
    return fallback;
  };
  const dbDown = [categoriesR, featuredR, statsR].some((r) => r.status === 'rejected');
  const categories = settle(categoriesR, [], 'categories');
  const featuredProducts = settle(featuredR, [], 'featured products');
  const heroSlides = settle(heroR, [], 'hero slides');
  const stats: Awaited<ReturnType<typeof getStorefrontStats>> | null = settle(
    statsR,
    null,
    'storefront stats',
  );
  const faqSettings = settle(faqR, { enabled: true, items: [] }, 'faq settings');
  const trustBadges = settle(trustR, DEFAULT_TRUST_BADGES, 'trust badges');
  const promoBanner = settle(promoR, DEFAULT_PROMO_BANNER, 'promo banner');

  // Main groups keep their sub-apps instead of being flattened away (staff can
  // configure แอปดูหนัง/ซีรีส์ with children), then the empties are dropped so
  // the band only ever shows categories a customer can actually buy in.
  const { groups: appGroups, looseApps } = filterEmptyAppGroups(splitAppGroups(categories));
  const categoryTiles = [...appGroups, ...looseApps];

  // Hero v2: a price anchor is the one thing the old hero never said, and it
  // needs no extra query — the featured variants are already awaited above.
  const heroPrices = featuredProducts.flatMap((p) => p.variants.map((v) => v.effectivePrice));
  const heroPrice = heroPrices.length > 0 ? Math.min(...heroPrices) : null;

  return (
    <>
      <StructuredData
        type="organization"
        data={{
          name: 'Nong-Kati',
          url: publicOrigin(),
          description: 'ซื้อ gift card ออนไลน์ โอนเงินแล้วทีมงานยืนยันและส่งโค้ด',
        }}
      />

      <FacebookLayout surface="stage">
        {/* Hero carousel — admin-managed promo banners (hidden until configured) */}
        {heroSlides.length > 0 && <HeroCarousel slides={heroSlides} />}

        {/* Hero — NK 2.0 reference composition: the accepted layer set, GT-01
            lettering, the approved Hero Mascot V2 and the live copy/CTA/price.
            The admin-managed trust badges are drawn inside the stage, as the
            reference does, instead of as a second strip below it. */}
        <HeroStage price={heroPrice} trust={trustBadges} />

        {/* วิธีการสั่งซื้อ — GT-05 heading, GT-06 markers, three mascots.
            `#steps` is the desktop navigation's วิธีการสั่งซื้อ destination; the
            scroll margin clears the sticky bar, not the section. */}
        <div id="steps" className="scroll-mt-24">
          <StepsSection />
        </div>

        {/* Data-outage alert (audit round 2 #4): during a DB outage the
            catalogue region must not silently render as an empty shop — an
            explicit recoverable alert replaces it. Server-rendered anchors
            only (no client handlers in this tree). */}
        {dbDown && (
          <section role="alert" className="px-4 pb-4 md:px-8">
            <div className="border-error bg-error mx-auto flex max-w-2xl flex-col items-center gap-3 rounded-2xl border px-6 py-6 text-center">
              <p className="text-lg font-bold text-fg">โหลดสินค้าไม่สำเร็จ</p>
              <p className="text-base text-fg-muted">
                ช่วงนี้ระบบขัดข้องชั่วคราว (ไม่ใช่เพราะสินค้าหมด) — ลองรีเฟรชอีกครั้ง
                หรือแวะร้านใหม่ภายหลัง
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/"
                  className="transition-smart inline-flex min-h-[44px] items-center justify-center rounded-full bg-peach-500 px-6 text-sm font-semibold text-white shadow-clay-sm hover:bg-peach-400"
                >
                  ลองอีกครั้ง
                </Link>
                <Link
                  href="/orders/lookup"
                  className="transition-smart inline-flex min-h-[44px] items-center justify-center rounded-full border border-line bg-surface px-6 text-sm font-semibold text-fg hover:border-clay-400"
                >
                  ค้นหาคำสั่งซื้อเดิม
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* หมวดหมู่สินค้า — CAT-01…CAT-03 compositions with live names/counts. */}
        <CategoryShowcase
          items={categoryTiles.map((group) => ({
            id: group.id,
            slug: group.slug,
            name: group.name,
            icon: group.icon,
            productCount: group.productCount,
          }))}
        />

        {/* สินค้าขายดีแนะนำ — five across at the widths the reference draws. */}
        {featuredProducts.length > 0 && (
          <section className="px-3 pb-6 pt-2 md:px-8 md:pb-8 md:pt-4">
            <div className="mx-auto max-w-[1200px]">
              <FeaturedHeading />
              <ProductGrid columns={5}>
                {featuredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    id={product.id}
                    name={product.name}
                    slug={product.slug}
                    shortDescription={product.shortDescription}
                    imageUrl={product.imageUrl}
                    categoryName={product.category.name}
                    categorySlug={product.category.slug}
                    price={product.variants[0]?.effectivePrice ?? 0}
                    promotion={product.variants[0]?.promotion}
                    stock={product.variants.reduce((sum, v) => sum + v.stock, 0)}
                    variantId={product.variants[0]?.id}
                    variantCount={product.variants.length}
                    variants={product.variants.map((v) => ({
                      id: v.id,
                      label: v.label,
                      price: v.effectivePrice,
                      effectivePrice: v.effectivePrice,
                      stock: v.stock,
                      promotion: v.promotion,
                    }))}
                  />
                ))}
              </ProductGrid>
            </div>
          </section>
        )}

        {/* Promotion (D16) — off by default and a no-op when off: it renders no
            band, no gap and no placeholder. The reference composition only
            exists while the shop actually runs a campaign. */}
        <PromoBanner settings={promoBanner} />

        {/* Stats — real counts, plain numbers, horizontal, at the bottom.
            Hidden entirely during an outage: zero rows read as “no business”
            — they return with the data. */}
        {stats && (
          <StatsCounter
            stats={[
              { value: stats.products, label: 'สินค้า' },
              { value: stats.stock, label: 'สต๊อก' },
            ]}
          />
        )}
        <FarewellSection>
          {/* `#faq` is the desktop navigation's คำถามที่พบบ่อย destination. */}
          {faqSettings.enabled && (
            <div id="faq" className="scroll-mt-24">
              <FAQAccordion items={faqSettings.items} />
            </div>
          )}
        </FarewellSection>
      </FacebookLayout>

      <Footer homeTransition />

      {/* Client-side overlays */}
      <LINEChatButton />
      <ScrollToTop />
    </>
  );
}
