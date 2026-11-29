/**
 * POST /api/v1/admin/stock/record — add ONE delivery record to ONE package.
 *
 * This is Quick Add's server half (PIX-I03). The bulk paste route already added
 * accounts, but a single account is the common case and the bulk path made
 * staff choose a format, a separator and hope the round-robin picked the right
 * package. Here the product and package are explicit, the record can be typed
 * raw or composed from fields, and the response never carries the record back.
 *
 * Compatibility is the constraint that shapes everything: a structured entry is
 * composed into the SAME text a paste would have produced and encrypted by the
 * existing serializer (`addCodesToVariant`), so a record added this way is
 * indistinguishable from a pasted one — no schema, no template, no second
 * reader. Historical delivery therefore cannot break.
 *
 * Gated on `inventory:upload`, the same permission the bulk paste now uses.
 */
import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { hashCode, maskCode } from '@/lib/crypto/giftCode';
import { MAX_SINGLE_RECORD_BYTES, byteLength } from '@/lib/inventoryCaps';
import {
  composeStructuredRecord,
  checkStructuredFields,
  deliveryMethodOption,
  isDeliveryMethod,
  validateDeliveryRecord,
  type DeliveryMethod,
  type StructuredField,
} from '@/lib/deliveryRecord';
import { addCodesToVariant } from '@/lib/inventoryWrite';

export const dynamic = 'force-dynamic';

interface ParsedBody {
  productId: string;
  variantId: string;
  mode: 'raw' | 'structured';
  raw: string;
  method: DeliveryMethod;
  fields: StructuredField[];
  header: string;
  instructions: string;
  apply: boolean;
  expectedStock?: number;
}

function parseBody(body: Record<string, unknown>): ParsedBody {
  const structured = (body['structured'] ?? {}) as Record<string, unknown>;
  const rawFields = Array.isArray(structured['fields']) ? structured['fields'] : [];
  const fields: StructuredField[] = rawFields.map((entry) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    return {
      label: typeof row['label'] === 'string' ? row['label'] : '',
      value: typeof row['value'] === 'string' ? row['value'] : '',
    };
  });
  const method = isDeliveryMethod(body['deliveryMethod']) ? body['deliveryMethod'] : 'text';
  const expected = Number(body['expectedStock']);
  return {
    productId: typeof body['productId'] === 'string' ? body['productId'] : '',
    variantId: typeof body['variantId'] === 'string' ? body['variantId'] : '',
    mode: body['mode'] === 'structured' ? 'structured' : 'raw',
    raw: typeof body['raw'] === 'string' ? body['raw'] : '',
    method,
    fields,
    header: typeof structured['header'] === 'string' ? structured['header'] : '',
    instructions: typeof structured['instructions'] === 'string' ? structured['instructions'] : '',
    apply: body['apply'] === true,
    ...(Number.isInteger(expected) && expected >= 0 ? { expectedStock: expected } : {}),
  };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const token = getAdminToken(req);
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
  const input = parseBody((body ?? {}) as Record<string, unknown>);

  if (!input.productId || !input.variantId) {
    return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
  }

  // Compose first: raw survives exactly as typed (formatting is the delivery
  // message), structured is joined into the same shape.
  let record = input.raw;
  let destination: string | undefined;
  if (input.mode === 'structured') {
    const fieldCheck = checkStructuredFields(input.fields);
    if (!fieldCheck.ok) {
      return NextResponse.json(
        { error: 'VALIDATION_FAILED', reason: fieldCheck.error },
        { status: 400 },
      );
    }
    record = composeStructuredRecord({
      header: input.header,
      fields: input.fields,
      instructions: input.instructions,
    });
    const option = deliveryMethodOption(input.method);
    if (option.destination) {
      destination = input.fields.find((f) => f.label.trim() && f.value.trim())?.value ?? '';
    }
  }

  if (byteLength(record) > MAX_SINGLE_RECORD_BYTES) {
    return NextResponse.json(
      { error: 'VALIDATION_FAILED', reason: 'RECORD_TOO_LONG', limit: MAX_SINGLE_RECORD_BYTES },
      { status: 413 },
    );
  }

  const product = await prisma.product.findUnique({
    where: { id: input.productId },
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
  const variant = product.variants.find((v) => v.id === input.variantId);
  if (!variant) return NextResponse.json({ error: 'UNKNOWN_VARIANT' }, { status: 400 });

  // Preview and apply share this verdict — a preview that accepts a record the
  // apply refuses is the defect that teaches staff not to trust the screen.
  const validation = validateDeliveryRecord({
    record,
    method: input.method,
    ...(destination !== undefined ? { destination } : {}),
    packageLabels: product.variants.map((v) => v.label),
  });
  if (!validation.ok) {
    return NextResponse.json(
      { error: 'VALIDATION_FAILED', reason: validation.error, message: validation.message },
      { status: 400 },
    );
  }

  // The record itself never leaves the server: a fingerprint and a mask are
  // enough for the operator to see WHERE it lands and that it is one record.
  const masked = maskCode(record);
  const summary = {
    product: { id: product.id, name: product.name },
    variant: { id: variant.id, label: variant.label, currentStock: variant.stock },
    count: 1,
    masked,
    length: record.length,
    lines: record.split('\n').length,
    deliveryMethod: input.method,
  };

  if (!input.apply) return NextResponse.json(summary);

  // Duplicate submission protection: the hash is the global identity of an
  // account, so a double-click (or the same record re-sent) is a no-op instead
  // of a second stock row.
  const existing = await prisma.giftCode.findUnique({
    where: { codeHash: hashCode(record) },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json({ ...summary, added: 0, duplicate: true });
  }

  const adminId = check.payload?.sub ?? null;
  try {
    const applied = await addCodesToVariant(
      {
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        adminId,
        adminEmail: check.payload?.email ?? 'unknown',
        ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
        note: 'single record',
        source: 'single record',
      },
      [record],
      input.expectedStock === undefined ? {} : { expectedStock: input.expectedStock },
    );
    return NextResponse.json({
      ...summary,
      added: applied.added,
      duplicate: applied.added === 0,
      stockAfter: applied.stockAfter,
      batchId: applied.batchId,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'STALE_STOCK') {
      return NextResponse.json({ error: 'STALE_STOCK' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'VARIANT_DELETED') {
      return NextResponse.json({ error: 'VARIANT_NOT_FOUND' }, { status: 409 });
    }
    // A concurrent identical insert loses the unique race; that is a duplicate,
    // not a failure — the record already exists exactly once.
    if (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: string }).code === 'P2002'
    ) {
      return NextResponse.json({ ...summary, added: 0, duplicate: true });
    }
    console.error('[inventory] single record add failed', error);
    return NextResponse.json({ error: 'ADD_FAILED' }, { status: 500 });
  }
}
