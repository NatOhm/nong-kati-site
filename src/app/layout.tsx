import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import Script from 'next/script';

import homepageArt from '@/lib/homepageV2Art.json';
import { AnnouncementProvider } from '@/providers/AnnouncementProvider';
import { MascotProvider } from '@/providers/MascotProvider';
import { ProductFrameProvider } from '@/providers/ProductFrameProvider';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { CartProvider } from '@/providers/CartProvider';
import { CustomerProfileProvider } from '@/components/layout/CustomerProfileProvider';
import { CookieConsentBanner } from '@/components/pdpa/CookieConsentBanner';
import { AnnouncementPopup } from '@/components/home/AnnouncementPopup';
import { readStorefrontContent } from '@/lib/storefrontContentData';
import { MobileBottomNav } from '@/components/home/MobileBottomNav';
import { RouteProgress } from '@/components/layout/RouteProgress';
import { ThemeVars } from '@/components/layout/ThemeVars';
import { ClayIconDefs } from '@/components/ui/ClayIconDefs';
import { getAnnouncement, getAppearance, getPublicProductFrameConfig } from '@/lib/data';
import { publicOrigin } from '@/lib/siteConfig';
import { isConsentValue } from '@/lib/consent-cookie';
import { ToastMount } from './ToastMount';

import './fonts.css';
import './nk-typography.css';
import './globals.css';
/* Desktop Correction 01 — the approved desktop composition. Imported last: it
   only overrides at 1024 px and up, and the phone/tablet layout keeps the rules
   in globals.css. */
import './storefront-desktop.css';
/* Production Evolution 01 — Living Hero motion layer (inert until data-ha-live). */
import '@/styles/living-hero.css';
import '@/styles/storefront-content.css';

/**
 * Audit (2026-09-28) — CRITICAL: routes that Next prerenders at build time
 * (account, legal, 404, …) bake their HTML into `.next` WITHOUT the per-request
 * CSP nonce, so the enforced nonce policy blocked Next's own inline bootstrap
 * scripts on those pages — the browser executed no JS at all and
 * /account/login rendered as an empty shell in the production build.
 * Forcing dynamic rendering makes every request server-rendered with the
 * request nonce applied. The storefront data functions already degrade
 * gracefully on DB hiccups, so the cost is an ISR-shaped latency increase,
 * not correctness.
 */
export const dynamic = 'force-dynamic';

/**
 * Android Chrome paints the address bar with theme-color; iOS Safari ignores it.
 * Values follow --bg-base (tokens.css): peach-50 cream in light, clay-950 in
 * dark. Keyed on the OS scheme — the in-app toggle cannot reach this meta.
 */
/**
 * Viewport, decided on the SERVER from the user agent.
 *
 * `interactiveWidget` is a Chromium-only key: Safari logs "not recognized and
 * ignored" and gets none of the behaviour it implies, so only Chrome for
 * Android may receive it. That used to be done by /theme-init.js, which added
 * the hint to the rendered tag and then removed the duplicate React inserts —
 * with a MutationObserver that kept deleting nodes React owns. Every client
 * transition after a homepage load then died in the reconciler with
 * `TypeError: Cannot read properties of null (reading 'removeChild')`: the URL
 * changed, the old page stayed painted, and the customer had to reload.
 * Rendering the tag per request means React owns the only viewport node in the
 * document, nothing has to be removed, and each UA still gets exactly the
 * content it should.
 */
export async function generateViewport(): Promise<Viewport> {
  const ua = (await headers()).get('user-agent') ?? '';
  const isChromeAndroid = /Android/.test(ua) && /Chrome\//.test(ua);
  return {
    // Phones only: extend the page under the notch / home indicator so the fixed
    // taskbar and the sticky buy bar can pad themselves with env(safe-area-inset-*).
    // Without cover, Safari letterboxes the page above the home indicator and
    // `env()` reports 0 — safe, but the taskbar floats on a cream strip.
    viewportFit: 'cover',
    ...(isChromeAndroid ? { interactiveWidget: 'resizes-content' as const } : {}),
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: '#FFF7ED' },
      { media: '(prefers-color-scheme: dark)', color: '#3A2A18' },
    ],
  };
}

