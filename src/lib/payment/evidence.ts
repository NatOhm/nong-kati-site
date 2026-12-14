/**
 * Payment evidence classifier — ONE owner for "how did this money arrive?".
 *
 * The finance summary, the transaction ledger and the dashboard used to answer
 * that question three ways (audit findings NK03-01 / NK04-01 / NK04-02 /
 * NK04-03 / NK05-03):
 *
 *  - the summary looked only at `succeeded` attempts, but the ledger selected
 *    every attempt, so a FAILED provider attempt on a revenue-status order was
 *    printed as provider-verified money in the drill-down;
 *  - any non-`manual` gateway was called "provider verified", including a
 *    pending attempt and an attempt an administrator had settled by hand
 *    (`slipVerifiedBy = admin:<id>` on top of the original gateway row);
 *  - a completed wallet top-up was treated as verified whenever
 *    `slipVerifiedRef` existed, but `slipVerifiedRef` is a DUPLICATE-PREVENTION
 *    claim, not provenance: manual approval writes it too.
 *
 * The rules below are deliberately conservative:
 *  - only a `succeeded` provider attempt is provider-verified money;
 *  - an administrative marker (`admin:*`) or the `manual` gateway is a MANUAL
 *    confirmation and never inherits provider provenance;
 *  - a pending attempt is pending, a failed attempt is failed, and neither is
 *    incoming money;
 *  - a completed row whose evidence cannot be read is `unverified_historical`.
 *
 * Nothing here writes or rewrites stored data. Historical rows are reported as
 * they are, with the uncertainty named.
 */

/** One vocabulary, used by every financial surface. */
export type PaymentEvidence =
  /** An external provider affirmatively settled this payment. */
  | 'provider_verified'
  /** Staff confirmed it against a bank statement / slip. Not independent. */
  | 'manual_confirmed'
  /** Historical row with no readable provenance — reported, never assumed. */
  | 'unverified_historical'
  /** A provider attempt exists but has not settled yet. */
  | 'pending_verification'
  /** Provider attempt(s) failed. Never money received. */
  | 'failed_attempt'
  /** A wallet purchase: a debit, not new incoming cash. */
  | 'internal_wallet'
  /** Credit granted by the shop. Not customer money. */
  | 'admin_credit'
  /** Refund returned as wallet credit. Money going back, not coming in. */
  | 'refund_credit'
  /** Zero-charge / giveaway delivery. Never sales revenue. */
  | 'complimentary';

/** The three wallet-credit sources that are not customer money. */
export const NON_CUSTOMER_CREDIT: PaymentEvidence[] = ['admin_credit', 'refund_credit'];

/** A settlement marker written by a human administrator, never by a provider. */
const ADMIN_MARKER = 'admin:';

export function isAdminConfirmationMarker(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.toLowerCase().startsWith(ADMIN_MARKER);
}

/** Trailing reminder: `slipVerifiedRef` is a uniqueness claim, not proof. */
export const SLIP_REF_IS_NOT_PROOF = true;

export interface PaymentAttemptSource {
  status: string;
  gatewayName: string | null;
  slipVerifiedRef?: string | null;
  slipVerifiedBy?: string | null;
  webhookSignatureValid?: boolean | null;
}

export interface OrderPaymentSource {
  totalAmountThb: unknown;
  paymentMethod: string | null;
  paymentAttempts: PaymentAttemptSource[];
}

/**
 * How one revenue-status order's money arrived.
 *
 * Precedence matters:
 *  1. a zero total is complimentary, whatever attempts exist;
 *  2. a wallet order is an internal debit;
 *  3. a succeeded attempt settles the order — provider-verified only when the
 *     gateway is a real provider AND no administrator marker sits on it;
 *  4. otherwise a pending attempt is pending, failed attempts are failed, and
 *     no attempt at all is unverified historical data.
 */
