/**
 * Global verified-transfer claim.
 *
 * `PaymentAttempt.slipVerifiedRef` and `TopUpLog.slipVerifiedRef` are each
 * unique, but only within their own table — one real bank transfer could still
 * settle an order AND a wallet top-up. VerifiedSlipClaim is the shared lock:
 * every workflow that turns a provider-verified reference into money creates a
 * row here INSIDE the same transaction that moves the money, so the second
 * redemption loses on the unique index and credits nothing.
 *
 * References are normalized (NFKC, trimmed, upper-case) before they become the
 * key, so a full-width or lower-case spelling of the same reference cannot slip
 * past the guard.
 */
import type { Prisma } from '@prisma/client';

export type SlipClaimResult =
  | { ok: true }
  | {
      ok: false;
      /** Where the reference already landed, when the row is readable. */
      holder: { workflow: string; refId: string } | null;
    };

export function normalizeClaimRef(ref: string): string {
  return ref.normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
}

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  const msg = e instanceof Error ? e.message : String(e);
  return code === 'P2002' || msg.includes('Unique constraint') || msg.includes('Duplicate entry');
}

/**
 * Claim one provider reference for a money movement. MUST run inside the
 * caller's transaction so a failed credit rolls the claim back.
 *
 * Re-claiming with the SAME workflow + refId is idempotent (a retry of the same
 * operation), which is what lets an admin repeat an approval safely.
 */
export async function claimVerifiedSlip(
  tx: Prisma.TransactionClient,
  input: { ref: string; workflow: 'order' | 'topup'; refId: string; amountThb: number },
): Promise<SlipClaimResult> {
  const ref = normalizeClaimRef(input.ref);

  const existing = await tx.verifiedSlipClaim.findUnique({ where: { ref } });
  if (existing) {
    if (existing.workflow === input.workflow && existing.refId === input.refId) {
      return { ok: true };
    }
    return { ok: false, holder: { workflow: existing.workflow, refId: existing.refId } };
  }

  try {
    await tx.verifiedSlipClaim.create({
      data: {
        ref,
        workflow: input.workflow,
        refId: input.refId,
        amountThb: input.amountThb,
      },
    });
    return { ok: true };
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const holder = await tx.verifiedSlipClaim
      .findUnique({ where: { ref }, select: { workflow: true, refId: true } })
      .catch(() => null);
    if (holder && holder.workflow === input.workflow && holder.refId === input.refId) {
      return { ok: true };
    }
    return { ok: false, holder };
  }
}
