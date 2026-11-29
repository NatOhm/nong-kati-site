import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { hashCode, maskCode } from '@/lib/crypto/giftCode';
import { parseBulkRecords, routeBulkRecords } from '@/lib/bulkRecords';
import {
  MAX_BULK_RAW_BYTES,
  checkBulkPayload,
  checkRecordCaps,
} from '@/lib/inventoryCaps';
import { addCodesToVariant } from '@/lib/inventoryWrite';

export const dynamic = 'force-dynamic';

/** Rendered masked samples per plan — enough to recognise a record, no text. */
const SAMPLE_LIMIT = 50;

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/**
 * POST /api/v1/admin/stock/bulk — paste-in stock for a product.
 *
 * Body:
 *   { productId, format: 'short' | 'long', separator: ',' | ';' | 'tab' | 'newline',
 *     raw: string, apply?: boolean, variantId?: string }
 *
 * - variantId (optional): pin EVERY record to that variant instead of the
 *   round-robin — the inventory panel's "เติมบัญชี" button passes it so a
 *   paste opened from a variant lands in that variant, not spread across all.
 *   Unknown/inactive variant → 400 UNKNOWN_VARIANT (never a silent fallback).
 *
 * - short   → one account per line: "user:pass" (whole line = the code text)
 * - long    → fields joined by `separator`: code[,code,...][,ref] — every field
 *             except the ref keeps its own text; trailing ref column is dropped.
 * - Preview (apply=false) parses and returns per-variant COUNTS plus masked
 *   samples. It never echoes the plaintext back: the operator already has it
 *   in their textarea, and a response body is a place credentials get logged.
 * - apply=true creates encrypted available GiftCodes + StockMove(restock) in one
 *   transaction per variant, updating ProductVariant.stock.
 *
 * Requires `inventory:upload` (PIX-I03): pasting accounts IS adding stock, and
 * manual restock already required that permission — the old `products:write`
 * gate meant two different permissions governed the same act. No role loses
 * access: every role holding `products:write` also holds `inventory:upload`.
 *
 * Caps (§D4, enforced server-side): 1 MiB of raw UTF-8, 5 000 records, 4 000
 * characters / 100 lines per record. 413 for a payload over the cap, 400 with
 * the offending index for a bad record.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'inventory:upload');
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
  const productId = typeof b['productId'] === 'string' ? b['productId'] : '';
  const format = b['format'] === 'long' ? 'long' : 'short';
  const separator = [';', 'tab', 'newline'].includes(b['separator'] as string)
    ? (b['separator'] as string)
    : ',';
  const raw = typeof b['raw'] === 'string' ? b['raw'] : '';
  const apply = b['apply'] === true;
  const variantId = typeof b['variantId'] === 'string' ? b['variantId'] : '';

  if (!productId || !raw.trim()) {
    return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
  }

  // Size first, before parsing or touching the database: the point of the cap
  // is to refuse the work, not to do most of it and then refuse.
  const rawBytes = Buffer.byteLength(raw, 'utf8');
  if (rawBytes > MAX_BULK_RAW_BYTES) {
    return NextResponse.json(
      { error: 'PAYLOAD_TOO_LARGE', limit: MAX_BULK_RAW_BYTES, actual: rawBytes },
      { status: 413 },
    );
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      variants: {
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, label: true, stock: true },
      },
    },
  });
  if (!product) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (product.variants.length === 0) {
    return NextResponse.json({ error: 'NO_VARIANTS' }, { status: 400 });
  }
  if (variantId && !product.variants.some((v) => v.id === variantId)) {
    return NextResponse.json({ error: 'UNKNOWN_VARIANT' }, { status: 400 });
  }

  // ── Parse ────────────────────────────────────────────────
  // Split + round-robin live in lib/bulkRecords (shared with the dialog's
  // live distribution preview) so client estimate and server write cannot
  // drift apart.
  const records = parseBulkRecords(raw, format);

  const payload = checkBulkPayload(raw, records.length);
  if (!payload.ok) {
    return NextResponse.json(
      { error: payload.error, limit: payload.limit, actual: payload.actual },
      { status: 413 },
    );
  }

  for (let i = 0; i < records.length; i += 1) {
    const reason = checkRecordCaps(records[i]!);
    if (reason) {
      // Index only — never the record text.
      return NextResponse.json(
        { error: 'RECORD_INVALID', index: i, reason },
        { status: 400 },
      );
    }
  }

  const routed = routeBulkRecords(
    records,
    product.variants.map((v) => ({ id: v.id, label: v.label })),
    format,
    variantId,
  );

  // Dedupe: within the pasted batch, and against codes already stored.
  // Re-pasting the same file must be a no-op for duplicates, never a 500.
  const seen = new Set<string>();
  for (const plan of routed) {
    plan.codes = plan.codes.filter((c) => {
      const h = hashCode(c).toString('hex');
      if (seen.has(h)) return false;
      seen.add(h);
      return true;
    });
  }
  const hashList = [...seen].map((h) => Buffer.from(h, 'hex'));
  const existingRows =
    hashList.length > 0
      ? await prisma.giftCode.findMany({
          where: { codeHash: { in: hashList } },
          select: { codeHash: true },
        })
      : [];
  const existingHashes = new Set(existingRows.map((r) => r.codeHash.toString('hex')));
  let duplicates = 0;
  for (const plan of routed) {
    const fresh = plan.codes.filter((c) => {
      const isDup = existingHashes.has(hashCode(c).toString('hex'));
      if (isDup) duplicates += 1;
      return !isDup;
    });
    plan.codes = fresh;
  }

  const plans = routed
    .map((p) => ({
      variantId: p.variantId,
      label: p.label,
      count: p.codes.length,
      currentStock: product.variants.find((v) => v.id === p.variantId)!.stock,
      codes: p.codes,
    }))
    .filter((p) => p.count > 0);

  if (!apply) {
    return NextResponse.json({
      product: { id: product.id, name: product.name },
      // Masked server-side (never a client-only mask): the response carries the
      // shape of each record and its count, but not a character of its content.
      plans: plans.map((p) => ({
        variantId: p.variantId,
        label: p.label,
        count: p.count,
        currentStock: p.currentStock,
        samples: p.codes.slice(0, SAMPLE_LIMIT).map((c) => maskCode(c)),
      })),
      sampleLimit: SAMPLE_LIMIT,
      duplicates,
    });
  }

  // ── Apply ────────────────────────────────────────────────
  const results: { variantId: string; label: string; added: number; batchId: string | null }[] = [];
  const adminId = check.payload?.sub ?? null;
  const adminEmail = check.payload?.email ?? 'unknown';
  const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;

  for (const plan of plans) {
    if (plan.codes.length === 0) continue;
    const applied = await addCodesToVariant(
      {
        productId: product.id,
        productName: product.name,
        variantId: plan.variantId,
        variantLabel: plan.label,
        adminId,
        adminEmail,
        ipAddress,
        note: `bulk paste ${plan.codes.length} accounts`,
      },
      plan.codes,
      { duplicatesSkipped: duplicates },
    );
    results.push({ variantId: plan.variantId, label: plan.label, added: applied.added, batchId: applied.batchId });
  }

  return NextResponse.json({
    product: { id: product.id, name: product.name },
    results,
    duplicates,
    totalAdded: results.reduce((s, r) => s + r.added, 0),
  });
}