export function classifyOrderPayment(order: OrderPaymentSource): PaymentEvidence {
  if (Number(order.totalAmountThb) <= 0) return 'complimentary';
  if (order.paymentMethod === 'wallet') return 'internal_wallet';

  const attempts = order.paymentAttempts ?? [];
  const succeeded = attempts.filter((a) => a.status === 'succeeded');

  if (succeeded.length > 0) {
    const providerSettled = succeeded.some(
      (a) =>
        a.gatewayName !== null &&
        a.gatewayName !== '' &&
        a.gatewayName !== 'manual' &&
        !isAdminConfirmationMarker(a.slipVerifiedBy),
    );
    if (providerSettled) return 'provider_verified';

    const manualSettled = succeeded.some(
      (a) => a.gatewayName === 'manual' || isAdminConfirmationMarker(a.slipVerifiedBy),
    );
    if (manualSettled) return 'manual_confirmed';

    // A succeeded attempt with no usable gateway identity cannot prove who
    // settled it. Conservative: historical, unknown provenance.
    return 'unverified_historical';
  }

  if (attempts.some((a) => a.status === 'pending')) return 'pending_verification';
  if (attempts.length > 0) return 'failed_attempt';
  return 'unverified_historical';
}

export interface TopUpSource {
  amountThb: unknown;
  method: string;
  status: string;
  slipVerifiedRef?: string | null;
  slipVerifiedBy?: string | null;
}

/**
 * How one wallet ledger row arrived.
 *
 * Debits (negative rows) are wallet spending. Credit rows are split by their
 * method first, then by settled status and the provenance marker.
 *
 * For a completed deposit:
 *  - `slipVerifiedBy` written by a provider (`slip2go:auto`, `slipok:auto`) is
 *    provider evidence;
 *  - `slipVerifiedBy = admin:<id>` is a manual confirmation;
 *  - `slipVerifiedRef` with NO `slipVerifiedBy` is a legacy manual approval
 *    (the approval path wrote the claim, not the verifier) — manual, not proof;
 *  - no reference at all is unverified historical.
 */
export function classifyTopUpPayment(row: TopUpSource): PaymentEvidence {
  const amount = Number(row.amountThb);
  if (Number.isFinite(amount) && amount < 0) return 'internal_wallet';
  if (row.method === 'admin_credit') return 'admin_credit';
  if (row.method === 'refund_credit') return 'refund_credit';
  if (row.status === 'pending') return 'pending_verification';
  if (row.status === 'failed') return 'failed_attempt';

  if (row.status !== 'completed') return 'unverified_historical';

  const by = row.slipVerifiedBy ?? null;
  if (isAdminConfirmationMarker(by)) return 'manual_confirmed';
  if (typeof by === 'string' && by.length > 0) return 'provider_verified';
  if (row.slipVerifiedRef) return 'manual_confirmed';
  return 'unverified_historical';
}

/** Only an affirmative provider answer is independent proof of money in. */
export function isProviderVerified(evidence: PaymentEvidence): boolean {
  return evidence === 'provider_verified';
}

/** A completed wallet credit: the balance really moved, provenance varies. */
export function isCompletedDeposit(evidence: PaymentEvidence): boolean {
  return (
    evidence === 'provider_verified' ||
    evidence === 'manual_confirmed' ||
    evidence === 'unverified_historical'
  );
}

/** Cash a reader may treat as verified incoming money. */
export function isVerifiedIncomingCash(evidence: PaymentEvidence): boolean {
  return evidence === 'provider_verified';
}

/** What the ledger prints as the verification kind of a row. */
export function verificationOf(
  evidence: PaymentEvidence,
): 'provider' | 'wallet' | 'manual' | 'none' | 'pending' | 'credit' | 'failed' {
  switch (evidence) {
    case 'provider_verified':
      return 'provider';
    case 'internal_wallet':
      return 'wallet';
    case 'manual_confirmed':
      return 'manual';
    case 'pending_verification':
      return 'pending';
    case 'failed_attempt':
      return 'failed';
    case 'admin_credit':
    case 'refund_credit':
      return 'credit';
    default:
      return 'none';
  }
}
