import { NextRequest, NextResponse } from 'next/server';

import {
  adminAdjustCustomerCredit,
  adminGetCustomer,
  adminSetCustomerTier,
} from '@/api/adminCustomers';
import { maskEmail } from '@/lib/rbac';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { notifyTopUp } from '@/lib/notify';
import { sendEmail } from '@/lib/email/resend';
import { creditAdjustmentTemplate } from '@/lib/email/templates';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/customers/[id] — full customer detail (customers:read).
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'customers:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { id } = await ctx.params;
  const customer = await adminGetCustomer(id);
  if (!customer) return NextResponse.json({ error: 'CUSTOMER_NOT_FOUND' }, { status: 404 });
  // Review #3: shape the response by permission — support_agent holds
  // customers:read but not customers:read:full, so raw PII must not leak
  // through the customer endpoints the way it did through orders.
  const fullAccess = check.payload!.perms.includes('customers:read:full');
  return NextResponse.json({
    ...customer,
    email: fullAccess ? customer.email : maskEmail(customer.email),
  });
}

/**
 * PATCH /api/v1/admin/customers/[id] — change the price tier
 * (customers:write). Body {tier: 'retail'|'member'|'dealer'}; audited.
 */
export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'customers:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;

  const { id } = await ctx.params;

  // Wallet credit adjustment — {action:'credit', amountThb, note, idempotencyKey}.
  // A non-blank note (reason) is required for every manual adjustment.
  //
  // The route-level gate above is customers:write because a tier edit is an
  // ordinary customer write. Moving a balance is a DIFFERENT authority
  // (NK05-04): it needs customers:credit, which no catalogue or order role
  // holds. The extra check runs before any money logic.
  if (b['action'] === 'credit') {
    const credit = await checkPermission(token, 'customers:credit');
    if (!credit.allowed) {
      return NextResponse.json(
        { error: credit.error ?? 'INSUFFICIENT_PERMISSIONS' },
        { status: 403 },
      );
    }
    const creditNote =
      typeof b['note'] === 'string' ? b['note'].trim().slice(0, 200) : undefined;
    const result = await adminAdjustCustomerCredit(
      id,
      b['amountThb'],
      creditNote,
      check.payload?.sub ?? 'unknown',
      check.payload?.email ?? 'unknown',
      typeof b['idempotencyKey'] === 'string' ? b['idempotencyKey'] : undefined,
    );
    if (!result.success) {
      // INVALID_PRECISION (NK04-08) is a 400: the submitted amount is not a
      // value this ledger can store, so nothing was moved.
      const status =
        result.error === 'CUSTOMER_NOT_FOUND'
          ? 404
          : result.error === 'IDEMPOTENCY_KEY_REUSED'
            ? 409
            : result.error === 'CREDIT_ADJUSTMENT_FAILED'
              ? 500
              : 400;
      return NextResponse.json({ error: result.error }, { status });
    }

    // A replay is an answer, not a new movement: no second notification or
    // email for a submission that already committed.
    if (result.replayed) {
      return NextResponse.json({
        success: true,
        balanceThb: result.balanceThb,
        amountThb: result.amountThb,
        emailed: false,
        replayed: true,
      });
    }
    // Money arriving — ping the ops channel AFTER the transaction commits,
    // fire-and-forget (a hung webhook must not hold up the credit). A debit
    // adjustment shares this branch, so only a positive amount pings.
    if (result.amountThb > 0) {
      void notifyTopUp({
        customerEmail: result.customerEmail,
        amountThb: result.amountThb,
        balanceAfterThb: result.balanceThb,
      });
    }
    // The customer's own record (client ask: "มีประวัติไว้ในเมลก็สะดวก").
    // Both directions are emailed — a deduction is exactly the row someone
    // will want to point at later — and a mail failure must never undo or
    // fail an adjustment that already committed. The response says whether
    // the mail actually left, so the admin UI can stop claiming it did.
    let emailed = false;
    try {
      const template = creditAdjustmentTemplate({
        amountThb: result.amountThb,
        balanceThb: result.balanceThb,
        note: creditNote,
      });
      const sent = await sendEmail({
        to: result.customerEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
      emailed = sent.success;
      if (!sent.success) {
        console.error('[admin-credit] adjustment email not sent:', sent.error);
      }
    } catch (err) {
      console.error(
        '[admin-credit] adjustment email threw:',
        err instanceof Error ? err.message : err,
      );
    }

    return NextResponse.json({
      success: true,
      balanceThb: result.balanceThb,
      amountThb: result.amountThb,
      emailed,
      replayed: false,
    });
  }

  const result = await adminSetCustomerTier(
    id,
    b['tier'],
    check.payload?.sub ?? 'unknown',
    check.payload?.email ?? 'unknown',
  );
  if (!result.success) {
    return NextResponse.json(
      { error: result.error ?? 'TIER_CHANGE_FAILED' },
      { status: result.error === 'CUSTOMER_NOT_FOUND' ? 404 : 400 },
    );
  }
  return NextResponse.json({ success: true, tier: result.tier });
}
