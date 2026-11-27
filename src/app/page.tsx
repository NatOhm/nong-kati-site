import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Crown, ShoppingCart, Sparkles } from 'lucide-react';

import { FacebookLayout } from '@/components/layout/FacebookLayout';
import { Footer } from '@/components/layout/Footer';
import { ProductCard } from '@/components/product/ProductCard';
import { CategoryIcon } from '@/components/product/CategoryIcon';
import { ProductGrid } from '@/components/product/ProductGrid';
import { StructuredData } from '@/components/data-display/StructuredData';

import { HeroCarousel } from '@/components/home/HeroCarousel';
import { StatsCounter } from '@/components/home/StatsCounter';
import { TrustBadges } from '@/components/home/TrustBadges';
import { FAQAccordion } from '@/components/home/FAQAccordion';
import { PromoBanner } from '@/components/home/PromoBanner';
import { LINEChatButton } from '@/components/home/LINEChatButton';
import { ScrollToTop } from '@/components/home/ScrollToTop';
import { ScrollReveal } from '@/components/home/ScrollReveal';
import { PolkaBackdrop } from '@/components/ui/PolkaBackdrop';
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
import { featureAppGroupId, filterEmptyAppGroups, splitAppGroups } from '@/lib/appGroups';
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
      <h2 className="flex min-w-0 items-center gap-1.5 text-lg font-bold text-fg">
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
  const bentoTiles = [...appGroups, ...looseApps];
  const featureId = featureAppGroupId(appGroups);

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

      <FacebookLayout>
        {/* Hero carousel — admin-managed promo banners (hidden until configured) */}
        {heroSlides.length > 0 && <HeroCarousel slides={heroSlides} />}

        {/* Hero — the mockup's cream-to-pink band with the polka texture, the
            mascot in a dotted halo and the four app marks floating around it.
            `bg-peach-100` is a real background-color underlay (the contrast
            scanner follows background-color only), and it needs a dark twin for
            the same reason: without `dark:bg-clay-900` the underlay stayed light
            peach under cream text, 1.08:1 in dark mode — invisible while the
            gradient paints, wrong the moment anything composites (the e2e
            contrast gate caught it on the first run of this branch). The
            gradient paints over it and `.polka` adds the dots without owning a
            colour.
            The mascot is a SIBLING of the copy, never its wrapper: a transformed
            ancestor would become the containing block for fixed descendants. */}
        <section className="relative overflow-hidden bg-peach-100 bg-gradient-to-b from-peach-200 via-peach-100 to-peach-50 px-4 pb-5 pt-4 md:px-8 md:pb-9 md:pt-8 dark:bg-clay-900 dark:from-clay-900 dark:via-clay-900 dark:to-surface">
          {/* Texture is seasoning, not a pattern: at full strength the dots
              competed with the headline and the mascot's own halo (which is
              the same `.polka-sm` texture). 50% keeps the client's motif
              visible while the copy stays the loudest thing in the band. */}
          <PolkaBackdrop className="opacity-50" />
          {/* Ambient light behind the mascot — static gradient, no animation */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 top-0 h-56 w-56 rounded-full bg-blush-200/50 blur-2xl md:h-80 md:w-80 dark:bg-peach-900/30"
          />

          <div className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] items-center gap-2 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:gap-6">
            <div className="relative z-10 min-w-0 text-left">
              <span className="inline-flex items-center gap-1 rounded-full bg-surface/85 px-2.5 py-1 text-[11px] font-semibold text-fg-brand-strong shadow-clay-xs">
                <Sparkles size={12} aria-hidden="true" />
                ร้านแอพพรีเมียม ของแท้ ราคาถูก
              </span>

              {/* Site-wide h1 (landmark spec). Two lines, capped at `sm` sizes:
                  the first-viewport contract fails if the headline grows past
                  two lines at 390px (spec C6). */}
              <h1 className="mt-2 break-words font-display text-[1.75rem] font-bold leading-[1.12] text-fg sm:text-4xl md:text-5xl">
                <span className="block">น้องกะทิ</span>
                <span className="block text-fg-brand-strong">แอพพรีเมียม</span>
              </h1>

              {/* clay-800 in light: the measured pairing of the old
                  `text-fg-secondary` (clay-700) on the peach hero gradient is
                  4.17:1, below AA for 14px body copy. clay-800 measures 6.3:1
                  on peach-100 and stays visually secondary to the headline;
                  dark mode keeps its already-passing token (8.13:1). */}
              <p className="mt-2 text-sm font-medium leading-snug text-clay-800 sm:text-base dark:text-fg-secondary">
                จ่ายง่าย ได้โค้ด ดูหนัง ฟังเพลง
                <br className="sm:hidden" /> และอีกมากมายในที่เดียว!
              </p>

              {heroPrice !== null && (
                <p className="mt-1.5 text-xs font-semibold text-fg-brand-strong sm:text-sm">
                  เริ่ม ฿{heroPrice.toLocaleString('th-TH')} · ส่งโค้ดถึงอีเมลในไม่กี่นาที
                </p>
              )}

              <Link
                href="/search"
                className="transition-smart mt-4 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-peach-500 px-7 py-2.5 text-base font-bold text-white shadow-clay-brand hover:bg-peach-400 hover:shadow-clay-lg active:scale-95 active:shadow-clay-press"
              >
                <ShoppingCart size={18} aria-hidden="true" />
                ช้อปเลย
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>

            {/* Mascot cluster — the approved Hero A composition (D11).

                One soft oval, the mascot on it, a cloud at the outer edge and
                a single star above. The floating app chips and the gold crown
                are gone on purpose: D11 selected composition A, whose review
                sheet carries no service chips and no crown (the crown was
                already removed in 7f945a1, and the `mascot-hero` rev 2 brief
                forbids one inside the artwork).

                Desktop: 274 px of visible art inside the existing ~341 px
                hero band (274 + 32/36 px padding). Mobile: 120 px, which keeps
                nk-04's measured phone slot and stays shorter than the copy
                column so the 390×844 first-viewport contract does not move. */}
            <div className="relative mx-auto flex w-full max-w-[136px] items-center justify-center sm:max-w-[210px] md:max-w-[320px]">
              <div
                aria-hidden="true"
                className="hero-oval pointer-events-none absolute inset-x-0 top-1/2 h-[78%] -translate-y-1/2 rounded-[50%] md:-inset-x-[14%]"
              />
              {/* R8: the bundled Hero V2 mascot turns to face the headline and
                  CTA to its left. The mirror is presentation only and lands on
                  the inner `<img>` (see MascotArt), so the 274/120px boxes, the
                  `mascot-wave` animation and reduced-motion behaviour are all
                  unchanged — and an admin-uploaded mascot never gets it. */}
              <MascotArt
                asset="hero"
                priority
                mirrored
                fallbackSize={150}
                sizes="(min-width: 768px) 274px, (min-width: 640px) 160px, 120px"
                className="mascot-wave relative z-10 block !h-[120px] !w-[120px] drop-shadow-[0_6px_10px_rgba(147,107,73,0.26)] sm:!h-40 sm:!w-40 md:!h-[274px] md:!w-[274px]"
              />
              {/* Cloud Vol. 1 + Star Vol. 1 — the only two decorative marks the
                  selected composition adds. Hidden on phones, where the art
                  zone has no room beside the copy. */}
              <BrandImage
                asset="decor-vol1-01"
                className="pointer-events-none absolute -left-12 bottom-4 z-10 hidden h-9 w-20 sm:block"
                sizes="80px"
              />
              <BrandImage
                asset="decor-vol1-02"
                className="pointer-events-none absolute right-0 top-0 z-10 hidden h-8 w-8 md:block"
                sizes="32px"
              />
            </div>
          </div>
        </section>

        {/* Trust strip — directly under the hero, exactly as in the mockup */}
        <TrustBadges settings={trustBadges} />

        {/* How It Works — วิธีการซื้อ. Pill heading + three clay cards; the
            mockup's arrow flow is decorative (aria-hidden) and only appears
            once the cards sit side by side. */}
        <ScrollReveal>
          <section className="px-4 pb-3 pt-2 md:px-8 md:py-8">
            <div className="mx-auto max-w-4xl">
              <h2 className="mx-auto mb-2 flex w-fit items-center gap-1.5 rounded-full bg-peach-100 px-3.5 py-1 text-sm font-bold text-fg-brand-strong shadow-clay-xs md:mb-4 md:px-4 md:py-1.5 dark:bg-peach-900/40 dark:text-peach-200">
                <PawIcon size={16} aria-hidden="true" />
                วิธีการซื้อ ง่ายๆ ใน 3 ขั้นตอน
              </h2>
              {/* Below `sm` this is a compact strip (nk-01 §6.2): one band, three
                  inline steps, descriptions hidden. The client moved วิธีการซื้อ
                  to the top of the flow, and the full three-card stack measured
                  403px at 390 wide — that alone pushed the category grid 176px
                  past the fold. The strip costs ~56px and puts the grid back in
                  the first viewport. From `sm` up nothing changes. */}
              <div className="flex items-stretch gap-2 rounded-2xl border border-line-subtle bg-surface p-2 shadow-clay sm:hidden">
                {/* The compact strip carries the SAME approved rasters as the
                    three cards below it, not the SVG poses: at 24 px the 56 w
                    derivative is the one the browser picks, and `sizes` says
                    so. It used to draw HamsterFace/HamsterWorried/
                    HamsterCelebrating here, so a phone showed no approved
                    artwork below the hero at all. */}
                {[
                  {
                    step: '01',
                    title: 'เลือกสินค้า',
                    art: (
                      <MascotArt
                        asset="shopping"
                        fallbackSize={24}
                        sizes="24px"
                        className="mascot-sniff h-6 w-6"
                      />
                    ),
                  },
                  {
                    step: '02',
                    title: 'ชำระเงิน',
                    art: (
                      <MascotArt
                        asset="payment"
                        fallbackSize={24}
                        sizes="24px"
                        className="mascot-beg h-6 w-6"
                      />
                    ),
                  },
                  {
                    step: '03',
                    title: 'รับโค้ด',
                    art: (
                      <MascotArt
                        asset="celebrate"
                        fallbackSize={24}
                        sizes="24px"
                        className="mascot-celebrate h-6 w-6"
                      />
                    ),
                  },
                ].map((item) => (
                  <div key={item.step} className="flex min-w-0 flex-1 items-center justify-center gap-1">
                    {/* `tabular-nums` + `nowrap`: a two-digit step used to wrap
                        into "0" / "1" at 360px, which read as a different number. */}
                    <span className="shrink-0 whitespace-nowrap text-xs font-bold tabular-nums text-peach-700 dark:text-peach-200">
                      {item.step}
                    </span>
                    <span className="min-w-0 whitespace-nowrap text-[11px] font-medium leading-tight text-fg">
                      {item.title}
                    </span>
                    <span className="shrink-0">{item.art}</span>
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
                        sizes="55px"
                        className="mascot-sniff h-[55px] w-[55px]"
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
                        sizes="55px"
                        className="mascot-beg h-[55px] w-[55px]"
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
                        sizes="55px"
                        className="mascot-celebrate h-[55px] w-[55px]"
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
                    <span className="shrink-0">{item.art}</span>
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
              <div className="mx-auto max-w-5xl">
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
                    const featured = group.id === featureId;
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
                          'category-tile group relative flex min-h-[104px] flex-col justify-center overflow-hidden rounded-3xl border border-line-subtle p-4 shadow-clay transition-transform duration-fast ease-out-quart',
                          'hover:-translate-y-0.5 hover:shadow-clay-lg active:scale-[0.98] active:shadow-clay-press',
                          tint,
                          featured && 'col-span-2 md:col-span-1',
                        )}
                      >
                        <div className="category-copy relative z-10 min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface/85 shadow-clay-xs">
                              <CategoryIcon
                                name={group.icon}
                                size={20}
                                className="text-fg-brand-strong"
                              />
                            </span>
                            <span className="min-w-0 break-words text-sm font-bold leading-snug text-fg">
                              {group.name}
                            </span>
                          </span>
                          <span className="mt-1.5 block pl-11 text-xs font-medium text-fg">
                            มากกว่า {group.productCount ?? 0} รายการ
                          </span>
                        </div>
                        {illustration && (
                          // D12: the illustration appears by CARD width, not
                          // viewport width (container query in globals.css).
                          // Below 180px the SVG chip and the wrapping label keep
                          // the full width; 180–239px gets a compact 40px inset
                          // with the copy column reserved; 240px and up gets the
                          // full 56px inset. The copy is padded by the same rule
                          // that reveals the art, so text can never sit under it.
                          <span className="category-art pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-90 transition-transform duration-moderate ease-out-quart group-hover:scale-105">
                            <BrandImage
                              asset={illustration}
                              className="h-full w-full"
                              sizes="(min-width: 240px) 56px, 40px"
                            />
                          </span>
                        )}
                        {group.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element -- admin-upload/data-URL source: served immutable via /api/v1/images
                          <img
                            src={group.imageUrl}
                            alt=""
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-4 -right-4 h-24 w-24 rounded-full object-cover opacity-85 shadow-clay-sm transition-transform duration-moderate ease-out-quart group-hover:scale-105"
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
              <div className="mx-auto max-w-5xl">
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
