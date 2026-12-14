/**
 * Shared payment evidence classifier (NK03-01, NK04-01/02/03, NK05-03).
 *
 * Pins the distinctions every financial surface must share:
 *   E1  a succeeded provider attempt is provider-verified money;
 *   E2  a FAILED provider attempt is not money;
 *   E3  a PENDING provider attempt is not money yet;
 *   E4  an administrator's settlement never inherits provider provenance;
 *   E5  a wallet order is an internal debit;
 *   E6  admin-granted and refund credit are not customer money;
 *   E7  `slipVerifiedRef` alone (a duplicate-prevention claim) is NOT proof;
 *   E8  unreadable historical data is labelled unverified, not assumed.
 */
import { describe, expect, it } from 'vitest';

import {
  classifyOrderPayment,
  classifyTopUpPayment,
  isCompletedDeposit,
  isProviderVerified,
  verificationOf,
} from '@/lib/payment/evidence';

const order = (over: Partial<Parameters<typeof classifyOrderPayment>[0]> = {}) => ({
  totalAmountThb: 100,
  paymentMethod: 'promptpay',
  paymentAttempts: [
    { status: 'succeeded', gatewayName: 'omise', webhookSignatureValid: true },
  ],
  ...over,
});

describe('order payment evidence', () => {
  it('E1 calls a succeeded provider attempt provider-verified', () => {
    expect(classifyOrderPayment(order())).toBe('provider_verified');
    expect(isProviderVerified(classifyOrderPayment(order()))).toBe(true);
  });

  it('E2 never treats a failed attempt as money', () => {
    expect(
      classifyOrderPayment(
        order({ paymentAttempts: [{ status: 'failed', gatewayName: 'omise' }] }),
      ),
    ).toBe('failed_attempt');
  });

  it('E3 keeps a pending attempt pending', () => {
    expect(
      classifyOrderPayment(
        order({ paymentAttempts: [{ status: 'pending', gatewayName: 'omise' }] }),
      ),
    ).toBe('pending_verification');
  });

  it('E4 an admin-settled provider row is manual, not provider-verified', () => {
    const evidence = classifyOrderPayment(
      order({
        paymentAttempts: [
          {
            status: 'succeeded',
            gatewayName: 'omise',
            slipVerifiedRef: 'REF-1',
            slipVerifiedBy: 'admin:adm-1',
          },
        ],
      }),
    );
    expect(evidence).toBe('manual_confirmed');
    expect(isProviderVerified(evidence)).toBe(false);
    expect(verificationOf(evidence)).toBe('manual');
  });

  it('E5 a wallet order is an internal debit', () => {
    expect(classifyOrderPayment(order({ paymentMethod: 'wallet', paymentAttempts: [] }))).toBe(
      'internal_wallet',
    );
  });

  it('E8 a revenue row with no attempt is unverified historical data', () => {
    expect(classifyOrderPayment(order({ paymentAttempts: [] }))).toBe('unverified_historical');
  });

  it('a zero total stays complimentary whatever attempts exist', () => {
    expect(classifyOrderPayment(order({ totalAmountThb: 0 }))).toBe('complimentary');
  });

  it('a genuine provider success wins over an older manual marker', () => {
    expect(
      classifyOrderPayment(
        order({
          paymentAttempts: [
            { status: 'succeeded', gatewayName: 'manual', slipVerifiedBy: 'admin:adm-1' },
            { status: 'succeeded', gatewayName: 'slip2go', slipVerifiedBy: 'slip2go:auto' },
          ],
        }),
      ),
    ).toBe('provider_verified');
  });
});

const topup = (over: Partial<Parameters<typeof classifyTopUpPayment>[0]> = {}) => ({
  amountThb: 100,
  method: 'bank_transfer',
  status: 'completed',
  slipVerifiedRef: 'REF-1',
  slipVerifiedBy: 'slip2go:auto',
  ...over,
});

describe('wallet top-up evidence', () => {
  it('E1/E7 provider marker is proof; the ref alone is not', () => {
    expect(classifyTopUpPayment(topup())).toBe('provider_verified');
    expect(
      classifyTopUpPayment(topup({ slipVerifiedRef: 'REF-1', slipVerifiedBy: null })),
    ).toBe('manual_confirmed');
    expect(
      classifyTopUpPayment(topup({ slipVerifiedRef: null, slipVerifiedBy: null, method: 'manual' })),
    ).toBe('unverified_historical');
  });

  it('E4 an admin approval marker is manual confirmation', () => {
    expect(classifyTopUpPayment(topup({ slipVerifiedBy: 'admin:adm-1' }))).toBe(
      'manual_confirmed',
    );
  });

  it('E3/E6 pending and failed rows are not incoming money', () => {
    expect(classifyTopUpPayment(topup({ status: 'pending' }))).toBe('pending_verification');
    expect(classifyTopUpPayment(topup({ status: 'failed' }))).toBe('failed_attempt');
    expect(isCompletedDeposit(classifyTopUpPayment(topup({ status: 'pending' })))).toBe(false);
  });

  it('E6 granted and refunded credit are not customer money', () => {
    expect(classifyTopUpPayment(topup({ method: 'admin_credit' }))).toBe('admin_credit');
    expect(classifyTopUpPayment(topup({ method: 'refund_credit' }))).toBe('refund_credit');
  });

  it('E5 a negative row is wallet spending', () => {
    expect(classifyTopUpPayment(topup({ amountThb: -40, method: 'wallet_spend' }))).toBe(
      'internal_wallet',
    );
  });
});
