import { BrandImage } from '@/components/brand/BrandImage';
import { BrandLockup } from '@/components/brand/BrandLockup';
import { MascotArt } from '@/components/brand/MascotArt';
import { PawIcon } from '@/components/ui/ClayIcons';
import { getStoreInfo } from '@/lib/data';

const FOOTER_COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string }> }> = [
  {
    title: 'สินค้า',
    links: [
      { label: 'สินค้าทั้งหมด', href: '/search' },
      { label: 'สินค้าแนะนำ', href: '/recommended' },
      { label: 'รายการโปรด', href: '/account/wishlist' },
      // App shortcuts, not categories: there is no /category/netflix (the
      // category list is workspace / streaming-app / chinese-miniseries), so
      // the hardcoded slug was the only 404 link on the site. Search always
      // resolves, even when an app has no category.
      { label: 'Netflix', href: '/search?q=Netflix' },
      { label: 'Spotify', href: '/category/spotify' },
    ],
  },
  {
    title: 'บัญชีของฉัน',
    links: [
      { label: 'เข้าสู่ระบบ', href: '/account/login' },
      { label: 'สมัครสมาชิก', href: '/account/register' },
      { label: 'คำสั่งซื้อของฉัน', href: '/account/orders' },
    ],
  },
  {
    title: 'ช่วยเหลือ',
    links: [
      { label: 'ติดตามคำสั่งซื้อ', href: '/orders/lookup' },
      { label: 'ติดต่อเรา', href: '/account/support' },
    ],
  },
];

const LEGAL_LINKS = [
  { label: 'นโยบายความเป็นส่วนตัว', href: '/legal/privacy-policy' },
  { label: 'เงื่อนไขการใช้งาน', href: '/legal/terms-of-service' },
  { label: 'นโยบายคุกกี้', href: '/legal/cookie-policy' },
];

/**
 * Storefront footer — the theme's own surface, not one fixed slab. Light mode
 * is the warm daytime peach (#F8DEC1, cocoa text) and dark mode is the cozy
 * sunken cocoa (#2B2018, warm-white text); both come from the footer token
 * family (`bg-footer`, `text-footer`, `text-footer-muted`, `text-footer-brand`,
 * `border-footer`) so the swap is a token edit, never a component rewrite.
 * Every link stays a 44px target.
 */
