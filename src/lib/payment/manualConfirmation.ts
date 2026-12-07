/**
 * Settling a payment by hand — one owner for the write the admin path makes.
 *
 * The admin confirm route (`/api/v1/admin/orders/[id]/verify-payment`) fulfils
 * an order and marks its payment attempt `succeeded`. Extracted here (2026-11-25)
 * so a real-database spec can drive the exact same write: a `route.ts` may only
 * export handlers, and the property that matters — *one bank transfer must not
 * settle two orders* — is about what the engine does with two of these writes,
 * not about the HTTP shape.
 *
 * The reference is stored on `PaymentAttempt.slipVerifiedRef`, the same column
 * and the same `@unique` index the provider-verified path uses (`schema.prisma`),
 * so a hand confirmation and an automatic one meet the same constraint instead
 * of a parallel rule that can drift.
 */
import type { Prisma } from '@prisma/client';

import { claimVerifiedSlip } from '@/lib/payment/verifiedSlipClaim';

/** Short enough not to be a real bank reference — refuse rather than record noise. */
export const MANUAL_BANK_REF_MIN_LENGTH = 6;

export type ManualSettlement =
  | { ok: true; attemptId: string; created: boolean }
  | {
      ok: false;
      reason: 'BANK_REF_REQUIRED' | 'BANK_REF_TOO_SHORT' | 'BANK_REF_ALREADY_USED';
    };

/**
 * The reference as the bank prints it, for comparison only: trimmed, internal
 * whitespace collapsed, upper-cased. Bank references are alphanumeric and have
 * no meaningful case; upper-casing keeps a hand-typed `016301135420ctf09818`
 * matching the provider's `016301135420CTF09818` even on a case-sensitive
 * collation.
 */
export function normalizeBankRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // NFKC first: a full-width or compatibility spelling of the same reference
  // must land on the SAME unique-index value, or the duplicate guard is
  // bypassed by an input method rather than by a different transfer.
  const ref = raw.normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
  return ref.length > 0 ? ref : null;
}

/**
 * Record that this order's payment was settled by hand.
 *
 * Callers run it INSIDE their confirmation transaction, so a refusal rolls the
 * whole confirmation back (order stays payable, nothing half-committed).
 */
export async function settleManualPayment(
  tx: Prisma.TransactionClient,
  args: {
    orderId: string;
    amountThb: number;
    bankRef: unknown;
    /** `admin:<id>` — what the attempt row records as the settlement source. */
    verifiedBy: string;
  },
): Promise<ManualSettlement> {
  const ref = normalizeBankRef(args.bankRef);
  if (!ref) return { ok: false, reason: 'BANK_REF_REQUIRED' };
  if (ref.length < MANUAL_BANK_REF_MIN_LENGTH) return { ok: false, reason: 'BANK_REF_TOO_SHORT' };

  // "One transfer, one order" is enforced by the SAME unique index the
  // provider path uses (audit 2026-11-25: a hand confirmation recorded no
  // reference at all, so two orders could be settled with one transfer and the
  // database had no way to tell). The pre-check makes the common case a clear
  // refusal instead of a driver error; the index stays the authority for a true
  // race, and both surfaces answer the same reason to the operator.
  const holder = await tx.paymentAttempt.findFirst({
    where: { slipVerifiedRef: ref },
    select: { id: true, orderId: true },
  });
  if (holder) {
    // Same order ⇒ an idempotent retry of the same confirmation.
    return holder.orderId === args.orderId
      ? { ok: true, attemptId: holder.id, created: false }
      : { ok: false, reason: 'BANK_REF_ALREADY_USED' };
  }

  const settled = {
    status: 'succeeded',
    slipVerifiedRef: ref,
    slipVerifiedAt: new Date(),
    slipVerifiedBy: args.verifiedBy,
    webhookReceivedAt: new Date(),
  };

  // Cross-workflow guard: a reference already claimed by a wallet top-up (or
  // another order) must not settle this one by hand either.
  const claim = await claimVerifiedSlip(tx, {
    ref,
    workflow: 'order',
    refId: args.orderId,
    amountThb: args.amountThb,
  });
  if (!claim.ok) return { ok: false, reason: 'BANK_REF_ALREADY_USED' };

  const pending = await tx.paymentAttempt.findFirst({
    where: { orderId: args.orderId, status: 'pending' },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  if (pending) {
    await tx.paymentAttempt.update({ where: { id: pending.id }, data: settled });
    return { ok: true, attemptId: pending.id, created: false };
  }

  // No pending attempt (manual transfer creates one only when something reads
  // the slip): the settlement still needs a row to live on, and that row is
  // what carries the reference from here on.
  const created = await tx.paymentAttempt.create({
    data: {
      orderId: args.orderId,
      paymentMethod: 'promptpay',
      gatewayName: 'manual',
      amountThb: args.amountThb,
      ...settled,
    },
    select: { id: true },
  });
  return { ok: true, attemptId: created.id, created: true };
}
