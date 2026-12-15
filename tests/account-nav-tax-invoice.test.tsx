// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  usePathname: () => '/account/invoices',
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('@/components/layout/CustomerProfileProvider', () => ({
  useCustomerProfile: () => ({ state: 'authed', reload: vi.fn() }),
}));

vi.mock('@/components/layout/FacebookLayout', () => ({
  FacebookLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import AccountLayout from '@/app/account/layout';
import { AccountDocumentsNav } from '@/components/account/AccountDocumentsNav';

beforeEach(() => {
  (globalThis as { React?: typeof React }).React = React;
});

describe('เมนูบัญชี — เอกสารการซื้อ', () => {
  it('shows one Documents entry and highlights it on the legacy invoice route', () => {
    render(<AccountLayout><p>content</p></AccountLayout>);
    const documents = screen.getByRole('link', { name: 'เอกสารการซื้อ' });
    expect(documents.getAttribute('href')).toBe('/account/downloads');
    expect(documents.getAttribute('aria-current')).toBe('location');
    expect(screen.queryByRole('link', { name: 'ใบกำกับภาษี' })).toBeNull();
  });

  it.each(['receipt', 'invoice'] as const)('keeps both document URLs reachable from %s', (active) => {
    render(<AccountDocumentsNav active={active} />);
    const nav = within(screen.getByRole('navigation', { name: 'เอกสารการซื้อ' }));
    const receipt = nav.getByRole('link', { name: 'ใบเสร็จรับเงิน' });
    const invoice = nav.getByRole('link', { name: 'ใบกำกับภาษี' });
    expect(receipt.getAttribute('href')).toBe('/account/downloads');
    expect(invoice.getAttribute('href')).toBe('/account/invoices');
    expect((active === 'receipt' ? receipt : invoice).getAttribute('aria-current')).toBe('page');
  });
});
