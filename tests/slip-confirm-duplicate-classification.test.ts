/**
 * `confirmVerifiedSlip` may only call a unique violation "this slip was already
 * used" when the violation is the `slipVerifiedRef` index.
 *
 * The confirmation transaction also writes through the claim helper (coupon
 * usage / coupon redemption) and `fulfilOrder` (stock moves, outbox). Those
 * uniquenesses mean something else entirely. The old check matched Prisma's
 * generic `Unique constraint` message, so a collision on ANY of them answered
 * `duplicate_slip` — telling a customer whose payment the bank had just
 * verified that their slip "confirmed another order", and skipping the
 * reconciliation row that is the only record of their money. Each case here
 * pins one side of that line.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Outcome = { kind: string; [key: string]: unknown };

const h = vi.hoisted(() => ({
  transactions: 0,
  /** The error the first (confirmation) transaction throws. */
  failure: null as unknown,
  /** When set, the parking transaction throws this instead of committing. */
  parkFailure: null as unknown,
  attemptUpdates: [] as Array<Record<string, unknown>>,
  reconcile: vi.fn(async (_row: Record<string, unknown>) => 'rec-1'),
  claim: vi.fn(async (_orderId: string) => ({ id: 'ord-1', orderNumber: 'NK-2026-1' })),
  fulfil: vi.fn(async () => ({ success: true })),
  prisma: {} as Record<string, unknown>,
}));

vi.mock('@/lib/db', () => ({ prisma: h.prisma }));
vi.mock('@/api/orders', () => ({ claimOrderForConfirmation: h.claim }));
vi.mock('@/lib/fulfilment', () => ({ fulfilOrder: h.fulfil }));
vi.mock('@/lib/paymentReconciliation', () => ({ recordPaymentReconciliation: h.reconcile }));

import { confirmVerifiedSlip } from '@/lib/payment/slipConfirmation';

