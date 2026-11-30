import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { writeAuditLog } from '@/lib/auditLog';
import { claimOrderForConfirmation, getOrderById } from '@/api/orders';
import { fulfilOrder, scheduleOutboxDrain } from '@/lib/fulfilment';
import {
  MANUAL_BANK_REF_MIN_LENGTH,
  normalizeBankRef,
  settleManualPayment,
} from '@/lib/payment/manualConfirmation';
import { recordPaymentReconciliation } from '@/lib/paymentReconciliation';
import { notifyPaymentConfirmed, notifyStockAlertsForVariants } from '@/lib/notify';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

type VerifyTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * A reference reaching the unique index at the same moment as another order's
 * confirmation. Prisma reports P2002; the message check keeps a driver that
 * only hands back text from turning a race into a generic 500.
 */
function isSlipRefCollision(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'P2002') return true;
  const msg = e instanceof Error ? e.message : String(e);
  return msg.includes('Unique constraint') && msg.includes('slipVerifiedRef');
}

/**
 * Audit evidence for an admin payment verification.
 *
 * This endpoint moves money-state (order status, coupon usage, payment
 * attempt settlement) and stock, by hand, on a live shop — it was the last
 * mutating admin route with no audit row, so "who released this order?" had
 * no answer. The row is written INSIDE the caller's transaction (`tx`), for
 * the same reason refund does: a committed confirmation without its evidence
 * is exactly the drift the audit trail exists to prevent, and a rolled-back
 * confirmation must not leave a phantom row behind.
 *
 * No gift code, email or slip reference is recorded — only status moves,
 * counts and the order number.
 */
async function auditPaymentVerified(
  tx: VerifyTx,
  p: {
    orderId: string;
    orderNumber: string;
    actorId: string;
    actorEmail: string;
    ipAddress: string | null;
    fromStatus: string;
    toStatus: string;
    codesDelivered: number;
    resumed: boolean;
    deferredForStock?: boolean;
  },
): Promise<void> {
  await writeAuditLog({
    actorType: 'admin',
    actorId: p.actorId,
    actorEmail: p.actorEmail,
    action: 'order.payment_verified',
    tableName: 'Order',
    recordId: p.orderId,
    diff: { before: { status: p.fromStatus }, after: { status: p.toStatus } },
    ipAddress: p.ipAddress,
    metadata: {
      orderNumber: p.orderNumber,
      codesDelivered: p.codesDelivered,
      resumed: p.resumed,
      ...(p.deferredForStock ? { deferredForStock: true } : {}),
    },
    tx,
  });
}

