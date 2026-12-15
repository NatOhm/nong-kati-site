// @vitest-environment jsdom
/** The wallet's credits filter must exclude purchases and keep Thai method labels. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/components/layout/CustomerProfileProvider', () => ({
  useCustomerProfile: () => ({ state: 'authed', reload: vi.fn() }),
}));

import WalletPage from '@/app/account/wallet/page';

const WALLET = {
  balanceThb: 620,
  topupThisMonthThb: 500,
  spendThisMonthThb: 300,
  lifetimeSpendThb: 1290,
  topups: [
    {
      id: 't1',
      amountThb: 500,
      method: 'admin_credit',
      status: 'completed',
      createdAt: '2026-11-05T02:00:00.000Z',
    },
    {
      id: 't2',
      amountThb: -300,
      method: 'wallet_spend',
      status: 'completed',
      createdAt: '2026-11-04T02:00:00.000Z',
    },
  ],
  spendHistory: [],
};

beforeEach(() => {
  (globalThis as { React?: typeof React }).React = React;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(WALLET), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * The month the phone reported: 25 top-ups worth ฿750, with wallet purchases
 * interleaved in the ledger the endpoint returns (newest 20 rows, signed).
 */
const MONTH_LEDGER = {
  ...WALLET,
  topupThisMonthThb: 750,
  topups: Array.from({ length: 20 }, (_, i) => ({
    id: `t${i + 1}`,
    amountThb: i === 3 || i === 11 ? -300 : 30,
    method: i === 3 || i === 11 ? 'wallet_spend' : 'bank_transfer',
    status: 'completed',
    createdAt: `2026-11-0${Math.min(5, 1 + (i % 5))}T02:00:00.000Z`,
  })),
};

describe('กระเป๋าเงิน — เฉพาะเงินเข้า', () => {
  it('H1/H2: only credits are listed, with a Thai method label', async () => {
    render(<WalletPage />);

    // The row's <p> is "<date> · <method>", so match by substring.
    await waitFor(() => expect(screen.getByText(/แอดมินเติมเครดิต/)).toBeTruthy());

    expect(screen.getByText(/-฿300\.00/)).toBeTruthy();
    const filter = screen.getByRole('checkbox', { name: 'เฉพาะเงินเข้า' });
    fireEvent.click(filter);
    // The purchase row is a spending entry, not a top-up.
    expect(screen.queryByText(/^\s*-฿300\.00\s*$/)).toBeNull();
    expect(screen.queryByText(/wallet_spend/)).toBeNull();
    // ...and the credit is shown as money in: once as the month total, once
    // in the history row.
    expect(screen.getByText('฿500.00')).toBeTruthy();
    expect(screen.getByText('+฿500.00')).toBeTruthy();
    expect(screen.getByText('฿1,290.00')).toBeTruthy();
    fireEvent.click(filter);
    expect(screen.getByText(/-฿300\.00/)).toBeTruthy();
  });

  it('H3: a ฿750 month lists only its credits — no purchase rows, no ledger keys', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(MONTH_LEDGER), { status: 200 })),
    );
    render(<WalletPage />);

    await waitFor(() => expect(screen.getByText('฿750.00')).toBeTruthy());

    fireEvent.click(screen.getByRole('checkbox', { name: 'เฉพาะเงินเข้า' }));
    expect(screen.getAllByText('+฿30.00')).toHaveLength(18);
    expect(screen.queryByText(/wallet_spend/)).toBeNull();
    expect(screen.queryByText(/-฿300\.00/)).toBeNull();
  });
});
