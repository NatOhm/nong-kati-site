import { NextRequest, NextResponse } from 'next/server';

import { getCustomerFromToken } from '@/api/customerAuth';
import { prisma } from '@/lib/db';
import { decodeDataUrl } from '@/lib/imageStore';
import { mintSlipStorageKey, slipImageRoute } from '@/lib/slipSecurity';
import { sniffSlipMime, writeSlip } from '@/lib/slipStore';
import { roundThb, incrementWalletBalance } from '@/lib/walletCredit';
import { getManualTransferInfo } from '@/lib/data';
import { isSlipAutoVerifyEnabled, verifySlipImage } from '@/lib/payment/slipVerifyFlow';
import { slipTimeProblem } from '@/lib/payment/slipTimestamp';
import { claimVerifiedSlip } from '@/lib/payment/verifiedSlipClaim';
import { writeAuditLog } from '@/lib/auditLog';
import { notifyTopUp } from '@/lib/notify';
import { sendEmail } from '@/lib/email/resend';
import { creditAdjustmentTemplate } from '@/lib/email/templates';

export const dynamic = 'force-dynamic';

const COOKIE = 'nk_session';
const MAX_SLIP_BYTES = 5 * 1024 * 1024;
const MIN_TOPUP_THB = 20;
const MAX_TOPUP_THB = 100_000;
/** Guard against ledger spam from a stuck client — not a business limit. */
const MAX_PENDING_PER_CUSTOMER = 3;

/** Thai copy for an automatic verification that could NOT credit. */
const AUTO_REVIEW_MESSAGE: Record<string, string> = {
  AMOUNT_MISMATCH: 'ยอดโอนในสลิปไม่ตรงกับยอดเติมเงิน — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  RECEIVER_MISMATCH: 'บัญชีผู้รับในสลิปไม่ตรงกับร้าน — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  RECEIVER_MISSING: 'ธนาคารไม่ได้ระบุบัญชีผู้รับ — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  RECEIVER_UNPROVEN: 'ยืนยันบัญชีผู้รับได้ไม่เต็มร้อย — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  SLIP_DUPLICATE: 'สลิปนี้เคยถูกใช้ไปแล้ว — ส่งเรื่องให้แอดมินตรวจสอบ',
  RECEIVER_UNCONFIGURED: 'ร้านยังไม่ได้ตั้งบัญชีรับเงิน — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  INVALID_SLIP: 'ตรวจสลิปไม่ผ่าน — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  SLIP_DELAYED: 'ธนาคารยังไม่พบสลิป (อาจใช้เวลา 2–3 นาที) — แอดมินจะตรวจสอบให้',
  SLIP_STALE: 'เวลาบนสลิปเก่าเกินช่วงที่ระบบยอมรับ — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
  SLIP_TIME_FUTURE: 'เวลาบนสลิปผิดปกติ (ล่วงหน้า) — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
};

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  const msg = e instanceof Error ? e.message : String(e);
  return code === 'P2002' || msg.includes('Duplicate entry') || msg.includes('Unique constraint');
}

