// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

const state = vi.hoisted(() => ({ pathname: '/account/dashboard', session: 'authed' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/components/layout/useCustomerSession', () => ({
  useCustomerSession: () => state.session,
}));

import { MobileBottomNav } from '@/components/home/MobileBottomNav';

beforeEach(() => {
  state.pathname = '/account/dashboard';
  state.session = 'authed';
});

describe('MobileBottomNav — customer account only', () => {
  it.each([
    ['guest', '/account/login'],
    ['authed', '/account/dashboard'],
  ])('routes a %s to the customer portal', (session, href) => {
    state.session = session;
    render(<MobileBottomNav />);

    const dock = within(screen.getByRole('navigation', { name: 'เมนูหลักมือถือ' }));
    expect(dock.getByRole('link', { name: 'บัญชี' }).getAttribute('href')).toBe(href);
    expect(dock.getAllByRole('link').some((link) =>
      link.getAttribute('href')?.startsWith('/management'),
    )).toBe(false);
  });

  it('keeps the support return path for guests', () => {
    state.session = 'guest';
    render(<MobileBottomNav />);

    expect(screen.getByRole('link', { name: 'ช่วยเหลือ' }).getAttribute('href')).toBe(
      '/account/login?next=%2Faccount%2Fsupport',
    );
  });

  it('highlights Help without highlighting Account', () => {
    state.pathname = '/account/support';
    render(<MobileBottomNav />);

    expect(screen.getByRole('link', { name: 'ช่วยเหลือ' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'บัญชี' }).getAttribute('aria-current')).toBeNull();
  });

  it('highlights Account without highlighting Help on the dashboard', () => {
    render(<MobileBottomNav />);

    expect(screen.getByRole('link', { name: 'บัญชี' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'ช่วยเหลือ' }).getAttribute('aria-current')).toBeNull();
  });

  it('leaves management navigation to the staff shell', () => {
    state.pathname = '/management/orders';
    render(<MobileBottomNav />);

    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
