import { NextRequest, NextResponse } from 'next/server';

import { invalidateSecurityPolicyCache } from '@/api/adminAuth';
import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { writeAuditLog } from '@/lib/auditLog';
import { emailSender, isEmailDeliveryConfigured } from '@/lib/email/config';
import { getPaymentCapability } from '@/lib/payment/capability';
import { storeReceiverDigits } from '@/lib/payment/receiverPolicy';
import { isSlipAutoVerifyEnabled } from '@/lib/payment/slipVerifyFlow';

export const dynamic = 'force-dynamic';

/** Placeholder written into the audit diff in place of a real setting value. */
const REDACTED = '(redacted)';

const VALID_KEYS = new Set([
  'appearance',
  'store-info',
  'notifications',
  'manual-transfer',
  'payment-gateway',
  'email',
  'security',
]);

/**
 * Read-only truth for the email screen: the sender the mailer ACTUALLY uses
 * and whether delivery is wired at all. The transport config lives in the
 * environment (Infisical → server.js), so this is displayed, never edited —
 * the dashboard used to offer a `fromEmail` field that nothing read back
 * (audit finding 2, 2026-10-31).
 */
function emailLiveFields(): Record<string, unknown> {
  return { liveSender: emailSender(), emailConfigured: isEmailDeliveryConfigured() };
}

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * GET /api/v1/admin/settings/[key] — read a settings group (settings:read).
 * Groups: appearance (accent color + animation speed), store-info.
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ key: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'settings:read');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { key } = await ctx.params;
  if (!VALID_KEYS.has(key)) return NextResponse.json({ error: 'UNKNOWN_KEY' }, { status: 404 });

  // Payment settings screen reports effective readiness from the same runtime
  // sources checkout/order creation read. The legacy stored gateway values
  // are not returned as editable state because no runtime code reads them.
  if (key === 'payment-gateway') {
    return NextResponse.json(await getPaymentCapability(), { status: 200 });
  }

  const row = await prisma.siteSetting.findUnique({ where: { key } });
  if (!row) {
    return NextResponse.json(
      key === 'notifications'
        ? { discordConfigured: Boolean(process.env['NK_DISCORD_WEBHOOK_URL']) }
        : key === 'email'
          ? emailLiveFields()
          : {},
      { status: 200 },
    );
  }
  try {
    const value = JSON.parse(row.value) as Record<string, unknown>;
    if (key === 'notifications') {
      const { discordWebhookUrl: _discarded, ...safeSettings } = value;
      return NextResponse.json({
        ...safeSettings,
        discordConfigured: Boolean(process.env['NK_DISCORD_WEBHOOK_URL']),
      }, { status: 200 });
    }
    if (key === 'email') return NextResponse.json({ ...value, ...emailLiveFields() }, { status: 200 });
    return NextResponse.json(value, { status: 200 });
  } catch {
    return NextResponse.json(key === 'email' ? emailLiveFields() : {}, { status: 200 });
  }
}

/**
 * PUT /api/v1/admin/settings/[key] — save a settings group (settings:write).
 * Body is a JSON object; unknown fields are dropped per group schema.
 */