type Tx = {
  paymentAttempt: { update: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
  order: { update: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
  verifiedSlipClaim: {
    findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
    create: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  };
};

function makeTx(): Tx {
  return {
    paymentAttempt: {
      update: async (args) => {
        h.attemptUpdates.push((args['data'] ?? {}) as Record<string, unknown>);
        return {};
      },
    },
    order: { update: async () => ({}) },
    verifiedSlipClaim: {
      findUnique: async () => null,
      create: async () => ({}),
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.transactions = 0;
  h.failure = null;
  h.parkFailure = null;
  h.attemptUpdates.length = 0;
  Object.assign(h.prisma, {
    $transaction: async (fn: (tx: Tx) => Promise<unknown>) => {
      h.transactions += 1;
      // Only the FIRST transaction (the confirmation) fails; the parking
      // retry after it must be allowed to commit unless the case says otherwise.
      if (h.transactions === 1 && h.failure) throw h.failure;
      if (h.transactions > 1 && h.parkFailure) throw h.parkFailure;
      return fn(makeTx());
    },
    order: { findUnique: async () => ({ status: 'pending_payment' }) },
    paymentAttempt: { findUnique: async () => ({ orderId: 'ord-other' }) },
  });
});

function p2002(message: string, target?: unknown): Error {
  const err = Object.assign(new Error(message), { code: 'P2002' });
  if (target !== undefined) Object.defineProperty(err, 'meta', { value: { target } });
  return err;
}

async function confirm(): Promise<Outcome> {
  return (await confirmVerifiedSlip({
    orderId: 'ord-1',
    orderNumber: 'NK-2026-1',
    attemptId: 'att-1',
    ref: '016301135420CTF09818',
    receiverAccount: 'xxx-x-x3578-x',
    verifiedBy: 'slip2go:auto',
    raw: {},
    amountThb: 100,
  })) as unknown as Outcome;
}

describe('confirmVerifiedSlip — which unique violation means "slip already used"', () => {
  it('treats the slipVerifiedRef index (MySQL constraint name) as a duplicate slip', async () => {
    h.failure = p2002(
      'Unique constraint failed on the constraint: `PaymentAttempt_slipVerifiedRef_key`',
      'PaymentAttempt_slipVerifiedRef_key',
    );

    await expect(confirm()).resolves.toEqual({ kind: 'duplicate_slip' });
    // Nothing was parked or reconciled: there is nothing to recover.
    expect(h.transactions).toBe(1);
    expect(h.reconcile).not.toHaveBeenCalled();
  });

  it('accepts the field-list (Postgres) and constraint-name (MySQL) forms, with or without meta', async () => {
    h.failure = p2002('Unique constraint failed on the fields: (`slipVerifiedRef`)');
    await expect(confirm()).resolves.toEqual({ kind: 'duplicate_slip' });

    h.transactions = 0;
    // The exact string a real MariaDB 10.11 answers with (probed 2026-11-26),
    // but with `meta` stripped — the message alone must still be read.
    h.failure = p2002(
      '\nInvalid `prisma.paymentAttempt.update()` invocation\n\nUnique constraint failed on the constraint: `PaymentAttempt_slipVerifiedRef_key`',
    );
    await expect(confirm()).resolves.toEqual({ kind: 'duplicate_slip' });
  });

  it('does NOT call a coupon/redemption collision a used slip — it parks and keeps the money recorded', async () => {
    // e.g. CouponRedemption.orderId, or an outbox idempotency key on an engine
    // without native upsert. The bank verified this transfer; the honest answer
    // is "recorded, delivery pending", never "your slip paid another order".
    h.failure = p2002('Unique constraint failed on the fields: (`orderId`)', [
      'orderId',
    ]);

    const outcome = await confirm();

    expect(outcome).toEqual({ kind: 'parked', reason: 'DELIVERY_PENDING' });
    expect(outcome.kind).not.toBe('duplicate_slip');
    // The payment IS recorded (attempt settled with the ref) …
    expect(h.attemptUpdates[0]).toMatchObject({
      status: 'succeeded',
      slipVerifiedRef: '016301135420CTF09818',
    });
    // … and the parking transaction ran after the failed confirmation.
    expect(h.transactions).toBe(2);
    // Parking succeeded, so no reconciliation row is needed.
    expect(h.reconcile).not.toHaveBeenCalled();
  });

  it('ignores a message-only violation that names a different column or index', async () => {
    for (const message of [
      'Unique constraint failed on the fields: (`idempotencyKey`)',
      'Unique constraint failed on the constraint: `CouponRedemption_orderId_key`',
      'Unique constraint failed on the constraint: `EmailOutbox_idempotencyKey_key`',
    ]) {
      h.transactions = 0;
      h.failure = p2002(message);
      await expect(confirm(), message).resolves.toEqual({
        kind: 'parked',
        reason: 'DELIVERY_PENDING',
      });
    }
  });

  it('REGRESSION: a unique violation with no metadata is not a duplicate slip', async () => {
    // Prisma's code, a message that names no index, and no `meta.target` at all.
    // This must never be a verdict: the money is recorded, the order parks and
    // a review row opens. (Audit 2026-11-26, F-1.)
    h.failure = p2002('Unique constraint failed');

    const outcome = await confirm();

    expect(outcome.kind).not.toBe('duplicate_slip');
    expect(outcome).toEqual({
      kind: 'parked',
      reason: 'UNATTRIBUTED_UNIQUE',
      reconciliationRecorded: true,
    });
    expect(h.attemptUpdates[0]).toMatchObject({
      status: 'succeeded',
      slipVerifiedRef: '016301135420CTF09818',
    });
    expect(h.transactions).toBe(2);
    expect(h.reconcile).toHaveBeenCalledTimes(1);
    expect(h.reconcile.mock.calls[0]?.[0]).toMatchObject({
      trigger: 'slip_confirm_unresolved_unique',
      paymentRef: '016301135420CTF09818',
    });
  });

  it('keeps the reference and reports failure when even the parking write cannot commit', async () => {
    // Same unnamed refusal, repeated on the parking write (for example the ref
    // really is held elsewhere, but no error ever names the index).
    h.failure = p2002('Unique constraint failed');
    h.parkFailure = p2002('Unique constraint failed');

    const outcome = await confirm();

    expect(outcome.kind).toBe('reconciliation_failed');
    expect(h.reconcile).toHaveBeenCalledTimes(1);
    expect(h.reconcile.mock.calls[0]?.[0]).toMatchObject({
      trigger: 'slip_verify_recovery_failed',
      paymentRef: '016301135420CTF09818',
    });
  });
});
