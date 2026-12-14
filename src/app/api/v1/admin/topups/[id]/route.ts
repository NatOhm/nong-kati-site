import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { writeAuditLog } from '@/lib/auditLog';
import { notifyTopUp } from '@/lib/notify';
import { incrementWalletBalance } from '@/lib/walletCredit';
import { claimVerifiedSlip } from '@/lib/payment/verifiedSlipClaim';
import { normalizeBankRef } from '@/lib/payment/manualConfirmation';

export const dynamic = 'force-dynamic';

/**
 * POST /api/v1/admin/topups/[id] — approve or reject a pending top-up.
 *
 * Body: { action: 'approve' | 'reject', note?: string }.
 *
 * Approval is the ONLY place a bank-transfer top-up becomes credit. The money
 * arrives in the shop's bank account before this is pressed; this endpoint
 * moves the ledger row pending → completed and increments the balance in one
 * transaction, so the customer's ประวัติการเดินเงิน and their balance can never
 * disagree. The status flip is a conditional updateMany, so two admins
 * pressing approve at once credit exactly once.
 *
 * Permission: topups:approve — a dedicated money capability (NK05-04). An
 * order or catalogue role that may edit a customer must NOT be able to credit
 * a wallet.
 */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = getAdminToken(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });

  const check = await checkPermission(token, 'topups:approve');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const adminId = check.payload?.sub ?? 'unknown';
  const adminEmail = check.payload?.email ?? '';

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  const action = String(body['action'] ?? '');
  if (action !== 'approve' && action !== 'reject') {
    return NextResponse.json({ error: 'INVALID_ACTION' }, { status: 400 });
  }
  const note = typeof body['note'] === 'string' ? body['note'].trim().slice(0, 190) : '';
  // Manual approval may be the FIRST time a row gets an enforceable identity:
  // historical rows (and rows whose provider answer was stored only as
  // `DUPLICATE_REF:<ref>`) carry no `slipVerifiedRef`. An operator can supply
  // the reference from the slip; without one the approval is refused rather
  // than laundering a transfer the global claim may already hold.
  const bankRefInput = normalizeBankRef(body['bankRef']);

  const { id } = await ctx.params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const log = await tx.topUpLog.findUnique({
        where: { id },
        include: { customer: { select: { email: true } } },
      });
      if (!log) throw new Error('TOPUP_NOT_FOUND');
      if (log.status !== 'pending') throw new Error('ALREADY_REVIEWED');
      // Manual approval is an exception path for slips the verifier did not
      // settle — it must NOT launder a bank reference the global claim already
      // refused. The automatic path records that fact on the row.
      if (
        action === 'approve' &&
        (log.failureReason?.startsWith('DUPLICATE_REF') ?? false)
      ) {
        throw new Error('DUPLICATE_REF');
      }

      // Resolve the bank reference this approval is allowed to redeem: the one
      // the verifier already recorded, the one a refused auto-credit named, or
      // the one the operator typed from the slip.
      const duplicateRef = log.failureReason?.startsWith('DUPLICATE_REF:')
        ? log.failureReason.slice('DUPLICATE_REF:'.length).trim()
        : '';
      const approvalRef =
        action === 'approve'
          ? (log.slipVerifiedRef ?? normalizeBankRef(duplicateRef) ?? bankRefInput)
          : null;
      if (action === 'approve' && !approvalRef) throw new Error('BANK_REF_REQUIRED');

      if (action === 'approve' && approvalRef) {
        // Global replay guard: order payments and top-ups share one claim.
        // This is what makes "Approve" unable to bypass the automatic path.
        const claim = await claimVerifiedSlip(tx, {
          ref: approvalRef,
          workflow: 'topup',
          refId: id,
          amountThb: Number(log.amountThb),
        });
        if (!claim.ok) throw new Error('DUPLICATE_REF');
      }

      const moved = await tx.topUpLog.updateMany({
        where: { id, status: 'pending' },
        data: {
          status: action === 'approve' ? 'completed' : 'failed',
          reviewedById: adminId,
          ...(action === 'approve' && approvalRef
            ? {
                slipVerifiedRef: approvalRef,
                slipVerifiedAt: log.slipVerifiedAt ?? new Date(),
                // Provenance, not just a claim: a human approved this row, so
                // future financial reports must read it as MANUAL, never as
                // provider verification (NK04-02). The reference above stays
                // the duplicate-prevention claim it always was.
                slipVerifiedBy: `admin:${adminId}`,
              }
            : {}),
          // `reference` already holds the transfer slip path
          // (/api/v1/payments/slip-download/…); writing `note` over it erased
          // the only evidence of the transfer the admin just checked. The
          // admin table splits on '|' into slip + note, so append instead.
          ...(note ? { reference: log.reference ? `${log.reference}|${note}` : note } : {}),
        },
      });
      if (moved.count !== 1) throw new Error('ALREADY_REVIEWED');

      let balanceThb: number | null = null;
      if (action === 'approve') {
        balanceThb = await incrementWalletBalance(tx, log.customerId, Number(log.amountThb));
      }

      await writeAuditLog({
        actorType: 'admin',
        actorId: adminId,
        actorEmail: adminEmail,
        action: action === 'approve' ? 'customer_topup_approved' : 'customer_topup_rejected',
        tableName: 'TopUpLog',
        recordId: id,
        diff: {
          before: { status: 'pending' },
          after: { status: action === 'approve' ? 'completed' : 'failed' },
        },
        metadata: {
          customerId: log.customerId,
          amountThb: Number(log.amountThb),
          ...(note ? { note } : {}),
        },
        tx,
      });

      return {
        status: action === 'approve' ? 'completed' : 'failed',
        amountThb: Number(log.amountThb),
        balanceThb,
        customerEmail: log.customer.email,
      };
    });

    // After commit — a hung webhook must never hold the transaction open.
    if (action === 'approve' && result.balanceThb !== null) {
      void notifyTopUp({
        customerEmail: result.customerEmail,
        amountThb: result.amountThb,
        balanceAfterThb: result.balanceThb,
      });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'TOPUP_REVIEW_FAILED';
    if (code === 'TOPUP_NOT_FOUND') {
      return NextResponse.json({ error: code }, { status: 404 });
    }
    if (
      code === 'ALREADY_REVIEWED' ||
      code === 'DUPLICATE_REF' ||
      code === 'BANK_REF_REQUIRED'
    ) {
      return NextResponse.json({ error: code }, { status: 409 });
    }
    return NextResponse.json({ error: 'TOPUP_REVIEW_FAILED' }, { status: 500 });
  }
}
