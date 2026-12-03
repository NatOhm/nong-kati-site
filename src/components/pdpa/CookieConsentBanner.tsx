'use client';

/**
 * CookieConsent Banner — 05-components.md §12.1, 13-security.md §13.1.
 * PDPA-compliant cookie consent.
 * GA4/analytics only fires after consent (01-prd.md FR-160).
 */

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Settings, ShieldCheck } from 'lucide-react';
import { cn } from '@/utils/cn';
import { safeSetItem } from '@/lib/storage';
import { writeConsentCookie } from '@/lib/consent-cookie';

const CONSENT_KEY = 'nk_cookie_consent';
const CONSENT_VERSION = '1.0';

export type CookieConsent = {
  version: string;
  necessary: true; // Always true
  analytics: boolean;
  marketing: boolean;
  timestamp: string;
};

// ─── Consent Storage ─────────────────────────────────────

export function getStoredConsent(): CookieConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookieConsent;
    if (parsed.version !== CONSENT_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function storeConsent(consent: CookieConsent): void {
  if (typeof window === 'undefined') return;
  // Private-mode storage throws on write; an unguarded throw here escaped the
  // click handler straight into the error boundary.
  safeSetItem(CONSENT_KEY, JSON.stringify(consent));
}

// ─── Component ───────────────────────────────────────────

export function CookieConsentBanner({
  initialConsent = false,
}: {
  /** The server saw the consent cookie — the banner must not exist at all. */
  initialConsent?: boolean;
} = {}): React.JSX.Element | null {
  // Decided by the server (cookie), so the first paint already matches the
  // answer: on phones this banner sits IN FLOW at the top of the document, and
  // mounting it after hydration pushed the whole page down by 124px (CLS 0.15
  // on a cold first visit).
  const [visible, setVisible] = useState(!initialConsent);
  const [showDetails, setShowDetails] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  // Management is the staff back office — the storefront consent question
  // (analytics/marketing tracking) does not belong over operator actions,
  // and the fixed banner used to block the reconciliation action buttons.
  const pathname = usePathname();
  const onManagement = pathname?.startsWith('/management') ?? false;

  // Migration path: visitors who answered before the answer was mirrored into
  // a cookie keep their choice and get the server-side path on the next load.
  useEffect(() => {
    if (onManagement) return;
    const existing = getStoredConsent();
    if (existing) {
      writeConsentCookie();
      setVisible(false);
    }
  }, [onManagement]);

  /**
   * While the consent question is open the phone taskbar yields: the two of
   * them together covered ~18 % of the first viewport (audit round 2 #5). The
   * banner sits in flow on phones, so the signal is a root attribute and the
   * taskbar's own stylesheet hides it — no prop threading through layout.tsx.
   */
  useEffect(() => {
    const root = document.documentElement;
    if (visible && !onManagement) root.dataset['consentOpen'] = '1';
    else delete root.dataset['consentOpen'];
    return () => {
      delete root.dataset['consentOpen'];
    };
  }, [visible, onManagement]);

  const handleAcceptAll = () => {
    const consent: CookieConsent = {
      version: CONSENT_VERSION,
      necessary: true,
      analytics: true,
      marketing: true,
      timestamp: new Date().toISOString(),
    };
    storeConsent(consent);
    writeConsentCookie();
    setVisible(false);
    // Fire analytics initialization
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nk:consent', { detail: consent }));
    }
  };

  const handleAcceptSelected = () => {
    const consent: CookieConsent = {
      version: CONSENT_VERSION,
      necessary: true,
      analytics,
      marketing,
      timestamp: new Date().toISOString(),
    };
    storeConsent(consent);
    writeConsentCookie();
    setVisible(false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nk:consent', { detail: consent }));
    }
  };

  const handleRejectAll = () => {
    const consent: CookieConsent = {
      version: CONSENT_VERSION,
      necessary: true,
      analytics: false,
      marketing: false,
      timestamp: new Date().toISOString(),
    };
    storeConsent(consent);
    writeConsentCookie();
    setVisible(false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nk:consent', { detail: consent }));
    }
  };

  if (!visible || onManagement) return null;

  return (
    // Phones: the banner is IN FLOW at the top of the page (layout.tsx renders
    // it before the providers), so it never floats over the buy box — the old
    // fixed bar sat on top of the product's package chips on a 390px screen.
    // Desktop keeps the docked bottom bar, where nothing interactive sits under
    // it.
    <div className="nk-consent relative z-50 w-full border-b border-line-subtle bg-surface-base px-3 py-3 shadow-clay-sm md:fixed md:inset-x-0 md:bottom-0 md:border-x-0 md:border-b-0 md:border-t md:px-6 md:py-4">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Icon + Text */}
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={20} className="shrink-0 text-fg-brand" />
            <p className="text-xs leading-snug text-fg-secondary">
              <span className="font-semibold text-fg">การใช้คุกกี้:</span>{' '}
              เราใช้คุกกี้เพื่อการทำงานของเว็บไซต์และประสบการณ์ของคุณ
            </p>
          </div>

          {/* Actions — 44px targets (audit #6) with equal-prominence
              accept/reject. */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => setShowDetails(!showDetails)}
              className="inline-flex h-11 items-center gap-1 rounded-md border border-line-subtle px-3 text-xs text-fg-secondary hover:bg-surface"
              aria-expanded={showDetails}
            >
              <Settings size={14} />
              {showDetails ? 'ซ่อน' : 'ตั้งค่า'}
            </button>
            <button
              onClick={handleRejectAll}
              className="inline-flex h-11 items-center rounded-md border border-line-subtle px-3 text-xs text-fg-secondary hover:bg-surface"
            >
              ปฏิเสธ
            </button>
            <button
              onClick={handleAcceptAll}
              className="inline-flex h-11 items-center rounded-md bg-peach-700 px-4 text-xs font-semibold text-white hover:bg-peach-800"
            >
              ยอมรับ
            </button>
          </div>
        </div>

        {/* Detailed Options */}
        {showDetails && (
          <div className="mt-4 space-y-3 border-t border-line-subtle pt-4">
            {/* Necessary — always on */}
            <label className="flex items-center justify-between">
              <div>
                <p className="text-sm text-fg-secondary">คุกกี้ที่จำเป็น</p>
                <p className="text-xs text-fg-muted">
                  จำเป็นสำหรับเว็บไซต์ทำงานได้ ไม่สามารถปิดได้
                </p>
              </div>
              <div className="h-5 w-9 rounded-full bg-peach-200">
                <div className="ml-auto h-5 w-5 rounded-full bg-peach-500" />
              </div>
            </label>

            {/* Analytics — the switch is a 44px hit region with the 36×20px
                visual track inside it, named and state-exposed (audit #2). */}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-fg-secondary">คุกกี้เพื่อการวิเคราะห์</p>
                <p className="text-xs text-fg-muted">ช่วยเราเข้าใจวิธีที่ผู้เข้าชมใช้เว็บไซต์</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={analytics}
                aria-label="คุกกี้เพื่อการวิเคราะห์"
                onClick={() => setAnalytics(!analytics)}
                className="flex h-11 w-11 items-center justify-center"
              >
                <span
                  className={cn(
                    'relative h-5 w-9 rounded-full transition-colors',
                    analytics ? 'bg-peach-500' : 'bg-clay-300',
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-transform',
                      analytics ? 'left-[18px]' : 'left-0.5',
                    )}
                  />
                </span>
              </button>
            </div>

            {/* Marketing — same 44px named-switch treatment */}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-fg-secondary">คุกกี้เพื่อการตลาด</p>
                <p className="text-xs text-fg-muted">ใช้สำหรับแสดงโฆษณาที่เกี่ยวข้อง</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={marketing}
                aria-label="คุกกี้เพื่อการตลาด"
                onClick={() => setMarketing(!marketing)}
                className="flex h-11 w-11 items-center justify-center"
              >
                <span
                  className={cn(
                    'relative h-5 w-9 rounded-full transition-colors',
                    marketing ? 'bg-peach-500' : 'bg-clay-300',
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-transform',
                      marketing ? 'left-[18px]' : 'left-0.5',
                    )}
                  />
                </span>
              </button>
            </div>

            <div className="pt-2">
              <button
                onClick={handleAcceptSelected}
                className="inline-flex min-h-[44px] items-center rounded-md bg-peach-500 px-4 text-xs font-medium text-white hover:bg-peach-400"
              >
                บันทึกการเลือก
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
