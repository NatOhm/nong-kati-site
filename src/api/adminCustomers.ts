/**
 * Admin Customers API — 07-api.md §23.
 * Prisma-backed customer lookup, account actions, and price-tier management
 * (ราคาสมาชิก/ตัวแทนจำหน่าย: customer.tier = retail | member | dealer).
 * SERVER-ONLY: imports Prisma — client pages go through /api/v1/admin/*.
 */
import { createHash } from 'node:crypto';

import { prisma } from '@/lib/db';
import { normalizeTier, type PriceTier } from '@/lib/pricing';
import { writeAuditLog } from '@/lib/auditLog';

// ─── Types ──────────────────────────────────────────────

export type AdminCustomerListItem = {
  id: string;
  email: string;
  fullName: string;
  status: string;
  tier: PriceTier;
  emailVerified: boolean;
  totalOrders: number;
  totalSpendThb: number;
  walletBalanceThb: number;
  createdAt: Date;
  lastLoginAt: Date | null;
};

export type AdminCustomerDetail = AdminCustomerListItem & {
  phoneNumber: string | null;
  walletBalanceThb: number;
  lineOptIn: boolean;
  marketingOptIn: boolean;
  failedLoginAttempts: number;
  recentOrders: {
    orderNumber: string;
    status: string;
    totalAmountThb: number;
    createdAt: Date;
  }[];
};

// ─── Queries ────────────────────────────────────────────

/**
 * List customers with aggregates. 07-api.md §23 — GET /admin/customers
 */
export async function adminListCustomers(params: {
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ data: AdminCustomerListItem[]; total: number; page: number; pageSize: number }> {
  const { q, status, page = 1, pageSize = 20 } = params;

  const where = {
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { email: { contains: q } },
            { fullName: { contains: q } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        _count: { select: { orders: true } },
        orders: { select: { totalAmountThb: true } },
      },
    }),
    prisma.customer.count({ where }),
  ]);

  return {
    data: rows.map((c) => ({
      id: c.id,
      email: c.email,
      fullName: c.fullName ?? '',
      status: c.status,
      tier: normalizeTier(c.tier),
      emailVerified: c.emailVerified,
      totalOrders: c._count.orders,
      totalSpendThb:
        Math.round(c.orders.reduce((s, o) => s + Number(o.totalAmountThb), 0) * 100) / 100,
      walletBalanceThb: Number(c.walletBalanceThb),
      createdAt: c.createdAt,
      lastLoginAt: c.lastLoginAt,
    })),
    total,
    page,
    pageSize,
  };
}

/**
 * Get full customer detail for admin. 07-api.md §23 — GET /admin/customers/:id
 */
export async function adminGetCustomer(customerId: string): Promise<AdminCustomerDetail | null> {
  const c = await prisma.customer
    .findUnique({
      where: { id: customerId },
      include: {
        _count: { select: { orders: true } },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { orderNumber: true, status: true, totalAmountThb: true, createdAt: true },
        },
      },
    })
    .catch(() => null);
  if (!c) return null;

  const allSpend = await prisma.order.aggregate({
    where: { customerId },
    _sum: { totalAmountThb: true },
  });

  return {
    id: c.id,
    email: c.email,
    fullName: c.fullName ?? '',
    status: c.status,
    tier: normalizeTier(c.tier),
    emailVerified: c.emailVerified,
    totalOrders: c._count.orders,
    totalSpendThb: Number(allSpend._sum.totalAmountThb ?? 0),
    createdAt: c.createdAt,
    lastLoginAt: c.lastLoginAt,
    // Masked per PDPA — never expose the full phone number to staff UI.
    phoneNumber: c.phoneNumber
      ? `${c.phoneNumber.slice(0, 3)}****${c.phoneNumber.slice(-3)}`
      : null,
    walletBalanceThb: Number(c.walletBalanceThb),
    lineOptIn: false,
    marketingOptIn: c.marketingOptIn,
    failedLoginAttempts: c.failedLoginAttempts,
    recentOrders: c.orders.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      totalAmountThb: Number(o.totalAmountThb),
      createdAt: o.createdAt,
    })),
  };
}

/**
 * Block or unblock a customer. 07-api.md §23 — PATCH /admin/customers/:id/block
 */
export async function adminBlockCustomer(
  customerId: string,
  blocked: boolean,
  adminId: string,
  adminEmail: string,
): Promise<{ success: boolean; status?: string; error?: string }> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true, email: true, status: true },
  });
  if (!customer) return { success: false, error: 'CUSTOMER_NOT_FOUND' };

  const previousStatus = customer.status;
  const nextStatus = blocked ? 'blocked' : 'active';
  await prisma.customer.update({
    where: { id: customerId },
    data: { status: nextStatus },
  });

  await writeAuditLog({
    actorType: 'admin',
    actorId: adminId,
    actorEmail: adminEmail,
    action: blocked ? 'customer_blocked' : 'customer_unblocked',
    tableName: 'store.customers',
    recordId: customerId,
    diff: {
      before: { status: previousStatus },
      after: { status: nextStatus },
    },
    metadata: {
      email: customer.email,
    },
  });

  return { success: true, status: nextStatus };
}

