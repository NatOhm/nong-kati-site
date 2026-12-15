/**
 * Effective payment capability for the admin settings screen.
 *
 * The old payment-gateway editor saved values that no runtime reader used.
 * This reader reports the truth from the same sources the checkout and
 * order-creation gates read: manual-transfer settings, Opn/Omise env
 * readiness, and slip auto-verification providers. It exposes booleans and
 * channel state only — never key values, secrets, or full account numbers.
 */

import { isOpnConfigured } from './omise';
import { isSlip2GoEnabled } from './slip2go';
import { isSlipVerificationEnabled } from './slipok';

export interface PaymentCapability {
  /** Manual bank transfer / slip upload channel. */
  manualTransfer: {
    enabled: boolean;
    accountType: 'promptpay' | 'bank';
    hasAccountName: boolean;
    hasAccountNumber: boolean;
    /** Same readiness rule as order creation: enabled + name + number. */
    ready: boolean;
    autoTopupEnabled: boolean;
  };
  /** Opn/Omise PromptPay gateway adapter readiness from environment. */
  gateway: {
    provider: 'opn';
    configured: boolean;
  };
  /** Automatic slip verification readiness (Slip2Go first, SlipOK fallback). */
  slipVerification: {
    autoVerifyConfigured: boolean;
    providers: { slip2go: boolean; slipok: boolean };
  };
  /** Wallet is available to signed-in customers; balance is checked at pay time. */
  wallet: {
    availableForSignedInCustomers: true;
  };
  /** True when a guest has at least one usable checkout channel. */
  readyForCheckout: boolean;
}

type ManualTransferSnapshot = {
  enabled: boolean;
  autoTopupEnabled: boolean;
  accountName: string | null;
  accountNumber: string | null;
  accountType: 'promptpay' | 'bank';
};

export function buildPaymentCapability(input: {
  manual: ManualTransferSnapshot;
  opnConfigured: boolean;
  slip2goConfigured: boolean;
  slipokConfigured: boolean;
}): PaymentCapability {
  const { manual, opnConfigured, slip2goConfigured, slipokConfigured } = input;
  const hasAccountName = Boolean(manual.accountName?.trim());
  const hasAccountNumber = Boolean(manual.accountNumber?.trim());
  const manualReady = manual.enabled && hasAccountName && hasAccountNumber;
  return {
    manualTransfer: {
      enabled: manual.enabled,
      accountType: manual.accountType,
      hasAccountName,
      hasAccountNumber,
      ready: manualReady,
      autoTopupEnabled: manual.autoTopupEnabled,
    },
    gateway: {
      provider: 'opn',
      configured: opnConfigured,
    },
    slipVerification: {
      autoVerifyConfigured: slip2goConfigured || slipokConfigured,
      providers: { slip2go: slip2goConfigured, slipok: slipokConfigured },
    },
    wallet: {
      availableForSignedInCustomers: true,
    },
    readyForCheckout: manualReady || opnConfigured,
  };
}

export async function getPaymentCapability(): Promise<PaymentCapability> {
  // Imported dynamically so importing the pure builder in unit tests does not
  // pull the Next request-cache layer from data.ts into a plain Node test.
  const { getManualTransferInfo } = await import('@/lib/data');
  const manual = await getManualTransferInfo();
  return buildPaymentCapability({
    manual,
    opnConfigured: isOpnConfigured(),
    slip2goConfigured: isSlip2GoEnabled(),
    slipokConfigured: isSlipVerificationEnabled(),
  });
}
