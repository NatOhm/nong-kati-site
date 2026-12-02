import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Crown } from 'lucide-react';

import { FacebookLayout } from '@/components/layout/FacebookLayout';
import { Footer } from '@/components/layout/Footer';
import { ProductCard } from '@/components/product/ProductCard';
import { CategoryIcon } from '@/components/product/CategoryIcon';
import { ProductGrid } from '@/components/product/ProductGrid';
import { StructuredData } from '@/components/data-display/StructuredData';

import { HeroCarousel } from '@/components/home/HeroCarousel';
import { HeroStage } from '@/components/home/HeroStage';
import { StatsCounter } from '@/components/home/StatsCounter';
import { TrustBadges } from '@/components/home/TrustBadges';
import { FAQAccordion } from '@/components/home/FAQAccordion';
import { PromoBanner } from '@/components/home/PromoBanner';
import { LINEChatButton } from '@/components/home/LINEChatButton';
import { ScrollToTop } from '@/components/home/ScrollToTop';
import { ScrollReveal } from '@/components/home/ScrollReveal';
import { MascotArt } from '@/components/brand/MascotArt';
import { BrandImage } from '@/components/brand/BrandImage';
import { categoryIllustration } from '@/lib/categoryArt';
import type { BrandIllustrationId } from '@/lib/brandIllustrations';
import { PawIcon } from '@/components/ui/ClayIcons';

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
import { cn } from '@/utils/cn';

export const dynamic = 'force-dynamic';

/** Warm tints the category bento cycles through when a tile has no identity
 *  artwork (unknown category, or an admin image occupying the art slot). */
const BENTO_TINTS = [
  'bg-peach-100 dark:bg-peach-900/30',
  'bg-blush-50 dark:bg-coral-900/25',
  'bg-oat dark:bg-clay-800',
];

/**
 * Category identity → tile tint (D13). Light relationships are the approved
 * ones — Streaming peach, Music pink, Tools golden cream, Editing lavender —
 * and the dark values live in globals.css as cocoa surfaces. Keyed by the
 * stable illustration mapping, never by product or display name.
 */
const CATEGORY_TINT: Record<string, string> = {
  'category-streaming': 'tile-streaming',
  'category-music': 'tile-music',
  'category-tools': 'tile-tools',
  'category-editing': 'tile-editing',
};

/**
 * Section heading with the mockup's crown + pill link. Local to the homepage
 * (no other page shares this shape yet), so it stays a function here rather
 * than a new component.
 */