/**
 * Change a customer's price tier (ราคาปลีก/สมาชิก/ตัวแทนจำหน่าย).
 * Audited — tier changes directly change what the customer pays.
 */
export async function adminSetCustomerTier(
  customerId: string,
  tier: unknown,
  adminId: string,
  adminEmail: string,
): Promise<{ success: boolean; tier?: PriceTier; error?: string }> {
  const next = normalizeTier(tier);
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true, email: true, tier: true },
  });
  if (!customer) return { success: false, error: 'CUSTOMER_NOT_FOUND' };

  const previous = normalizeTier(customer.tier);
  if (previous === next) return { success: true, tier: next };

  await prisma.customer.update({ where: { id: customerId }, data: { tier: next } });

  await writeAuditLog({
    actorType: 'admin',
    actorId: adminId,
    actorEmail: adminEmail,
    action: 'customer_tier_changed',
    tableName: 'store.customers',
    recordId: customerId,
    diff: { before: { tier: previous }, after: { tier: next } },
    metadata: { email: customer.email },
  });

  return { success: true, tier: next };
}

/**
 * Admin wallet credit — add (or, with a negative amount, deduct) store
 * credit for a customer. Atomic: balance update + TopUpLog(method
 * 'admin_credit') + audit row land in one transaction, so the customer's
 * ประวัติการเติมเงิน always matches the balance.
 */
export type AdminCreditAdjustmentResult =
  | {
      success: true;
      balanceThb: number;
      amountThb: number;
      customerEmail: string;
      /** True when this request replayed a committed submission. Nothing moved. */
      replayed: boolean;
    }
  | { success: false; error: string };

/** One key = one confirmed admin submission. UUIDs and printable ids pass. */
const CREDIT_KEY_PATTERN = /^[A-Za-z0-9._:-]+$/;

/** Every material detail of the request, bound into the stored fingerprint. */
export function creditAdjustmentFingerprint(input: {
  customerId: string;
  amount2: number;
  note: string | null;
  adminId: string;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'wallet_credit_adjustment',
        input.customerId,
        input.amount2.toFixed(2),
        input.note,
        input.adminId,
      ]),
    )
    .digest('hex');
}

type CreditReplayRow = {
  amountThb: unknown;
  idempotencyFingerprint: string | null;
  customer: { email: string; walletBalanceThb: unknown };
};

function replayCreditAdjustment(
  row: CreditReplayRow,
  fingerprint: string,
): AdminCreditAdjustmentResult {
  if (row.idempotencyFingerprint !== fingerprint) {
    return { success: false, error: 'IDEMPOTENCY_KEY_REUSED' };
  }
  return {
    success: true,
    balanceThb: Number(row.customer.walletBalanceThb),
    amountThb: Number(row.amountThb),
    customerEmail: row.customer.email,
    replayed: true,
  };
}

const REPLAY_SELECT = {
  amountThb: true,
  idempotencyFingerprint: true,
  customer: { select: { email: true, walletBalanceThb: true } },
} as const;

/**
 * Admin wallet credit — add (or, with a negative amount, deduct) store
 * credit for a customer. Every manual adjustment requires a non-blank reason
 * so the ledger and audit trail explain why the balance moved.
 *
 * Idempotency: one key per confirmed submission. A retry of a committed
 * submission replays the stored result and moves no money; the same key with
 * different details (customer, signed amount, note, operation or actor) is
 * refused with IDEMPOTENCY_KEY_REUSED. Separate intentional adjustments use
 * separate keys and all apply.
 *
 * Serialization: the customer row is locked FOR UPDATE before the balance is
 * read, so concurrent adjustments queue and the audit before/after pairs form
 * one exact history. Balance + ledger row + audit row commit together.
 */