export async function Footer(): Promise<React.JSX.Element> {
  const store = await getStoreInfo();
  return (
    <footer className="relative z-50 bg-footer">
      {/* Environmental transition (D15 / R4). ONE shallow warm band instead of
          two competing strips: the green landscape scene that used to sit at
          the bottom of <main> is gone, and this band is now the single
          page→footer transition. A soft hill crest (peach in light, raised
          cocoa in dark) rises out of the page colour into the footer, with the
          blobs on the left, one small paw right-of-centre and the acorn
          cluster top-right — the approved composition, not a six-icon
          showcase.

          Decorative only: `aria-hidden` + `pointer-events-none`, so it can
          never take a tap meant for a link or announce itself to a screen
          reader. The paw is only shown from `md`; the approved narrow layout
          keeps the blobs, the acorn and the sky.

          R9 adds the sky: a CSS sun by day and a crescent moon + two gold
          stars by night (`.footer-orb` / `.footer-stars` in globals.css).
          Both are paint-only, so a theme switch changes colours and never
          geometry. */}
      <div
        aria-hidden="true"
        className="footer-transition pointer-events-none relative h-14 overflow-hidden md:h-20"
      >
        <svg
          className="footer-hill absolute inset-x-0 bottom-0 h-full w-full"
          viewBox="0 0 1440 80"
          preserveAspectRatio="none"
          focusable="false"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M0 42 C 170 12 330 64 540 46 C 770 26 930 62 1150 36 C 1290 20 1370 30 1440 24 L1440 80 L0 80 Z"
          />
        </svg>
        <BrandImage
          asset="decor-vol2-02"
          className="absolute -left-8 bottom-1 h-8 w-36 opacity-90 md:-left-4 md:h-11 md:w-52"
          sizes="(min-width: 768px) 208px, 144px"
        />
        <BrandImage
          asset="decor-vol1-03"
          className="absolute bottom-2 right-24 hidden h-6 w-6 opacity-80 md:block"
          sizes="24px"
        />
        <BrandImage
          asset="decor-vol2-01"
          className="absolute right-4 top-1 h-8 w-8 md:right-10 md:top-2 md:h-10 md:w-10"
          sizes="(min-width: 768px) 40px, 32px"
        />
        {/* Sky group (R9): the orb sits in the open crest a third in from the
            right, clear of the acorn cluster at the edge. Stars and orb are one
            flex row whose geometry is identical in both themes (the stars hide
            by opacity), so switching cannot slide the sun. */}
        <span className="absolute right-1/3 top-1 flex items-center gap-2 md:top-2">
          <span className="footer-stars" />
          <span className="footer-orb" />
        </span>
      </div>

      {/* PA-08 + PI-R03: the closing gesture. Celebrate V5 beside a short live
          line directly above the footer links, so the page ends with the mascot
          thanking the visitor instead of with an empty band. It sits after the
          FAQ in document order and before the footer links, which is also the
          phone order the concept asks for. Decorative art only; the sentence is
          real text and part of the page.

          PI-R03 changes three things and nothing else: the crest that used to
          sit UNDER this band (`.thank-you-hill`, a 124%-wide ellipse) is gone,
          so the footer has exactly ONE organic edge — the wave above — instead
          of two competing curves; the art grows from 64/96px to 80/112/128px so
          the mascot reads as the speaker rather than an icon; and the sentence
          becomes display type, centred above the mascot on a phone and beside
          it from `sm` up. No new artwork, no new copy. */}
      <div className="thank-you-scene px-4 py-8 md:px-8 md:py-10">
        <div className="relative z-10 mx-auto flex max-w-content flex-col items-center justify-center gap-4 text-center sm:flex-row sm:gap-6 sm:text-left">
          <MascotArt
            asset="celebrate"
            fallbackSize={96}
            sizes="(min-width: 1024px) 128px, (min-width: 768px) 112px, 80px"
            className="mascot-celebrate h-20 w-20 shrink-0 md:h-28 md:w-28 lg:h-32 lg:w-32"
          />
          {/* Two phrases, each unbreakable. Thai has no spaces inside a phrase, so
              a free-running paragraph breaks mid-word ("ทุกออเด|อร์") once the
              measure is narrow — the browser applies Thai dictionary breaking at
              any syllable. Nowrap per phrase keeps the only legal break at the
              space, and both phrases fit inside the 288px a 320px phone leaves. */}
          <p className="max-w-xs font-display text-base font-semibold leading-relaxed text-footer sm:max-w-sm sm:text-lg md:max-w-md md:text-xl lg:text-2xl">
            <span className="whitespace-nowrap">ขอบคุณที่ไว้ใจร้านเล็กๆ ของเรา</span>{' '}
            <span className="whitespace-nowrap">ทุกออเดอร์คือกำลังใจของน้องกะทิ</span>
          </p>
        </div>
      </div>

      <div className="border-t border-footer py-12">
      <div className="mx-auto max-w-content px-4 md:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div>
            {/* PA-R03 applied to the closing signature: the same mark as the
                header, with no circular plate — one brand treatment at both
                ends of the page. The mark was still the pre-raster ClayIcons
                SVG while the header had already moved to the approved
                `mascot-base` master, so the footer now renders the very same
                `NavBrandMark` the header does (owner-authorised 2026-11-30).
                `size={38}` pins PA-R03's measured 38px signature at every
                width, so the footer composition is untouched; the admin mascot
                override still wins inside the component. */}
            {/* CR-01B: the footer renders the SAME shared lockup as the header
                and the drawer — one mark, one wordmark, one size scale — with
                only the colour pointed at the footer's own brand token. */}
            <BrandLockup wordmarkClassName="text-footer-brand" />
            <p className="mt-3 text-sm text-footer-muted">
              {store.description ?? 'ซื้อง่าย จ่ายเร็ว โค้ดถึงมือหลังทีมงานยืนยันการชำระเงิน'}
            </p>
            {(store.phone || store.email || store.line) && (
              <ul className="mt-3 space-y-1 text-sm text-footer-muted">
                {store.phone && (
                  <li className="flex min-h-[44px] items-center">
                    โทร{' '}
                    <a
                      href={`tel:${store.phone.replace(/\s/g, '')}`}
                      className="inline-flex min-h-[44px] items-center text-footer-muted hover:text-footer"
                    >
                      {store.phone}
                    </a>
                  </li>
                )}
                {store.email && (
                  <li className="flex min-h-[44px] items-center">
                    <a
                      href={`mailto:${store.email}`}
                      className="inline-flex min-h-[44px] items-center text-footer-muted hover:text-footer"
                    >
                      {store.email}
                    </a>
                  </li>
                )}
                {store.line && (
                  <li className="flex min-h-[44px] items-center">LINE: {store.line}</li>
                )}
              </ul>
            )}
          </div>
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="mb-3 text-sm font-semibold text-footer">{col.title}</h3>
              <ul className="flex flex-col gap-0">
                {col.links.map((link) => (
                  <li key={link.href} className="flex min-h-[44px] items-center">
                    <a
                      href={link.href}
                      className="inline-flex min-h-[44px] items-center text-sm text-footer-muted hover:text-footer"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col items-center gap-3 border-t border-footer pt-6 text-xs text-footer-muted md:flex-row md:justify-between">
          <p className="flex items-center gap-2">
            <PawIcon size={20} className="mascot-peek" />© {new Date().getFullYear()}{' '}
            {store.name ?? 'Nong-Kati'} · ขอบคุณที่สนับสนุนร้านเล็กๆ ของเรา
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {LEGAL_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex min-h-[44px] items-center text-footer-muted hover:text-footer"
              >
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </div>
      </div>
    </footer>
  );
}