function SectionHeading({
  title,
  href,
  hrefLabel = 'ดูทั้งหมด',
  art,
}: {
  title: string;
  href: string;
  hrefLabel?: string;
  /** Approved decorative piece standing in for the old lucide crown. */
  art?: BrandIllustrationId;
}): React.JSX.Element {
  return (
    <div className="mb-2 flex items-center justify-between gap-3 md:mb-3">
      <h2 className="flex min-w-0 items-center gap-1.5 text-lg font-bold text-fg md:text-xl">
        {art ? (
          <BrandImage asset={art} className="h-6 w-6 shrink-0" sizes="24px" />
        ) : (
          <Crown size={18} className="shrink-0 text-amber-600" aria-hidden="true" />
        )}
        <span className="min-w-0 break-words leading-snug">{title}</span>
      </h2>
      <Link
        href={href}
        className="-my-3 inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-fg-brand-strong shadow-clay-xs transition-colors hover:border-peach-300 hover:shadow-clay-sm"
      >
        {hrefLabel}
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
  // the bento only ever shows categories a customer can actually buy in.
  const { groups: appGroups, looseApps } = filterEmptyAppGroups(splitAppGroups(categories));

  // The bento's wide tile: the group with the most products. Loose apps join
  // the grid after the groups so a flat catalogue still renders.
  // IS-03: the phone grid is dense two-up — no tile spans both columns, so
  // the four categories form a 2×2 block instead of a full-width tile plus an
  // orphan row. Desktop already rendered every tile one-up.
  const bentoTiles = [...appGroups, ...looseApps];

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

        {/* Hero stage — Immersive Storefront Composition 02 (IS-02/IS-03).
            The layered environment, headline treatment, art slot and approved
            decorative marks live in HeroStage so art direction can replace one
            module without touching the copy, the CTA target or this page's data. */}
        <HeroStage price={heroPrice} />

        {/* Trust strip — directly under the hero, exactly as in the mockup */}
        <TrustBadges settings={trustBadges} />

        {/* How It Works — วิธีการซื้อ. Pill heading + three clay cards; the
            mockup's arrow flow is decorative (aria-hidden) and only appears
            once the cards sit side by side. */}
        <ScrollReveal>
          {/* IS-04: the stage tint fades into the page across the order strip,
              so the categories and product rows sit on the plain cream the rest
              of the site uses instead of a third coloured band. */}
          {/* Phone padding is tuned to the fold contract: with a live
              announcement strip above the hero, the first category tile must
              still start within 720px, so the band gives back 8px at phone
              widths and keeps the approved md spacing untouched. */}
          <section className="stage-recede px-4 pb-2 pt-2 md:px-8 md:py-8">
            <div className="mx-auto max-w-[1200px]">
              {/* Left-aligned pill, as the approved composition draws it. */}
              <h2 className="mb-2 flex w-fit items-center gap-1.5 rounded-full bg-peach-100 px-3.5 py-1 text-sm font-bold text-fg-brand-strong shadow-clay-xs md:mb-4 md:px-4 md:py-1.5 dark:bg-peach-900/40 dark:text-peach-200">
                <PawIcon size={16} aria-hidden="true" />
                วิธีการซื้อ ง่ายๆ ใน 3 ขั้นตอน
              </h2>
              {/* Below `sm` this is a compact strip (nk-01 §6.2): one band, three
                  inline steps, descriptions hidden. The client moved วิธีการซื้อ
                  to the top of the flow, and the full three-card stack measured
                  403px at 390 wide — that alone pushed the category grid 176px
                  past the fold. The strip costs ~56px and puts the grid back in
                  the first viewport. From `sm` up nothing changes. */}
              {/* PA-05: the phone row is three small illustrated cards, not one
                  inline strip — the approved pose stands on its own hill above
                  a concise label, exactly as the narrow concept draws it. The
                  card is 77px tall (the concept's measure) and the copy is the
                  same approved wording, so nothing is re-written for phones. */}
              <div className="grid grid-cols-3 gap-2 sm:hidden">
                {[
                  {
                    step: '01',
                    title: 'เลือกสินค้า',
                    art: <MascotArt asset="shopping" fallbackSize={40} sizes="40px" className="mascot-sniff h-10 w-10" />,
                  },
                  {
                    step: '02',
                    title: 'ชำระเงิน',
                    art: <MascotArt asset="payment" fallbackSize={40} sizes="40px" className="mascot-beg h-10 w-10" />,
                  },
                  {
                    step: '03',
                    title: 'รับโค้ด',
                    art: <MascotArt asset="celebrate" fallbackSize={40} sizes="40px" className="mascot-celebrate h-10 w-10" />,
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="relative flex min-h-[77px] flex-col items-center justify-end gap-0.5 overflow-hidden rounded-2xl border border-line-subtle bg-surface px-1.5 pb-1.5 pt-1 shadow-clay"
                  >
                    <span aria-hidden="true" className="step-hill" />
                    <span className="relative z-10">{item.art}</span>
                    <span className="relative z-10 flex items-center gap-1">
                      {/* `tabular-nums` + `nowrap`: a two-digit step used to wrap
                          into "0" / "1" at 360px, which read as a different number. */}
                      <span className="shrink-0 whitespace-nowrap text-[10px] font-bold tabular-nums text-peach-700 dark:text-peach-200">
                        {item.step}
                      </span>
                      <span className="min-w-0 whitespace-nowrap text-[11px] font-medium leading-tight text-fg">
                        {item.title}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              {/* `sm` is 480px in this project, and three cards there leave the
                  text column ~20px wide (one character per line). Side-by-side
                  starts at md (768px) instead. */}
              <div className="hidden grid-cols-1 gap-3 sm:grid md:grid-cols-3 md:gap-4">
                {[
                  {
                    step: '1',
                    title: 'เลือกสินค้า',
                    desc: 'เลือกประเภทบัตรและราคาที่ต้องการจากหน้าร้านของเรา',
                    // Sniffing around the shelves = browsing.
                    art: (
                      <MascotArt
                        asset="shopping"
                        fallbackSize={56}
                        sizes="(min-width: 768px) 88px, 64px"
                        className="mascot-sniff h-[64px] w-[64px] md:h-[88px] md:w-[88px]"
                      />
                    ),
                  },
                  {
                    step: '2',
                    title: 'ชำระเงิน',
                    desc: 'โอนเงินแล้วส่งสลิปยืนยัน',
                    // Anxious waiting while the slip is checked — on-brand, and it
                    // sets up the payoff on step 03.
                    art: (
                      <MascotArt
                        asset="payment"
                        fallbackSize={60}
                        sizes="(min-width: 768px) 88px, 64px"
                        className="mascot-beg h-[64px] w-[64px] md:h-[88px] md:w-[88px]"
                      />
                    ),
                  },
                  {
                    step: '3',
                    title: 'รับโค้ด',
                    desc: 'รับโค้ดหลังยืนยันการชำระเงิน',
                    // Code delivered.
                    art: (
                      <MascotArt
                        asset="celebrate"
                        fallbackSize={60}
                        sizes="(min-width: 768px) 88px, 64px"
                        className="mascot-celebrate h-[64px] w-[64px] md:h-[88px] md:w-[88px]"
                      />
                    ),
                  },
                ].map((item, i) => (
                  <div
                    key={item.step}
                    className="relative flex items-center gap-3 rounded-2xl border border-line-subtle bg-surface p-4 text-left shadow-clay transition-transform duration-fast ease-out-quart hover:-translate-y-0.5"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-peach-500 text-sm font-bold text-white shadow-clay-sm">
                      {item.step}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-fg">{item.title}</h3>
                      <p className="text-xs leading-snug text-fg-muted">{item.desc}</p>
                    </div>
                    {/* PA-05: the approved pose stands on a low local hill in a
                        padded box — 106px of target on desktop, as the concept
                        measures. The hill is absolute, so it adds depth and no
                        height, and the card keeps its live step number. */}
                    <span className="relative flex h-[76px] w-[76px] shrink-0 items-end justify-center overflow-hidden rounded-2xl md:h-[106px] md:w-[106px]">
                      <span aria-hidden="true" className="step-hill" />
                      <span className="relative z-10">{item.art}</span>
                    </span>
                    {i < 2 && (
                      <ArrowRight
                        size={18}
                        aria-hidden="true"
                        className="absolute -right-[15px] top-1/2 hidden -translate-y-1/2 text-fg-placeholder md:block"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </ScrollReveal>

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

        {/* Categories bento — group tiles only, no zero-product rows. The
            widest tile is the group with the most products (featureAppGroupId);
            loose categories join the same grid so a flat catalogue still
            renders. Each tile links to its category page. */}
        {bentoTiles.length > 0 && (
          <ScrollReveal>
            <section className="px-4 pb-5 pt-3 md:px-8 md:py-7">
              <div className="mx-auto max-w-[1200px]">
                <SectionHeading title="หมวดหมู่สินค้า" href="/search" art="decor-vol2-03" />
                <div
                  className={cn(
                    'grid grid-cols-2 gap-3 md:gap-4',
                    // Four categories is the common case and the one that used
                    // to strand the fourth tile alone on a second row: 3 columns
                    // cannot hold 4 items without a hole. Two gets a matching
                    // pair, four gets one full row, everything else keeps 3.
                    bentoTiles.length === 2
                      ? 'md:grid-cols-2'
                      : bentoTiles.length === 4
                        ? 'md:grid-cols-4'
                        : 'md:grid-cols-3',
                  )}
                >
                  {bentoTiles.map((group, i) => {
                    // Administrator imagery keeps the slot and keeps winning;
                    // the approved decorative mapping is only for tiles with
                    // no admin image. Unknown groups fall back to no art.
                    const illustration = group.imageUrl ? null : categoryIllustration(group.slug);
                    const tint = illustration
                      ? CATEGORY_TINT[illustration]
                      : BENTO_TINTS[i % BENTO_TINTS.length];
                    return (
                      <Link
                        key={group.id}
                        href={`/category/${group.slug}`}
                        className={cn(
                          // IS-03: phone tiles are dense two-up. `p-2.5` on
                          // phones buys the 8px that lets the container query
                          // reveal the approved illustration at 390 (139px of
                          // content on a 171px tile was just under the 148px
                          // threshold); md keeps the approved p-4. Below 390
                          // the art still stays hidden — IS-08 only shows it
                          // when the width supports it.
                          'category-tile group relative flex min-h-[104px] flex-col justify-center overflow-hidden rounded-3xl border border-line-subtle p-2.5 shadow-clay transition-transform duration-fast ease-out-quart md:p-4',
                          'hover:-translate-y-0.5 hover:shadow-clay-lg active:scale-[0.98] active:shadow-clay-press',
                          tint,
                        )}
                      >
                        {/* PA-04: the approved object stands on its own miniature
                            environment — a tinted hill, a clipped dot field and
                            the approved Cloud Vol. 1. It is drawn only when the
                            tile shows approved category art: an administrator
                            image keeps its own slot untouched, exactly as the
                            precedence rule already decides. Absolutely
                            positioned, so the tile's height and the label's box
                            do not move. */}
                        {illustration && (
                          <span aria-hidden="true" className="cat-env">
                            <span className="cat-env-hill" />
                            <span className="cat-env-dot" />
                            <BrandImage
                              asset="decor-vol1-01"
                              className="absolute right-0 top-0 h-4 w-8 opacity-95 md:h-5 md:w-10"
                              sizes="(min-width: 768px) 40px, 32px"
                            />
                          </span>
                        )}
                        <div className="category-copy relative z-10 min-w-0">
                          <span className="flex items-center gap-1.5 md:gap-2">
                            {/* PA-04: the phone chip and label step down a
                                notch so a two-part Thai name (เครื่องมือ) stays
                                on one line beside the reserved art column; md
                                keeps the approved 36px chip and 14px label. */}
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface/85 shadow-clay-xs md:h-9 md:w-9">
                              <CategoryIcon
                                name={group.icon}
                                size={20}
                                className="text-fg-brand-strong"
                              />
                            </span>
                            <span className="min-w-0 break-words text-[13px] font-bold leading-snug text-fg md:text-sm">
                              {group.name}
                            </span>
                          </span>
                          {/* PA-04: the count starts at the tile's own padding,
                              as the concept draws it, instead of indenting past
                              the icon. Indented, it had ~57px to work with on a
                              390 tile and broke "มากกว่า N รายการ" into three
                              lines; left-aligned it clears the reserved art
                              column and stays on one. */}
                          {/* CR-01E: only the count reserves the corner
                              badge's width; the name keeps the full header. */}
                          <span className="category-count mt-1.5 block text-[11px] font-medium leading-tight text-fg">
                            มากกว่า {group.productCount ?? 0} รายการ
                          </span>
                        </div>
                        {illustration && (
                          // D12 / CR-01E: the illustration appears by CARD width,
                          // not viewport width (container query in globals.css):
                          // hidden below 148px of content, a 40px corner badge
                          // from 148px, 48px from 208px. Only the count reserves
                          // the badge, so copy can never sit under it.
                          <span className="category-art pointer-events-none opacity-90 transition-transform duration-moderate ease-out-quart group-hover:scale-105">
                            <BrandImage
                              asset={illustration}
                              className="h-full w-full"
                              sizes="(min-width: 208px) 48px, 40px"
                            />
                          </span>
                        )}
                        {group.imageUrl && (
                          // CR-01E: the admin image is a 40px corner badge
                          // (48px on a wide tile), not a 96px disc that sat on
                          // the label. `.category-badge` owns the size, the
                          // position and the below-148px hide.
                          // eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images
                          <img
                            src={group.imageUrl}
                            alt=""
                            aria-hidden="true"
                            className="category-badge pointer-events-none rounded-full object-cover opacity-85 shadow-clay-sm transition-transform duration-moderate ease-out-quart group-hover:scale-105"
                            loading="lazy"
                          />
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </section>
          </ScrollReveal>
        )}

        {/* Featured Products Section */}
        {featuredProducts.length > 0 && (
          <ScrollReveal>
            <section className="px-4 py-5 md:px-8 md:py-7">
              <div className="mx-auto max-w-[1200px]">
                <SectionHeading title="สินค้าแนะนำ" href="/recommended" art="decor-vol2-04" />
                <ProductGrid>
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
          </ScrollReveal>
        )}

        {/* Promotional banner (D16) — off by default and a no-op when off:
            it renders no band, no gap and no placeholder. Mounted on the lower
            page after the featured grid (nk-04 §2.2 calls this the "lower-page
            banner"; the trust row it names as the lower boundary sits directly
            under the hero in this layout). */}
        <PromoBanner settings={promoBanner} />

        {/* FAQ — admin-switchable: hidden entirely when the section is off */}
        {faqSettings.enabled && (
          <ScrollReveal>
            <FAQAccordion items={faqSettings.items} />
          </ScrollReveal>
        )}

        {/* Stats — real counts, plain numbers, horizontal, at the bottom (client ask).
            Hidden entirely during an outage: zero rows read as “no business”
            (audit round 2 #4) — they return with the data.
            Audit 2026-09-28: a fresh shop legitimately starts at 0 ลูกค้า /
            0 ขายแล้ว — “ลูกค้า 0” reads as “nobody shops here” and the old
            count-up animation froze at a fabricated zero on jank. Show only
            the numbers that say something real about the shop today. */}
        {stats && (
          <StatsCounter
            stats={[
              { value: stats.products, label: 'สินค้า' },
              { value: stats.stock, label: 'สต๊อก' },
            ]}
          />
        )}
      </FacebookLayout>

      <Footer />

      {/* Client-side overlays */}
      <LINEChatButton />
      <ScrollToTop />
    </>
  );
}
