import Link from 'next/link';
import { Mail, MessageCircle, Phone } from 'lucide-react';

import { BrandLockup } from '@/components/brand/BrandLockup';
import { HomeArt } from '@/components/brand/HomeArt';
import { PawIcon } from '@/components/ui/ClayIcons';
import { getStoreInfo } from '@/lib/data';
import { LivingHeroModeToggle } from '@/components/home/LivingHeroModeToggle';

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
      // Package C: the refund policy existed but only Terms of Service linked
      // to it, so a customer looking for the refund rule had to read the ToS
      // first. Both answers now sit in the footer's help column.
      { label: 'คำถามที่พบบ่อย', href: '/#faq' },
      { label: 'นโยบายการคืนเงิน', href: '/legal/refund-policy' },
    ],
  },
];

const LEGAL_LINKS = [
  { label: 'นโยบายความเป็นส่วนตัว', href: '/legal/privacy-policy' },
  { label: 'เงื่อนไขการใช้งาน', href: '/legal/terms-of-service' },
  // Refund terms are a first-class customer question, not a sub-clause: the
  // legal row keeps the shortcut visible at the bottom of every page.
  { label: 'นโยบายการคืนเงิน', href: '/legal/refund-policy' },
  { label: 'นโยบายคุกกี้', href: '/legal/cookie-policy' },
];

/**
 * Storefront footer — the cocoa band from the NK 2.0 reference.
 *
 * The page hands over to the footer through ONE shallow organic wave
 * (`footer-cocoa-transition.svg`, the supplied artwork) and then the cocoa
 * surface carries the signature, the live navigation, the shop's real contact
 * channels and the legal row. The thank-you lettering lives in the farewell
 * band directly above (its own section), so the footer itself stays restrained
 * and readable on a phone.
 *
 * Colours come from the `footer` token family (`bg-footer`, `text-footer`,
 * `text-footer-muted`, `border-footer`) — the cocoa values are the light theme
 * now, the dark theme keeps its deeper cocoa — so the whole band is a token
 * edit and never a component rewrite. Every link keeps a 44px target.
 */
export async function Footer({ homeTransition = false }: { homeTransition?: boolean } = {}): Promise<React.JSX.Element> {
  const store = await getStoreInfo();

  return (
    <>
      {/* Organic hand-over from the page to the cocoa band. Paint only:
          `aria-hidden` inside HomeArt, no hit area, no layout effect. */}
      {!homeTransition && <div aria-hidden="true" className="nk-footer-wave">
        <HomeArt asset="footer-cocoa-transition" className="h-full w-full object-cover" />
      </div>}

      {/* `nk-type` belongs here too: the footer is outside the storefront
          shell, so without it the live footer text fell back to the legacy
          Mitr/Noto stack the independent audit measured. */}
      <footer className={`nk-type nk-t-footer relative z-50 bg-footer ${homeTransition ? "nk-v2-footer" : ""}`}>
        <div className="mx-auto max-w-content px-4 pb-6 pt-1 md:px-8 md:pb-8">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] md:gap-10">
            {/* Signature — the approved GT-02 mark straight on the cocoa band.
                Correction 07 drops the cream plate: the mark's own light
                lettering already carries the contrast, and the plate made the
                footer read as a card instead of the reference's compact
                brand block. */}
            <div>
              <Link
                href="/"
                aria-label="Nong-Kati หน้าหลัก"
                className="group inline-flex min-h-[44px] items-center transition-transform duration-interactive ease-spring hover:scale-[1.02]"
              >
                <BrandLockup variant="footer" wordmarkClassName="text-footer-brand" />
              </Link>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-footer-muted">
                {store.description ?? 'ซื้อง่าย จ่ายเร็ว โค้ดถึงมือหลังทีมงานยืนยันการชำระเงิน'}
              </p>
              {(store.phone || store.email || store.line) && (
                <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-footer-muted">
                  {store.phone && (
                    <li>
                      <a
                        href={`tel:${store.phone.replace(/\s/g, '')}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-footer"
                      >
                        <Phone size={14} aria-hidden="true" />
                        {store.phone}
                      </a>
                    </li>
                  )}
                  {store.email && (
                    <li>
                      <a
                        href={`mailto:${store.email}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-footer"
                      >
                        <Mail size={14} aria-hidden="true" />
                        {store.email}
                      </a>
                    </li>
                  )}
                  {store.line && (
                    <li>
                      <a
                        href={`https://line.me/R/ti/p/~${encodeURIComponent(store.line)}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex min-h-[44px] items-center gap-1.5 hover:text-footer"
                      >
                        <MessageCircle size={14} aria-hidden="true" />
                        LINE: {store.line}
                      </a>
                    </li>
                  )}
                </ul>
              )}
            </div>

            <nav aria-label="เมนูส่วนท้าย" className="grid grid-cols-2 gap-6 sm:grid-cols-3">
              {FOOTER_COLUMNS.map((col) => (
                <div key={col.title}>
                  <h3 className="mb-1 text-sm font-semibold text-footer">{col.title}</h3>
                  <ul className="flex flex-col">
                    {col.links.map((link) => (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          className="inline-flex min-h-[44px] items-center text-sm text-footer-muted hover:text-footer"
                        >
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>

          <div className="mt-8 flex flex-col items-center gap-3 border-t border-footer pt-5 text-xs text-footer-muted md:flex-row md:justify-between">
            <p className="flex items-center gap-2">
              <PawIcon size={20} className="mascot-peek" />© {new Date().getFullYear()}{' '}
              {store.name ?? 'Nong-Kati'} · ขอบคุณที่สนับสนุนร้านเล็กๆ ของเรา
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <LivingHeroModeToggle />
              {LEGAL_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex min-h-[44px] items-center text-footer-muted hover:text-footer"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
