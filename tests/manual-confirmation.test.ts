/**
 * Manual confirmation records the transfer it settled (audit 2026-11-25).
 *
 * Before this, `/admin/orders/[id]/verify-payment` fulfilled an order and
 * marked its attempt `succeeded` without recording the bank reference, so the
 * unique `slipVerifiedRef` index — the only thing that stops one transfer
 * confirming two orders — could not see the manual path at all. Two orders
 * could be settled with the same slip and the database had no opinion.
 *
 * These are the pure rules. The engine-level claims (a second order is refused
 * by the index, and two concurrent confirmations leave exactly one winner) are
 * proved on real MariaDB in `tests/db/payment-invariants.test.ts`, because
 * `npm test` mocks Prisma.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  MANUAL_BANK_REF_MIN_LENGTH,
  normalizeBankRef,
  settleManualPayment,
} from '@/lib/payment/manualConfirmation';

const REF = '016301135420CTF09818';

/** Minimal transaction stub: `findFirst` answers in the order it is called. */
function fakeTx(findFirstAnswers: unknown[]) {
  const queue = [...findFirstAnswers];
  return {
    paymentAttempt: {
      findFirst: vi.fn(async () => (queue.length > 0 ? queue.shift() : null)),
      update: vi.fn(async () => ({})),
      create: vi.fn(async () => ({ id: 'attempt-new' })),
    },
    verifiedSlipClaim: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({})),
    },
  };
}

describe('normalizeBankRef', () => {
  it('trims, collapses spacing and upper-cases — presentation only', () => {
    expect(normalizeBankRef(`  ${REF.toLowerCase()}  `)).toBe(REF);
    expect(normalizeBankRef('016301135420 ctf 09818')).toBe('016301135420 CTF 09818');
  });

  it('folds a full-width spelling onto the same value the index holds', () => {
    // NFKC: otherwise an input method could produce a "different" reference
    // for the identical transfer and slip past the duplicate guard.
    expect(normalizeBankRef('０１６３０１１３５４２０CTF09818')).toBe(REF);
  });

  it('refuses anything that is not a reference', () => {
    expect(normalizeBankRef('')).toBeNull();
    expect(normalizeBankRef('   ')).toBeNull();
    expect(normalizeBankRef(null)).toBeNull();
    expect(normalizeBankRef(undefined)).toBeNull();
    expect(normalizeBankRef(12345)).toBeNull();
  });

  it('never merges two references that differ by a real character', () => {
    // Fuzzy matching on this column is exactly how one transfer settles two
    // orders, so anything beyond presentation must stay distinct.
    expect(normalizeBankRef('016301135420CTF09819')).not.toBe(REF);
    expect(normalizeBankRef('016301135420CTF0981')).not.toBe(REF);
    expect(normalizeBankRef('016301135420CTF09818X')).not.toBe(REF);
  });
});

describe('settleManualPayment', () => {
  const args = { orderId: 'order-1', amountThb: 9, verifiedBy: 'admin:adm-1' };

  it('requires a reference and refuses one too short to be real', async () => {
    const empty = fakeTx([null]);
    await expect(
      settleManualPayment(empty as never, { ...args, bankRef: '  ' }),
    ).resolves.toEqual({ ok: false, reason: 'BANK_REF_REQUIRED' });
    expect(empty.paymentAttempt.update).not.toHaveBeenCalled();

    const short = fakeTx([null]);
    await expect(
      settleManualPayment(short as never, {
        ...args,
        bankRef: 'x'.repeat(MANUAL_BANK_REF_MIN_LENGTH - 1),
      }),
    ).resolves.toEqual({ ok: false, reason: 'BANK_REF_TOO_SHORT' });
    expect(short.paymentAttempt.update).not.toHaveBeenCalled();
  });

  it('refuses a reference another order already holds', async () => {
    const tx = fakeTx([{ id: 'attempt-other', orderId: 'order-2' }]);
    await expect(settleManualPayment(tx as never, { ...args, bankRef: REF })).resolves.toEqual({
      ok: false,
      reason: 'BANK_REF_ALREADY_USED',
    });
    expect(tx.paymentAttempt.update).not.toHaveBeenCalled();
  });

  it('treats the same order holding the reference as an idempotent retry', async () => {
    const tx = fakeTx([{ id: 'attempt-1', orderId: 'order-1' }]);
    await expect(settleManualPayment(tx as never, { ...args, bankRef: REF })).resolves.toEqual({
      ok: true,
      attemptId: 'attempt-1',
      created: false,
    });
    // A retry must not rewrite the row: the first settlement is the record.
    expect(tx.paymentAttempt.update).not.toHaveBeenCalled();
  });

  it('records the reference on the pending attempt, inside the caller transaction', async () => {
    const tx = fakeTx([null, { id: 'attempt-pending' }]);
    await expect(settleManualPayment(tx as never, { ...args, bankRef: REF })).resolves.toEqual({
      ok: true,
      attemptId: 'attempt-pending',
      created: false,
    });
    expect(tx.paymentAttempt.update).toHaveBeenCalledWith({
      where: { id: 'attempt-pending' },
      data: expect.objectContaining({
        status: 'succeeded',
        slipVerifiedRef: REF,
        slipVerifiedBy: 'admin:adm-1',
      }),
    });
    expect(tx.paymentAttempt.create).not.toHaveBeenCalled();
  });

  it('creates the row that carries the reference when no attempt is pending', async () => {
    // Manual-transfer checkout never calls /payments/initiate, so an order can
    // reach an admin confirmation with no attempt row at all.
    const tx = fakeTx([null, null]);
    await expect(settleManualPayment(tx as never, { ...args, bankRef: REF })).resolves.toEqual({
      ok: true,
      attemptId: 'attempt-new',
      created: true,
    });
    expect(tx.paymentAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: 'order-1',
        status: 'succeeded',
        slipVerifiedRef: REF,
        amountThb: 9,
      }),
      select: { id: true },
    });
  });
});