/**
 * POST /api/v1/wallet/topups — ขอเติมเงินผ่านการโอนเข้าบัญชีร้าน.
 *
 * The slip is stored privately and a `pending` TopUpLog is created first (the
 * durable record exists whatever the provider answers). When automatic
 * verification is configured, the SAME hardened stack used for order payments
 * (verifySlipImage: provider fallback, amount re-check, receiver policy) decides
 * whether the wallet can be credited immediately.
 *
 * Money invariants:
 *  - Credit + ledger status + global VerifiedSlipClaim happen in ONE
 *    transaction. The conditional `status: 'pending'` update is the CAS, so a
 *    manual approval racing the automatic path credits exactly once.
 *  - VerifiedSlipClaim is shared with order payments, so one bank reference
 *    cannot fund an order AND a top-up (or two top-ups) even concurrently.
 *  - A verification failure never credits; the row stays pending for a human.
 *  - Manual approval cannot bypass duplicate protection: this route marks a
 *    replay `failureReason = DUPLICATE_REF:<ref>` and the admin route refuses
 *    to approve that row.
 *
 * Body: multipart { amountThb, slip: File, note?: string }.
 * The slip is mandatory: no slip means no top-up request is created.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = req.cookies.get(COOKIE)?.value;
  const session = token ? await getCustomerFromToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  let amountRaw = '';
  let note = '';
  let slipDataUrl: string | null = null;
  let slipBytes: Buffer | null = null;
  try {
    const form = await req.formData();
    amountRaw = String(form.get('amountThb') ?? '').trim();
    note = String(form.get('note') ?? '').trim();
    const file = form.get('slip');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'SLIP_REQUIRED' }, { status: 400 });
    }
    {
      if (file.size > MAX_SLIP_BYTES) {
        return NextResponse.json({ error: 'FILE_TOO_LARGE' }, { status: 413 });
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        return NextResponse.json({ error: 'UNSUPPORTED_TYPE' }, { status: 415 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const jpg = buf[0] === 0xff && buf[1] === 0xd8;
      const webp =
        buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
        buf.subarray(8, 12).toString('latin1') === 'WEBP';
      const declaredPng = file.type === 'image/png';
      const declaredWebp = file.type === 'image/webp';
      if (!((declaredPng && png) || (!declaredPng && !declaredWebp && jpg) || (declaredWebp && webp))) {
        return NextResponse.json({ error: 'CONTENT_MISMATCH' }, { status: 400 });
      }
      slipBytes = buf;
      slipDataUrl = `data:${file.type};base64,${buf.toString('base64')}`;
    }
  } catch {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  const amount = roundThb(Number(amountRaw));
  if (!Number.isFinite(amount) || amount < MIN_TOPUP_THB) {
    return NextResponse.json({ error: 'AMOUNT_TOO_SMALL' }, { status: 400 });
  }
  if (amount > MAX_TOPUP_THB) {
    return NextResponse.json({ error: 'AMOUNT_TOO_LARGE' }, { status: 400 });
  }

  const pending = await prisma.topUpLog.count({
    where: { customerId: session.id, status: 'pending' },
  });
  if (pending >= MAX_PENDING_PER_CUSTOMER) {
    return NextResponse.json({ error: 'TOO_MANY_PENDING' }, { status: 409 });
  }

  // Every request gets its own private key, so a re-upload never replaces
  // earlier evidence.
  let reference: string | null = null;
  if (slipDataUrl && slipBytes) {
    const decoded = decodeDataUrl(slipDataUrl);
    if (decoded) {
      const key = mintSlipStorageKey();
      await writeSlip(key, decoded.bytes);
      reference = slipImageRoute(key);
    }
  }
  if (note) {
    // The reference column is the only free-text slot on the ledger row; keep
    // the slip route first so the admin screen can still detect it.
    reference = reference ? `${reference}|${note.slice(0, 120)}` : note.slice(0, 190);
  }

  const log = await prisma.topUpLog.create({
    data: {
      customerId: session.id,
      amountThb: amount,
      method: 'bank_transfer',
      reference,
      status: 'pending',
    },
    select: { id: true, amountThb: true, status: true, createdAt: true },
  });

  const pendingResponse = (message: string, state: 'manual_review' | 'duplicate' = 'manual_review') =>
    NextResponse.json(
      {
        success: true,
        credited: false,
        state,
        topup: {
          id: log.id,
          amountThb: Number(log.amountThb),
          status: 'pending',
          hasSlip: Boolean(slipDataUrl),
          createdAt: log.createdAt.toISOString(),
        },
        message,
      },
      { status: 201 },
    );

  const manualInfo = await getManualTransferInfo();

  // Automatic credit is DISABLED by default (Settings → โอนเงินแมนนวล →
  // autoTopupEnabled). Until an operator turns it on after a controlled live
  // slip check, every upload parks in the manual queue exactly as before —
  // unproven automatic credit is never exposed to all customers by a deploy.
  if (!slipBytes || !isSlipAutoVerifyEnabled() || manualInfo.autoTopupEnabled !== true) {
    return pendingResponse('ส่งคำขอเติมเงินแล้ว — แอดมินจะตรวจสอบและเพิ่มเครดิตให้ภายใน 2 ชั่วโมง');
  }
  const result = await verifySlipImage({
    imageBase64: slipBytes.toString('base64'),
    imageMime: sniffSlipMime(slipBytes),
    expectedAmountThb: amount,
    storeAccountNumber: manualInfo.accountNumber,
    // receiverIsProven needs the HOLDER NAME, not only the digits: a mask that
    // fits cannot prove the account. If the shop has not configured
    // manual-transfer.accountName, genuine slips park as RECEIVER_UNPROVEN —
    // that is a configuration task, never a reason to skip the check.
    storeAccountName: manualInfo.accountName,
  });

  if (!result.ok) {
    await prisma.topUpLog
      .update({
        where: { id: log.id },
        data: {
          failureReason: result.code,
          ...(result.receiverAccount ? { slipReceiverAccount: result.receiverAccount } : {}),
        },
      })
      .catch(() => {});
    return pendingResponse(
      AUTO_REVIEW_MESSAGE[result.code] ??
        'ตรวจสลิปอัตโนมัติไม่สำเร็จ — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
    );
  }

  // A timestamp we could read but that is impossible parks the slip. An absent
  // or unparseable one is not a verdict (see slipTimestamp.ts).
  const timeProblem = slipTimeProblem(result.raw);
  if (timeProblem) {
    await prisma.topUpLog
      .update({ where: { id: log.id }, data: { failureReason: timeProblem } })
      .catch(() => {});
    return pendingResponse(
      AUTO_REVIEW_MESSAGE[timeProblem] ?? 'เวลาบนสลิปผิดปกติ — ส่งเรื่องให้แอดมินตรวจสอบแล้ว',
    );
  }

  // Record the provider's evidence BEFORE moving money: if the credit
  // transaction fails (or an admin races it), the reference is still on the
  // row, so a later manual approval can enforce the SAME global claim instead
  // of approving a slip with no identity. The unique index here also refuses a
  // reference another top-up already recorded.
  try {
    await prisma.topUpLog.update({
      where: { id: log.id },
      data: {
        slipVerifiedRef: result.ref,
        slipVerifiedAt: new Date(),
        slipReceiverAccount: result.receiverAccount,
        slipVerifiedBy: result.verifiedBy,
      },
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      await prisma.topUpLog
        .update({
          where: { id: log.id },
          data: { failureReason: `DUPLICATE_REF:${result.ref}` },
        })
        .catch(() => {});
      return pendingResponse(
        'สลิปนี้ถูกใช้เติมเงิน/ชำระเงินไปแล้ว — ส่งเรื่องให้แอดมินตรวจสอบ',
        'duplicate',
      );
    }
    console.error('[topup] could not record slip evidence:', e instanceof Error ? e.message : e);
    return pendingResponse('ตรวจสลิปผ่านแต่บันทึกหลักฐานไม่สำเร็จ — แอดมินจะตรวจสอบให้');
  }

  try {
    const balanceThb = await prisma.$transaction(
      async (tx) => {
        // Cross-workflow replay protection. Throws before any money moves.
        const claim = await claimVerifiedSlip(tx, {
          ref: result.ref,
          workflow: 'topup',
          refId: log.id,
          amountThb: amount,
        });
        if (!claim.ok) throw new Error('DUPLICATE_REF');

        const moved = await tx.topUpLog.updateMany({
          where: { id: log.id, status: 'pending' },
          data: {
            status: 'completed',
            slipVerifiedRef: result.ref,
            slipVerifiedAt: new Date(),
            slipReceiverAccount: result.receiverAccount,
            slipVerifiedBy: result.verifiedBy,
          },
        });
        // Lost the race to a human approval: that path already credited.
        if (moved.count !== 1) throw new Error('ALREADY_REVIEWED');

        const balance = await incrementWalletBalance(tx, session.id, amount);

        await writeAuditLog({
          actorType: 'system',
          actorId: 'auto-slip',
          actorEmail: '',
          action: 'customer_topup_auto_approved',
          tableName: 'TopUpLog',
          recordId: log.id,
          diff: { before: { status: 'pending' }, after: { status: 'completed' } },
          metadata: {
            customerId: session.id,
            amountThb: amount,
            slipRef: result.ref,
            verifiedBy: result.verifiedBy,
          },
          tx,
        });
        return balance;
      },
      { isolationLevel: 'Serializable' },
    );

    // After commit — a Discord or email outage must never undo a credit.
    void notifyTopUp({
      customerEmail: session.email,
      amountThb: amount,
      balanceAfterThb: balanceThb,
    });
    let emailed = false;
    try {
      const template = creditAdjustmentTemplate({
        amountThb: amount,
        balanceThb,
        note: 'เติมเครดิตอัตโนมัติจากสลิปโอนเงิน',
      });
      const sent = await sendEmail({
        to: session.email,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
      emailed = sent.success;
      if (!sent.success) console.error('[topup] credit email not sent:', sent.error);
    } catch (err) {
      console.error('[topup] credit email threw:', err instanceof Error ? err.message : err);
    }

    return NextResponse.json(
      {
        success: true,
        credited: true,
        state: 'credited',
        emailed,
        topup: {
          id: log.id,
          amountThb: amount,
          status: 'completed',
          hasSlip: true,
          createdAt: log.createdAt.toISOString(),
        },
        balanceThb,
        message: 'ตรวจสลิปอัตโนมัติสำเร็จ — เพิ่มเครดิตเข้ากระเป๋าแล้ว',
      },
      { status: 201 },
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : 'AUTO_CREDIT_FAILED';
    if (code === 'DUPLICATE_REF') {
      // Record the refused reference so manual approval cannot bypass the
      // claim (the admin route refuses DUPLICATE_REF rows).
      await prisma.topUpLog
        .update({
          where: { id: log.id },
          data: {
            failureReason: `DUPLICATE_REF:${result.ref}`,
            slipReceiverAccount: result.receiverAccount,
          },
        })
        .catch(() => {});
      return pendingResponse(
        'สลิปนี้ถูกใช้เติมเงิน/ชำระเงินไปแล้ว — ส่งเรื่องให้แอดมินตรวจสอบ',
        'duplicate',
      );
    }
    if (code === 'ALREADY_REVIEWED') {
      return pendingResponse('รายการนี้ได้รับการตรวจสอบไปแล้ว');
    }
    console.error('[topup] automatic credit failed:', code);
    return pendingResponse('ตรวจสลิปผ่านแต่บันทึกเครดิตไม่สำเร็จ — แอดมินจะตรวจสอบให้');
  }
}
