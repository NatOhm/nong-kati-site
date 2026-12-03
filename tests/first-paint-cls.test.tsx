// @vitest-environment jsdom
/**
 * First-paint layout guards (2026-12-03).
 *
 * The phone CLS of 0.15 came from chrome that was inserted AFTER hydration: the
 * in-flow consent banner (124 px) and, when enabled, the announcement strip.
 * These tests pin the two decisions that removed it, so a later refactor cannot
 * quietly bring the insertion back:
 *
 *   1. the announcement value comes from the server (root layout → provider);
 *   2. the consent answer is a cookie, so the server decides whether the banner
 *      exists in the HTML at all.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';

import { AnnouncementBar } from '@/components/home/AnnouncementBar';
import { AnnouncementProvider } from '@/providers/AnnouncementProvider';
import { CookieConsentBanner } from '@/components/pdpa/CookieConsentBanner';
import { isConsentValue } from '@/lib/consent-cookie';

const layout = readFileSync('src/app/layout.tsx', 'utf8');

beforeEach(() => {
  (globalThis as { React?: typeof React }).React = React;
  globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => ({}) })) as never;
});

describe('announcement strip is server-rendered', () => {
  it('reads the announcement in the root layout and provides it to the shell', () => {
    expect(layout).toContain('getAnnouncement()');
    expect(layout).toMatch(/<AnnouncementProvider initial=\{announcement\}>/);
  });

  it('renders an enabled strip on the first render, before any fetch resolves', () => {
    const { container } = render(
      <AnnouncementProvider
        initial={{ message: 'ประกาศจากเซิร์ฟเวอร์', href: null, enabled: true }}
      >
        <AnnouncementBar />
      </AnnouncementProvider>,
    );
    // No await: the strip has to exist in the very first paint, before the
    // provider's live refresh could possibly have answered.
    expect(container.textContent).toContain('ประกาศจากเซิร์ฟเวอร์');
    expect(container.querySelector('.nk-type')).not.toBeNull();
  });
});

describe('consent banner is decided on the server', () => {
  it('renders nothing when the layout saw the consent cookie', () => {
    const { container } = render(<CookieConsentBanner initialConsent />);
    expect(container.textContent).not.toContain('การใช้คุกกี้');
  });

  it('renders the question on the first render for a visitor who has not answered', () => {
    const { container } = render(<CookieConsentBanner initialConsent={false} />);
    expect(container.textContent).toContain('การใช้คุกกี้');
  });

  it('reads the answer from the cookie in the layout', () => {
    expect(layout).toContain("cookies()).get('nk_cookie_consent')");
    expect(layout).toMatch(/<CookieConsentBanner initialConsent=\{consentAnswered\} \/>/);
  });

  it('parses the cookie value, including the older JSON payload', () => {
    expect(isConsentValue('1')).toBe(true);
    expect(isConsentValue(encodeURIComponent('{"version":"1.0"}'))).toBe(true);
    expect(isConsentValue(encodeURIComponent('{"version":"0.9"}'))).toBe(false);
    expect(isConsentValue('')).toBe(false);
    expect(isConsentValue(null)).toBe(false);
  });
});