/**
 * POST /api/v1/admin/orders/[id]/verify-payment — ระบบตรวจสอบการชำระเงิน.
 * Admin confirms the customer's payment slip: claim from pending_payment,
 * coupon reservation, fulfilment (gift codes, stock, moves) and the payment
 * attempt settlement commit in ONE serializable transaction — a failure
 * anywhere rolls the whole confirmation back. If codes run short, the order
 * lands in pending_manual_fulfilment (admin restocks and retries). Discord
 * gets a payment-confirmed ping plus low-stock warnings.
 */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'orders:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { id } = await ctx.params;

  const adminId = check.payload?.sub ?? 'unknown';
  const adminEmail = check.payload?.email ?? '';
  const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;

  // Review #5: a pending_manual_fulfilment order (restocked after a code
  // shortage) must RESUME — the old path claimed only pending_payment and
  // returned 409 NOT_PAYABLE forever. Claim that state atomically, fulfil in
  // the same transaction (partial allocations roll back), and do NOT touch
  // coupon usage again — it was already counted at first confirmation.
  const existing = await getOrderById(id);
  if (!existing) return NextResponse.json({ error: 'ORDER_NOT_FOUND' }, { status: 404 });

  if (existing.status === 'pending_manual_fulfilment') {
    const resume = await prisma
      .$transaction(
        async (tx) => {
          const claimed = await tx.order.updateMany({
            where: { id, status: 'pending_manual_fulfilment' },
            data: { status: 'payment_confirmed' },
          });
          if (claimed.count !== 1) throw new Error('ALREADY_CLAIMED');
          const result = await fulfilOrder(id, tx);
          if (!result.success) throw new Error(result.error ?? 'FULFILMENT_FAILED');
          await auditPaymentVerified(tx, {
            orderId: id,
            orderNumber: existing.orderNumber,
            actorId: adminId,
            actorEmail: adminEmail,
            ipAddress,
            fromStatus: 'pending_manual_fulfilment',
            toStatus: 'completed',
            codesDelivered: result.codes?.length ?? 0,
            resumed: true,
          });
          return result;
        },
        { isolationLevel: 'Serializable' },
      )
      .catch(async (e: unknown) => {
        if (e instanceof Error && e.message === 'ALREADY_CLAIMED') {
          return null;
        }
        // Shortage again → back to pending_manual_fulfilment for another round.
        // Audit #4: this is a one-write recovery — it MUST be awaited and
        // verified before answering. If it fails, record reconciliation
        // evidence and answer 5xx; a swallowed failure here used to 200 while
        // the order state was lost with the rolled-back transaction.
        if (e instanceof Error && e.message === 'INSUFFICIENT_STOCK') {
          try {
            await prisma.order.update({
              where: { id, status: 'pending_manual_fulfilment' },
              data: {
                status: 'pending_manual_fulfilment',
                manualFulfilmentReason: 'INSUFFICIENT_STOCK',
              },
            });
          } catch (recoveryErr) {
            await recordPaymentReconciliation({
              trigger: 'admin_resume_recovery_failed',
              orderId: id,
              orderNumber: existing.orderNumber,
              paymentRef: null,
              paymentAttemptId: null,
              failureReason: 'INSUFFICIENT_STOCK (resume)',
              recoveryError:
                recoveryErr instanceof Error ? recoveryErr.message : String(recoveryErr),
            });
            return NextResponse.json(
              {
                error: 'RECONCILIATION_REQUIRED',
                message: 'บันทึกสถานะไม่สำเร็จ — ทีมงานจะตรวจสอบและดำเนินการให้เอง',
              },
              { status: 500 },
            ) as unknown as ReturnType<typeof fulfilOrder>;
          }
          return NextResponse.json({
            status: 'pending_manual_fulfilment',
            message: 'ยังส่งมอบไม่ได้ — โค้ดยังไม่พอ โปรดเติมสต๊อกเพิ่มแล้วกดส่งมอบอีกครั้ง',
          }) as unknown as ReturnType<typeof fulfilOrder>;
        }
        throw e;
      });
    if (resume === null) {
      return NextResponse.json(
        { error: 'ALREADY_CONFIRMED', status: 'completed' },
        { status: 409 },
      );
    }
    if (resume instanceof NextResponse) return resume;

    await scheduleOutboxDrain();
    return NextResponse.json({
      status: 'completed',
      resumed: true,
      codesDelivered: resume.codes?.length ?? 0,
    });
  }

  // ── The bank reference is required for a NEW settlement ────────────────
  // The slip-verify path learns the reference from the provider and stores it
  // on `PaymentAttempt.slipVerifiedRef`, whose unique index is what stops one
  // transfer confirming two orders. A hand confirmation used to write no
  // reference at all, so the same transfer could settle any number of orders
  // and the database had nothing to compare (audit 2026-11-25). The operator
  // has the slip in front of them — asking for the reference it prints is the
  // only way the manual path can meet the same constraint.
  //
  // Resuming a parked order does NOT ask again: that settlement already
  // happened (it returns above), and re-keying a reference would invite a typo
  // to change what was recorded.
  const body = (await req.json().catch(() => ({}))) as { bankRef?: unknown };
  const requestedRef = normalizeBankRef(body.bankRef);
  if (!requestedRef) {
    return NextResponse.json(
      {
        error: 'BANK_REF_REQUIRED',
        message:
          'ต้องกรอกหมายเลขอ้างอิงการโอนจากสลิปก่อนยืนยัน — ใช้รหัสเดียวกับที่ธนาคารแสดง เพื่อกันการนำสลิปเดียวไปยืนยันหลายออเดอร์',
      },
      { status: 422 },
    );
  }
  if (requestedRef.length < MANUAL_BANK_REF_MIN_LENGTH) {
    return NextResponse.json(
      {
        error: 'BANK_REF_TOO_SHORT',
        message: `หมายเลขอ้างอิงสั้นเกินไป (ต้องอย่างน้อย ${MANUAL_BANK_REF_MIN_LENGTH} ตัวอักษร)`,
      },
      { status: 422 },
    );
  }

  // Fresh confirmation path (review High): claim + coupon reservation +
  // fulfilment + attempt settlement must commit as ONE unit — separate steps
  // could leave a paid order with coupons committed and its attempt still
  // pending, recoverable only by hand. Any failure rolls everything back.
  let claimed: Awaited<ReturnType<typeof claimOrderForConfirmation>> = null;
  let codesDelivered = 0;
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // Production review HIGH-2: the admin has the customer's transfer in
        // hand — honor the charged coupon snapshot rather than strand a paid
        // order on a later coupon change.
        const claimedInTx = await claimOrderForConfirmation(id, tx, { paidExternally: true });
        if (!claimedInTx) throw new Error('NOT_PAYABLE');
        // Strict: any fulfilment failure (stock hole, lost code race)
        // rethrows and rolls the whole confirmation back.
        const fulfilment = await fulfilOrder(id, tx, { strict: true });
        if (!fulfilment.success) throw new Error(fulfilment.error ?? 'FULFILMENT_FAILED');
        // Settle the attempt with the transfer's reference inside the same
        // unit — a completed order never keeps a pending attempt, and the
        // unique `slipVerifiedRef` refuses a reference another order holds.
        const settlement = await settleManualPayment(tx, {
          orderId: id,
          amountThb: Number(claimedInTx.totalAmountThb ?? existing.totalAmountThb ?? 0),
          bankRef: requestedRef,
          verifiedBy: `admin:${adminId}`,
        });
        // Thrown deliberately: a refusal must roll back the claim, the coupon
        // reservation and the fulfilment, not answer around them.
        if (!settlement.ok) throw new Error(settlement.reason);
        await auditPaymentVerified(tx, {
          orderId: id,
          orderNumber: claimedInTx.orderNumber,
          actorId: adminId,
          actorEmail: adminEmail,
          ipAddress,
          fromStatus: 'pending_payment',
          toStatus: 'completed',
          codesDelivered: fulfilment.codes?.length ?? 0,
          resumed: false,
        });
        return { claimed: claimedInTx, codes: fulfilment.codes?.length ?? 0 };
      },
      { isolationLevel: 'Serializable' },
    );
    claimed = result.claimed;
    codesDelivered = result.codes;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // One transfer, one order. Answer without naming the order that holds the
    // reference: the operator can open the slip and check, and a response that
    // identified somebody else's order would leak it to whoever has the ref.
    if (msg === 'BANK_REF_ALREADY_USED' || isSlipRefCollision(e)) {
      return NextResponse.json(
        {
          error: 'BANK_REF_ALREADY_USED',
          message:
            'หมายเลขอ้างอิงนี้ถูกใช้ยืนยันคำสั่งซื้ออื่นไปแล้ว — ตรวจสลิปอีกครั้งก่อนยืนยัน ยอดนี้ยังไม่ถูกตัดสถานะ',
        },
        { status: 409 },
      );
    }
    if (msg === 'NOT_PAYABLE') {
      if (existing.status === 'completed') {
        return NextResponse.json(
          { error: 'ALREADY_CONFIRMED', status: existing.status },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: 'NOT_PAYABLE', status: existing.status }, { status: 409 });
    }
    // Coupon guards (review Medium): losing a limit race inside the claim
    // now rolls back the WHOLE confirmation — nothing is half-committed.
    if (
      msg === 'COUPON_USAGE_LIMIT' ||
      msg === 'COUPON_PER_CUSTOMER_LIMIT' ||
      msg === 'COUPON_NO_LONGER_VALID'
    ) {
      return NextResponse.json(
        { error: msg, message: 'โค้ดส่วนลดนี้ใช้ไม่ได้อีกต่อไป — ยังไม่มีการตัดสถานะใด ๆ' },
        { status: 409 },
      );
    }
    // Shortage: the transaction rolled back cleanly (order still
    // pending_payment, coupon un-counted). Commit the recovery unit:
    // re-claim (counts the coupon once), settle the attempt, park the order
    // for restock-and-resume — same shape as the slip-verify recovery.
    // Audit #4: the recovery is awaited and its outcome VERIFIED before the
    // 200; a failure records reconciliation evidence and answers 5xx.
    if (msg === 'INSUFFICIENT_STOCK') {
      try {
        await prisma.$transaction(
          async (tx) => {
            const recl = await claimOrderForConfirmation(id, tx);
            if (!recl) throw new Error('ALREADY_CLAIMED');
            // The money IS recorded here even though delivery is deferred, so
            // the reference has to be recorded with it — otherwise a parked
            // order is a settled transfer the unique index cannot see.
            const settlement = await settleManualPayment(tx, {
              orderId: id,
              amountThb: Number(recl.totalAmountThb ?? existing.totalAmountThb ?? 0),
              bankRef: requestedRef,
              verifiedBy: `admin:${adminId}`,
            });
            if (!settlement.ok) throw new Error(settlement.reason);
            await tx.order.update({
              where: { id },
              data: {
                status: 'pending_manual_fulfilment',
                manualFulfilmentReason: 'INSUFFICIENT_STOCK',
              },
            });
            // The money state DID move here (coupon counted, attempt
            // settled) even though nothing was delivered — that deferred
            // outcome needs its own attributable row.
            await auditPaymentVerified(tx, {
              orderId: id,
              orderNumber: existing.orderNumber,
              actorId: adminId,
              actorEmail: adminEmail,
              ipAddress,
              fromStatus: 'pending_payment',
              toStatus: 'pending_manual_fulfilment',
              codesDelivered: 0,
              resumed: false,
              deferredForStock: true,
            });
          },
          { isolationLevel: 'Serializable' },
        );
      } catch (recoveryErr) {
        const recMsg = recoveryErr instanceof Error ? recoveryErr.message : String(recoveryErr);
        // The reference was free at the pre-check and taken by the time the
        // parking transaction ran. Nothing committed, so this is a refusal, not
        // an unreconciled payment: answer it as one.
        if (recMsg === 'BANK_REF_ALREADY_USED' || isSlipRefCollision(recoveryErr)) {
          return NextResponse.json(
            {
              error: 'BANK_REF_ALREADY_USED',
              message:
                'หมายเลขอ้างอิงนี้ถูกใช้ยืนยันคำสั่งซื้ออื่นไปแล้ว — ยอดนี้ยังไม่ถูกตัดสถานะ',
            },
            { status: 409 },
          );
        }
        if (recMsg === 'ALREADY_CLAIMED') {
          const cur = await prisma.order.findUnique({
            where: { id },
            select: { status: true },
          });
          if (cur && cur.status === 'completed') {
            // A racer finished the real fulfilment — nothing to recover.
            return NextResponse.json(
              { error: 'ALREADY_CONFIRMED', status: 'completed' },
              { status: 409 },
            );
          }
          if (cur && cur.status === 'pending_manual_fulfilment') {
            // A racer parked it for restock-and-resume — recovery succeeded,
            // just not by us.
            return NextResponse.json({
              status: 'pending_manual_fulfilment',
              message: 'ชำระเงินยืนยันแล้ว แต่โค้ดไม่พอ — โปรดเติมสต๊อกแล้วกดส่งมอบอีกครั้ง',
            });
          }
        }
        await recordPaymentReconciliation({
          trigger: 'admin_verify_recovery_failed',
          orderId: id,
          orderNumber: existing.orderNumber,
          paymentRef: null,
          paymentAttemptId: null,
          failureReason: 'INSUFFICIENT_STOCK',
          recoveryError: recMsg,
        });
        return NextResponse.json(
          {
            error: 'RECONCILIATION_REQUIRED',
            message: 'บันทึกสถานะไม่สำเร็จ — ทีมงานจะตรวจสอบและดำเนินการให้เอง',
          },
          { status: 500 },
        );
      }
      return NextResponse.json(
        {
          status: 'pending_manual_fulfilment',
          message: 'ชำระเงินยืนยันแล้ว แต่โค้ดไม่พอ — โปรดเติมสต๊อกแล้วกดส่งมอบอีกครั้ง',
        },
        { status: 200 },
      );
    }
    // Audit #4: an unexpected failure rolled the whole confirmation back —
    // the slip/transfer is unrecorded in order state (nothing auto-retries
    // an admin action). Leave reconciliation evidence, then answer honestly.
    await recordPaymentReconciliation({
      trigger: 'admin_verify_recovery_failed',
      orderId: id,
      orderNumber: existing.orderNumber,
      paymentRef: null,
      paymentAttemptId: null,
      failureReason: msg,
      recoveryError: 'no_recovery_attempted',
    });
    console.error('[verify-payment] confirmation transaction failed:', msg);
    return NextResponse.json({ error: 'FULFILMENT_FAILED' }, { status: 500 });
  }

  // Audit #2: delivery email row committed with the fulfilment — schedule
  // the drain before the notifications.
  await scheduleOutboxDrain();

  // Notifications (fire-and-forget).
  void notifyPaymentConfirmed({
    orderNumber: claimed.orderNumber,
    totalThb: Number(claimed.totalAmountThb),
    customerEmail: claimed.customerEmail,
  });

  const variantIds = [...new Set(claimed.items.map((i: { variantId: string }) => i.variantId))];
  // Post-fulfilment stock policy lives in notifyStockAlertsForVariants
  // (threshold → query → out/low, never throws) — one owner, and a Discord
  // concern can never turn a committed payment into a 5xx: after commit the
  // only awaits left are scheduleOutboxDrain (never throws) and this helper.
  await notifyStockAlertsForVariants(
    variantIds.filter((v): v is string => v !== null),
  );

  return NextResponse.json({
    status: 'completed',
    codesDelivered,
  });
}