// Rounded, friendly faces: Mitr for display, Noto Sans Thai Looped for UI body.
//
// Vendored (2026-10-10): previously next/font/google, which downloaded these
// fonts from fonts.gstatic.com DURING `next build` — the fetch started failing
// intermittently on CI runners (next/font TypeError -> webpack errors),
// killing the Browser Smoke gate for a network hiccup. The same woff2 subsets
// + unicode-range splitting now ship from public/fonts/ via ./fonts.css, and
// the --font-* variables come from its :root block instead of next/font's
// <html> className injection. Do not re-add next/font/google — the
// font-vendoring gate in tests/ forbids it.

// 14-seo.md §2.1 — root metadata defaults. <NK_DOMAIN> resolved at M10 per that
// document's placeholder convention; a safe local fallback is used until then.
export const metadata: Metadata = {
  // Canonical production origin — shared helper (lib/siteConfig).
  metadataBase: new URL(publicOrigin()),
  title: {
    template: '%s — Nong-Kati',
    default: 'ซื้อแอคดูหนัง ซีรีส์ Netflix Spotify และอื่นๆ — Nong-Kati',
  },
  description:
    'ซื้อแอคดูหนัง ซีรีส์ Netflix Spotify YouTube ราคาดี โอนเงินพร้อมส่งสลิปยืนยัน ทีมงานยืนยันแล้วส่งโค้ดถึงอีเมล',
  applicationName: 'Nong-Kati',
  // iOS "Add to Home Screen": standalone shell, brand title under the icon,
  // and no auto-detected phone numbers in Thai copy.
  appleWebApp: { capable: true, title: 'Nong-Kati', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  robots: { index: true, follow: true },
};

/** No-FOUC: apply the stored/system theme — and the remembered motion choice — before first paint.
 * Roadmap §1 (CSP): loaded from /theme-init.js instead of an inline script so the
 * enforced nonce CSP (no 'unsafe-inline') never blocks it. Keep in sync with
 * public/theme-init.js. */
/** 14-seo.md §13.1 — single sitewide lang="th", no per-page override. */
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.JSX.Element> {
  // One read per request: the appearance accent, the product-frame campaign and
  // the announcement strip all come from SiteSetting, and none may block the
  // other's paint. The announcement is read here so the strip is in the server
  // HTML — a client fetch used to insert it after hydration and shift the page.
  const [appearance, productFrameConfig, announcement, storefrontContent] = await Promise.all([
    getAppearance(),
    getPublicProductFrameConfig(),
    getAnnouncement(),
    readStorefrontContent().catch(() => null),
  ]);
  // Server request time, handed to the provider so the first client frame is
  // identical to the server HTML (a campaign boundary cannot cause a mismatch).
  const productFrameNow = Date.now();
  // Consent is a cookie so the answer is known before the HTML is built: the
  // banner must not appear (or vanish) after hydration — it is in flow at the
  // top of a phone page, and that transition was the page's largest CLS source.
  const consentAnswered = isConsentValue((await cookies()).get('nk_cookie_consent')?.value);
  // Storefront only: the staff back office never uses the NK2 faces, and an
  // unused 289 KB preload would make every admin cold load pay for them.
  const requestPath = (await headers()).get('x-nk-path') ?? '';
  const storefront = !requestPath.startsWith('/management');
  // Package C: the homepage's LCP element is the hero painting, which is a CSS
  // background image — the browser only discovers it AFTER the stylesheet has
  // parsed, so on a slow phone connection it arrived behind every other
  // request (measured 4.2 s LCP at 1.6 Mbps / 4× CPU). It is now hinted from
  // the document head, with one file per breakpoint so a phone never downloads
  // the desktop painting (or the reverse). The src comes from the artwork
  // registry, not a hand-typed hash, so a re-edit that renames the file keeps
  // this in step. Light theme only: the theme is applied by /theme-init.js
  // before paint, which the server cannot see, and light is the default.
  const isHome = requestPath === '/' || requestPath === '';
  const heroPreload = (media: string, src: string): React.JSX.Element => (
    <link rel="preload" as="image" href={src} media={media} fetchPriority="high" />
  );

  return (
    <html
      lang="th"
      suppressHydrationWarning
      /* `nk-store` is the storefront's scrollbar scope: native scrollbar paint
         must reach the root scrolling element, and the admin keeps the UA's.
         `storefront` already drives the font preloads below.

         `nk-type` (Package C, 2026-12-14) puts the approved NK2 stack on the
         ROOT, which is where nk-typography.css always said its scope lived
         ("the storefront <main>, its navbar, drawer and announcement strip").
         Only <main> and <footer> carried the class, so the skip link, the
         consent banner and every other shell element still resolved to the
         legacy Mitr/Noto stack — a measured extra 55 KB of Noto 600 on a
         cold mobile category load, and a font request for text nobody sees.
         The admin never gets this class, so the back office typography is
         unchanged. */
      className={storefront ? 'nk-store nk-type' : 'nk-admin'}
      data-consent-open={consentAnswered ? undefined : '1'}
    >
      <head>
        {/* beforeInteractive = injected into <head> and executed before React
            hydrates — keeps the no-FOUC guarantee without an inline script
            (which the enforced nonce CSP forbids). */}
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        {/* Warm the two faces above the fold (display + UI body, thai+latin)
            — next/font used to preload these for us; vendored fonts need the
            explicit hint to keep LCP identical.

            Admin only (Package C): the storefront shell now carries `nk-type`
            on <html>, so every face it asks for is Playpen Sans Thai or
            Anuphan, and these four Mitr/Noto files are never used there. They
            were still preloaded at high priority on every storefront load —
            91.5 KB competing with the two faces the first screen actually
            paints. The back office keeps them, unchanged. */}
        {!storefront && (
          <>
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/fonts/mitr-thai-400.woff2"
              crossOrigin="anonymous"
            />
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/fonts/mitr-latin-400.woff2"
              crossOrigin="anonymous"
            />
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/fonts/noto-sans-thai-looped-thai-400.woff2"
              crossOrigin="anonymous"
            />
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/fonts/noto-sans-thai-looped-latin-400.woff2"
              crossOrigin="anonymous"
            />
          </>
        )}
        {/* Storefront faces. The announcement strip, hero lead and every
            product row above the fold are set in them; without the hint they
            are discovered only after the CSS applies, so the swap landed
            after first paint and re-wrapped the trust strip (CLS 0.11 at
            430px with the faces arriving late — 0.000 with them blocked). */}
        {storefront && (
          <>
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/brand/fonts/nk2/v1/playpen-sans-thai-600-700.woff2"
              crossOrigin="anonymous"
            />
            <link
              rel="preload"
              as="font"
              type="font/woff2"
              href="/brand/fonts/nk2/v1/anuphan-400-700.woff2"
              crossOrigin="anonymous"
            />
            {isHome && (
              <>
                {heroPreload('(max-width: 1023px)', homepageArt.light['hero-mobile'].src)}
                {heroPreload('(min-width: 1024px)', homepageArt.light['hero-desktop'].src)}
              </>
            )}
          </>
        )}
      </head>
      <body className="text-thai font-ui">
        {/* ONE skip link for the whole product, rendered before every piece of
            chrome — including the storage-gated consent banner, which used to
            be the first Tab stop on a phone and pushed the skip link into
            second place (landmark gate, iPhone + Android runs 2026-11-14). */}
        <a
          href="#main-content"
          // Off-screen rather than sr-only (clip:rect(0,0,0,0)): both WebKit
          // and Chromium skipped the clipped anchor in sequential focus
          // navigation, so the first Tab landed on the menu button instead.
          className="absolute -top-24 left-4 z-[100] rounded-md bg-peach-700 px-4 py-2.5 text-sm font-semibold text-white shadow-clay transition-[top] focus:top-4"
        >
          ข้ามไปยังเนื้อหาหลัก
        </a>
        <RouteProgress />
        {/* Shared SVG paint-server defs (one document-wide registry — the
            duplicate-ID gate's sanctioned source of literal gradient ids). */}
        <ClayIconDefs />
        <ThemeVars />
        {/* Above the providers so the phone layout can render it in flow at the
            top of the document (it must not float over the product buy box). */}
        <CookieConsentBanner initialConsent={consentAnswered} />
        {/* Server-read announcement → the strip is in the first paint, so an
            enabled announcement never inserts itself after hydration. */}
        <AnnouncementProvider initial={announcement}>
          <MascotProvider mascotUrl={appearance.mascotUrl}>
            <ThemeProvider defaultTheme="light">
              <CustomerProfileProvider>
                <CartProvider>
                  <ProductFrameProvider config={productFrameConfig} initialNow={productFrameNow}>
                    {children}
                  </ProductFrameProvider>
                  {/* Sitewide mobile taskbar (hidden on /management by the component itself) */}
                  <MobileBottomNav />
                  {storefrontContent?.content.popup.enabled && <AnnouncementPopup popup={storefrontContent.content.popup} />}
                </CartProvider>
              </CustomerProfileProvider>
              <ToastMount />
            </ThemeProvider>
          </MascotProvider>
        </AnnouncementProvider>
      </body>
    </html>
  );
}