export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ key: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'settings:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { key } = await ctx.params;
  if (!VALID_KEYS.has(key)) return NextResponse.json({ error: 'UNKNOWN_KEY' }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'INVALID_BODY' }, { status: 400 });
  }
  const b = body as Record<string, unknown>;

  // Merge with the current value so partial saves don't wipe other fields.
  const current = await prisma.siteSetting.findUnique({ where: { key } });
  let currentObj: Record<string, unknown> = {};
  if (current) {
    try {
      const parsed: unknown = JSON.parse(current.value);
      if (typeof parsed === 'object' && parsed !== null)
        currentObj = parsed as Record<string, unknown>;
    } catch {
      // stale/corrupt row — start fresh
    }
  }

  let next: Record<string, unknown>;
  if (key === 'appearance') {
    // Explicit null clears the accent (back to default peach); omitted keeps it.
    const accent =
      b['accent'] === null
        ? null
        : typeof b['accent'] === 'string'
          ? b['accent']
          : currentObj['accent'];
    if (typeof accent === 'string' && !/^#[0-9a-fA-F]{6}$/.test(accent)) {
      return NextResponse.json({ error: 'INVALID_ACCENT' }, { status: 400 });
    }
    const speed = typeof b['speed'] === 'string' ? b['speed'] : currentObj['speed'];
    if (typeof speed === 'string' && !['slow', 'normal', 'fast', 'off'].includes(speed)) {
      return NextResponse.json({ error: 'INVALID_SPEED' }, { status: 400 });
    }
    // Mascot image (client ask: ปลี่ยนมาสคอตจากหน้าแอดมินได้). Only paths
    // produced by /api/v1/admin/upload are accepted; explicit null restores
    // the built-in hamster.
    const mascotUrl =
      b['mascotUrl'] === null
        ? null
        : typeof b['mascotUrl'] === 'string'
          ? b['mascotUrl']
          : currentObj['mascotUrl'];
    if (typeof mascotUrl === 'string' && !/^\/api\/v1\/images\/[0-9a-z-]+$/i.test(mascotUrl)) {
      return NextResponse.json({ error: 'INVALID_MASCOT_URL' }, { status: 400 });
    }
    next = {};
    if (accent !== undefined) next['accent'] = accent ?? null;
    if (speed !== undefined) next['speed'] = speed;
    if (mascotUrl !== undefined) next['mascotUrl'] = mascotUrl ?? null;
  } else if (key === 'notifications') {
    // The webhook is an environment secret, never a setting or API value.
    // Saving this group also drops any legacy webhook value from SiteSetting.
    next = {};
    if (b['lowStockThreshold'] !== undefined) {
      const t = Number(b['lowStockThreshold']);
      if (!Number.isInteger(t) || t < 0 || t > 1000) {
        return NextResponse.json({ error: 'INVALID_THRESHOLD' }, { status: 400 });
      }
      next['lowStockThreshold'] = t;
    }
  } else if (key === 'payment-gateway') {
    // PromptPay / Omise channel toggles and public identifiers. The Omise
    // secret is intentionally NOT part of this group: the database stores a
    // single string (the exact env var name to read at runtime), so the real
    // credential never reaches the DB and GET never echoes it back.
    next = {};
    if (typeof b['promptpayEnabled'] === 'boolean')
      next['promptpayEnabled'] = b['promptpayEnabled'];
    if (b['promptpayId'] === null) {
      next['promptpayId'] = null;
    } else if (typeof b['promptpayId'] === 'string') {
      const v = (b['promptpayId'] as string).replace(/[\s-]/g, '');
      if (v !== '' && !/^[0-9]{13}$/.test(v)) {
        return NextResponse.json({ error: 'INVALID_PROMPTPAY_ID' }, { status: 400 });
      }
      next['promptpayId'] = v === '' ? null : v;
    }
    if (typeof b['cardEnabled'] === 'boolean') next['cardEnabled'] = b['cardEnabled'];
    if (b['omisePublicKey'] === null) {
      next['omisePublicKey'] = null;
    } else if (typeof b['omisePublicKey'] === 'string') {
      const v = (b['omisePublicKey'] as string).trim();
      if (v !== '' && !/^pkey_(test|live)_[A-Za-z0-9]+$/.test(v)) {
        return NextResponse.json({ error: 'INVALID_OMISE_PUBLIC_KEY' }, { status: 400 });
      }
      next['omisePublicKey'] = v === '' ? null : v;
    }
    if (typeof b['omiseSecretKeyEnv'] === 'string') {
      // The Omise secret lives only in the deployment env; the DB stores the
      // NAME of the variable so ops can point it at a new key without code.
      const v = (b['omiseSecretKeyEnv'] as string).trim();
      if (!/^[A-Z][A-Z0-9_]{2,63}$/.test(v)) {
        return NextResponse.json({ error: 'INVALID_ENV_VAR_NAME' }, { status: 400 });
      }
      next['omiseSecretKeyEnv'] = v;
    }
  } else if (key === 'manual-transfer') {
    // Manual transfer instructions shown in checkout while the real Omise
    // gateway is not implemented (review High #2). Null clears a field.
    // qrImageUrl: optional STATIC bank-QR image (client ask 2026-09-27) —
    // only paths produced by /api/v1/admin/upload are accepted (same rule
    // as the mascot), so the setting can never point at an external/
    // attacker-controlled image.
    next = {};
    if (typeof b['enabled'] === 'boolean') next['enabled'] = b['enabled'];
    // Auto-credit is opt-in and defaults to FALSE (absent = disabled) — see
    // getManualTransferInfo(). Only an explicit true turns it on.
    if (typeof b['autoTopupEnabled'] === 'boolean') {
      next['autoTopupEnabled'] = b['autoTopupEnabled'];
    }
    if (b['accountType'] === 'promptpay' || b['accountType'] === 'bank') {
      next['accountType'] = b['accountType'];
    }
    if (b['qrImageUrl'] === null) {
      next['qrImageUrl'] = null;
    } else if (typeof b['qrImageUrl'] === 'string') {
      const v = (b['qrImageUrl'] as string).trim();
      if (v !== '' && !/^\/api\/v1\/images\/[0-9a-z-]+$/i.test(v)) {
        return NextResponse.json({ error: 'INVALID_QR_IMAGE_URL' }, { status: 400 });
      }
      next['qrImageUrl'] = v === '' ? null : v;
    }
    for (const field of ['accountName', 'bankName'] as const) {
      if (b[field] === null) {
        next[field] = null;
      } else if (typeof b[field] === 'string') {
        const v = (b[field] as string).trim().slice(0, 120);
        next[field] = v === '' ? null : v;
      }
    }
    if (b['accountNumber'] === null) {
      next['accountNumber'] = null;
    } else if (typeof b['accountNumber'] === 'string') {
      const v = (b['accountNumber'] as string).trim();
      if (v !== '' && !/^[0-9][0-9 \-]{5,29}$/.test(v)) {
        return NextResponse.json({ error: 'INVALID_ACCOUNT_NUMBER' }, { status: 400 });
      }
      next['accountNumber'] = v === '' ? null : v;
    }
    // Automatic credit needs the provider AND a provable receiving account.
    // Refuse to turn it on otherwise so the store cannot promise instant
    // credit that every slip would fail into manual review.
    const mergedManual = { ...currentObj, ...next };
    if (mergedManual['autoTopupEnabled'] === true) {
      if (!isSlipAutoVerifyEnabled()) {
        return NextResponse.json({ error: 'SLIP_VERIFIER_NOT_READY' }, { status: 400 });
      }
      const digits = storeReceiverDigits(
        typeof mergedManual['accountNumber'] === 'string' ? mergedManual['accountNumber'] : null,
      );
      const holder =
        typeof mergedManual['accountName'] === 'string' ? mergedManual['accountName'].trim() : '';
      if (digits === '' || holder === '') {
        return NextResponse.json({ error: 'AUTO_TOPUP_READINESS_REQUIRED' }, { status: 400 });
      }
    }
  } else if (key === 'email') {
    // Only the template toggles live here. The transport (sender + API key)
    // comes from the environment via '@/lib/email/config', and the SMTP fields
    // went with the dead probe (ported 2026-11-17): nothing in this app ever
    // sent over SMTP, so persisting them only made the screen lie.
    next = {};
    // fromName / fromEmail are NOT accepted: the sender comes from
    // NK_RESEND_FROM_EMAIL via '@/lib/email/config'. Persisting a second
    // copy here is what made an admin's "saved" edit invisible on the wire
    // (audit finding 2, 2026-10-31). The screen shows the live value instead.
    if (typeof b['emailTemplates'] === 'object' && b['emailTemplates'] !== null) {
      // Toggle map for the fixed template set — only known keys survive.
      const t = b['emailTemplates'] as Record<string, unknown>;
      const templates: Record<string, boolean> = {};
      for (const k of ['order_confirm', 'code_delivery', 'low_stock', 'invoice'] as const) {
        if (typeof t[k] === 'boolean') templates[k] = t[k];
      }
      next['emailTemplates'] = templates;
    }
  } else if (key === 'security') {
    // These values are ENFORCED by the runtime, not decorative: login
    // lockout (src/api/adminAuth.ts) and the password policy
    // (change-password / self-service paths) read this group on every use.
    next = {};
    if (b['lockoutMaxAttempts'] !== undefined) {
      const v = Number(b['lockoutMaxAttempts']);
      if (!Number.isInteger(v) || v < 3 || v > 10) {
        return NextResponse.json({ error: 'INVALID_LOCKOUT_ATTEMPTS' }, { status: 400 });
      }
      next['lockoutMaxAttempts'] = v;
    }
    if (b['lockoutMinutes'] !== undefined) {
      const v = Number(b['lockoutMinutes']);
      if (!Number.isInteger(v) || v < 5 || v > 1440) {
        return NextResponse.json({ error: 'INVALID_LOCKOUT_MINUTES' }, { status: 400 });
      }
      next['lockoutMinutes'] = v;
    }
    if (b['passwordMinLength'] !== undefined) {
      const v = Number(b['passwordMinLength']);
      if (!Number.isInteger(v) || v < 8 || v > 64) {
        return NextResponse.json({ error: 'INVALID_PASSWORD_MIN_LENGTH' }, { status: 400 });
      }
      next['passwordMinLength'] = v;
    }
    for (const rule of [
      'pwRequireUpper',
      'pwRequireLower',
      'pwRequireDigit',
      'pwRequireSpecial',
    ] as const) {
      if (typeof b[rule] === 'boolean') next[rule] = b[rule];
    }
  } else {
    // store-info: whitelist string fields.
    next = {};
    if (typeof b['lineUrl'] === 'string' && b['lineUrl'].trim() !== '') {
      try {
        const url = new URL(b['lineUrl'].trim());
        const host = url.hostname.toLowerCase();
        const lineOfficialHost = host === 'lin.ee' || host === 'line.me' || host.endsWith('.line.me');
        if (url.protocol !== 'https:' || !lineOfficialHost) {
          return NextResponse.json({ error: 'INVALID_LINE_URL' }, { status: 400 });
        }
      } catch {
        return NextResponse.json({ error: 'INVALID_LINE_URL' }, { status: 400 });
      }
    }
    for (const field of ['name', 'description', 'email', 'phone', 'line', 'lineUrl', 'facebook'] as const) {
      if (typeof b[field] === 'string') next[field] = (b[field] as string).trim();
    }
  }

  const value = JSON.stringify({ ...currentObj, ...next });
  // Setting + audit in ONE transaction. The security group here changes the
  // runtime password policy, so "who turned off pwRequireUpper" has to be as
  // durable as the change itself — an audit written after a successful write
  // can be lost exactly when it matters most.
  await prisma.$transaction(async (tx) => {
    await tx.siteSetting.upsert({
      where: { key },
      update: { value, updatedBy: check.payload?.sub ?? null },
      create: { key, value, updatedBy: check.payload?.sub ?? null },
    });
    const actor = check.payload;
    await writeAuditLog({
      actorType: 'admin',
      actorId: actor?.sub ?? 'unknown',
      actorEmail: actor?.email ?? 'unknown',
      action: 'settings.update',
      tableName: 'SiteSetting',
      recordId: key,
      // Redacted on purpose: the security group carries policy only, but other
      // groups can hold the bank QR image and SMTP details. Diff the changed
      // keys with their values withheld so the trail records what moved
      // without copying secrets into an append-only log.
      diff: {
        before: Object.fromEntries(Object.keys(currentObj).map((k) => [k, REDACTED])),
        after: Object.fromEntries(
          Object.keys({ ...currentObj, ...next }).map((k) => [k, REDACTED]),
        ),
      },
      ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      metadata: { key, changedKeys: Object.keys(next) },
      tx,
    });
  });

  // The security group is enforced at runtime — drop the 30s policy cache so
  // the new values bite on the next login/password change.
  if (key === 'security') invalidateSecurityPolicyCache();

  return NextResponse.json(JSON.parse(value), { status: 200 });
}