export async function adminAdjustCustomerCredit(
  customerId: string,
  amountThb: unknown,
  note: string | undefined,
  adminId: string,
  adminEmail: string,
  idempotencyKey?: string,
): Promise<AdminCreditAdjustmentResult> {
  const amount = Number(amountThb);
  if (!Number.isFinite(amount) || amount === 0) {
    return { success: false, error: 'INVALID_AMOUNT' };
  }
  // Cap both directions — typo protection, not a business rule.
  if (Math.abs(amount) > 1_000_000) {
    return { success: false, error: 'AMOUNT_TOO_LARGE' };
  }
  // NK04-08 — reject precision this ledger cannot store BEFORE rounding.
  // The old code rounded 0.001 to 0 and committed a zero-value transaction,
  // answering success for an amount the customer never actually paid. The DB
  // column is Decimal(10,2), so more than two decimals is not a value at all.
  const cents = amount * 100;
  if (Math.abs(cents - Math.round(cents)) > 1e-6) {
    return { success: false, error: 'INVALID_PRECISION' };
  }
  // Keep the ledger clean: 2 decimals max (Decimal(10,2) in the DB).
  const amount2 = Math.round(cents) / 100;
  if (amount2 === 0) {
    return { success: false, error: 'INVALID_PRECISION' };
  }

  const key = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
  if (!key) return { success: false, error: 'IDEMPOTENCY_KEY_REQUIRED' };
  if (key.length < 8 || key.length > 191 || !CREDIT_KEY_PATTERN.test(key)) {
    return { success: false, error: 'IDEMPOTENCY_KEY_INVALID' };
  }

  // A manual balance movement needs a written reason: the ledger reference and
  // audit note are the only explanation a later reviewer can rely on.
  const noteValue = typeof note === 'string' ? note.trim().slice(0, 200) : '';
  if (!noteValue) {
    return { success: false, error: 'NOTE_REQUIRED' };
  }
  const fingerprint = creditAdjustmentFingerprint({
    customerId,
    amount2,
    note: noteValue,
    adminId,
  });

  // Fast replay path: a committed submission is answered without locking or
  // writing. Authorization already happened in the route.
  const prior = await prisma.topUpLog.findUnique({
    where: { idempotencyKey: key },
    select: REPLAY_SELECT,
  });
  if (prior) return replayCreditAdjustment(prior, fingerprint);

  const run = (): Promise<AdminCreditAdjustmentResult> =>
    prisma.$transaction(
      async (tx): Promise<AdminCreditAdjustmentResult> => {
        // Lock the wallet row first: every adjustment for this customer now
        // runs one at a time, so before/after cannot interleave.
        const locked = await tx.$queryRaw<
          Array<{ id: string; email: string; walletBalanceThb: unknown }>
        >`SELECT id, email, walletBalanceThb FROM \`Customer\` WHERE id = ${customerId} FOR UPDATE`;
        const row = locked[0];
        if (!row) return { success: false, error: 'CUSTOMER_NOT_FOUND' };

        // A same-key request may have committed while this one waited on the
        // lock; replay it instead of applying a second time.
        const raced = await tx.topUpLog.findUnique({
          where: { idempotencyKey: key },
          select: REPLAY_SELECT,
        });
        if (raced) return replayCreditAdjustment(raced, fingerprint);

        const before = Math.round(Number(row.walletBalanceThb) * 100) / 100;
        const after = Math.round((before + amount2) * 100) / 100;
        if (after < 0) return { success: false, error: 'INSUFFICIENT_BALANCE' };

        // Write the exact value, not an increment: the audit pair must be the
        // serialized truth, not this transaction's guess.
        await tx.customer.update({
          where: { id: customerId },
          data: { walletBalanceThb: after },
        });

        const ledger = await tx.topUpLog.create({
          data: {
            customerId,
            amountThb: amount2,
            method: 'admin_credit',
            reference: noteValue,
            status: 'completed',
            idempotencyKey: key,
            idempotencyFingerprint: fingerprint,
          },
          select: { id: true },
        });

        // Awaited + tx-bound: balance, ledger and audit commit or roll back
        // as one unit.
        await writeAuditLog({
          actorType: 'admin',
          actorId: adminId,
          actorEmail: adminEmail,
          action: 'customer_wallet_adjusted',
          tableName: 'store.customers',
          recordId: customerId,
          diff: {
            before: { walletBalanceThb: before },
            after: { walletBalanceThb: after },
          },
          metadata: {
            email: row.email,
            note: noteValue,
            idempotencyKey: key,
            topUpLogId: ledger.id,
          },
          tx,
        });

        return {
          success: true,
          balanceThb: after,
          amountThb: amount2,
          customerEmail: row.email,
          replayed: false,
        };
      },
      { maxWait: 15_000, timeout: 20_000 },
    );

  try {
    return await run();
  } catch (err) {
    // Two requests with one key can reach the insert on different customer
    // rows (the row lock cannot serialize those). The unique index picks one
    // winner; the loser's balance/ledger/audit writes rolled back. Answer it
    // like any other replay: matching details replay, different details 409.
    if (typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002') {
      const raced = await prisma.topUpLog.findUnique({
        where: { idempotencyKey: key },
        select: REPLAY_SELECT,
      });
      if (raced) return replayCreditAdjustment(raced, fingerprint);
      return { success: false, error: 'CREDIT_ADJUSTMENT_FAILED' };
    }
    throw err;
  }
}
