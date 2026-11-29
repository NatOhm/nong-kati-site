/**
 * POST /api/v1/admin/stock/record — add ONE delivery record to ONE package.
 *
 * Three modes (PIX-I03 raw/structured, PIX-I05 template):
 *
 *   raw         the operator's text is stored byte-for-byte.
 *   structured  joined by `composeStructuredRecord()` into the SAME text a
 *               paste would have produced.
 *   template    a pinned (templateId, version) supplies the labels/header/notes
 *               and the request supplies VALUES ONLY. The server renders with
 *               the same composer, so the stored bytes are indistinguishable
 *               from a structured entry and historical delivery cannot break.
 *
 * Template rules (R-1, DR-1…DR-6):
 *
 *  - Apply resolves the REQUESTED version row, never "the current version".
 *    A newer version never silently replaces what the operator previewed.
 *  - Preview performs the scope check. Apply does NOT: a template reassigned
 *    after preview still stores exactly the bytes that were approved, and the
 *    response says `templateRebound: true`.
 *  - Archived template → 409 before any render; NOTHING is written.
 *  - A stale version is reported (`templateStale`, `latestVersion`), never
 *    substituted.
 *  - Flag off → 400 FEATURE_DISABLED before any template read or write.
 *
 * Every mode ends in `addCodesToVariant()`, so stock, GiftCode shape, StockMove,
 * batch and audit behaviour are identical. `deliveryTemplateVersionId` is the
 * only difference, and only for a template-mode add.
 *
 * Gated on `inventory:upload`.
 */
import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { isDeliveryTemplatesEnabled } from '@/lib/featureFlags';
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
import {
  collectTemplateValues,
  renderTemplateRecord,
  templateDestinationValue,
  templateFieldsFromJson,
  type TemplateContent,
} from '@/lib/deliveryTemplate';
import { loadPinnedVersion } from '@/lib/deliveryTemplateApi';
import { addCodesToVariant } from '@/lib/inventoryWrite';

export const dynamic = 'force-dynamic';

type RecordMode = 'raw' | 'structured' | 'template';

interface ParsedBody {
  productId: string;
  variantId: string;
  mode: RecordMode;
  raw: string;
  method: DeliveryMethod;
  fields: StructuredField[];
  header: string;
  instructions: string;
  templateId: string;
  templateVersion: number | null;
  templateValues: Record<string, unknown>;
  apply: boolean;
  /** R-1 amendment: the operator has SEEN that the template was moved. */
  confirmRebound: boolean;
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
  const rawMode = body['mode'];
  const mode: RecordMode =
    rawMode === 'template' ? 'template' : rawMode === 'structured' ? 'structured' : 'raw';
  const version = Number(body['templateVersion']);
  const values = body['templateValues'];
  return {
    productId: typeof body['productId'] === 'string' ? body['productId'] : '',
    variantId: typeof body['variantId'] === 'string' ? body['variantId'] : '',
    mode,
    raw: typeof body['raw'] === 'string' ? body['raw'] : '',
    method,
    fields,
    header: typeof structured['header'] === 'string' ? structured['header'] : '',
    instructions: typeof structured['instructions'] === 'string' ? structured['instructions'] : '',
    templateId: typeof body['templateId'] === 'string' ? body['templateId'] : '',
    templateVersion: Number.isInteger(version) && version >= 1 ? version : null,
    templateValues:
      typeof values === 'object' && values !== null && !Array.isArray(values)
        ? (values as Record<string, unknown>)
        : {},
    apply: body['apply'] === true,
    confirmRebound: body['confirmRebound'] === true,
    ...(Number.isInteger(expected) && expected >= 0 ? { expectedStock: expected } : {}),
  };
}

interface TemplateRender {
  content: TemplateContent;
  record: string;
  destination: string | undefined;
  templateId: string;
  templateName: string;
  version: number;
  latestVersion: number;
  stale: boolean;
  rebound: boolean;
  versionRowId: string;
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

  if (input.mode === 'template' && !isDeliveryTemplatesEnabled()) {
    return NextResponse.json({ error: 'FEATURE_DISABLED' }, { status: 400 });
  }

  // Compose first: raw survives exactly as typed (formatting is the delivery
  // message), structured and template are joined into the same shape.
  let record = input.raw;
  let destination: string | undefined;
  let deliveryMethod: DeliveryMethod = input.method;
  let templateRender: TemplateRender | null = null;

  if (input.mode === 'template') {
    if (!input.templateId || input.templateVersion === null) {
      return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
    }

    const template = await prisma.deliveryTemplate.findUnique({
      where: { id: input.templateId },
      select: {
        id: true,
        name: true,
        productId: true,
        variantId: true,
        isArchived: true,
        currentVersion: true,
      },
    });
    if (!template) return NextResponse.json({ error: 'TEMPLATE_NOT_FOUND' }, { status: 404 });
    if (template.isArchived) {
      return NextResponse.json({ error: 'TEMPLATE_ARCHIVED' }, { status: 409 });
    }

    // DR-1: the pinned row, not the current version.
    const versionRow = await loadPinnedVersion(template.id, input.templateVersion);
    if (!versionRow) return NextResponse.json({ error: 'VERSION_NOT_FOUND' }, { status: 404 });

    const fields = templateFieldsFromJson(versionRow.fields);
    if (!fields || !isDeliveryMethod(versionRow.deliveryMethod)) {
      return NextResponse.json({ error: 'TEMPLATE_VERSION_CORRUPT' }, { status: 409 });
    }

    const content: TemplateContent = {
      deliveryMethod: versionRow.deliveryMethod,
      destinationKey: versionRow.destinationKey,
      header: versionRow.header,
      fields,
      instructions: versionRow.instructions,
    };

    // D8 scope rules, one place:
    //   product-wide template (variantId null) = the product default, valid for
    //     ANY package of that product — this is not a mismatch and never needs
    //     confirmation (treating it as one made product defaults unusable).
    //   package template bound to another package = the binding moved after the
    //     draft opened. Preview refuses it; apply needs an explicit operator
    //     confirmation (R-1 amendment) before storing the pinned bytes.
    const rebound =
      template.productId !== input.productId ||
      (template.variantId !== null && template.variantId !== input.variantId);
    if (!input.apply && rebound) {
      return NextResponse.json({ error: 'TEMPLATE_SCOPE_MISMATCH' }, { status: 409 });
    }
    if (input.apply && rebound && !input.confirmRebound) {
      return NextResponse.json(
        {
          error: 'TEMPLATE_REBOUND_CONFIRM',
          message: 'เทมเพลตถูกย้ายไปแพ็กเกจอื่นหลังตรวจตัวอย่าง — ต้องยืนยันก่อนบันทึก',
          template: { id: template.id, name: template.name, version: input.templateVersion },
          movedToVariantId: template.variantId,
        },
        { status: 409 },
      );
    }

    const values = collectTemplateValues(content, input.templateValues);
    if (!values.ok) {
      return NextResponse.json(
        {
          error: 'VALIDATION_FAILED',
          reason: values.error,
          message: values.message,
          ...(values.location ? { location: values.location } : {}),
        },
        { status: 400 },
      );
    }

    record = renderTemplateRecord(content, values.value);
    destination = templateDestinationValue(content, values.value);
    deliveryMethod = content.deliveryMethod;
    templateRender = {
      content,
      record,
      destination,
      templateId: template.id,
      templateName: template.name,
      version: input.templateVersion,
      latestVersion: template.currentVersion,
      stale: template.currentVersion !== input.templateVersion,
      rebound,
      versionRowId: versionRow.id,
    };
  } else if (input.mode === 'structured') {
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
    method: deliveryMethod,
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
    deliveryMethod,
    ...(templateRender
      ? {
          template: {
            id: templateRender.templateId,
            name: templateRender.templateName,
            version: templateRender.version,
          },
          templateStale: templateRender.stale,
          latestVersion: templateRender.latestVersion,
        }
      : {}),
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
    return NextResponse.json({
      ...summary,
      added: 0,
      duplicate: true,
      ...(templateRender ? { templateRebound: templateRender.rebound } : {}),
    });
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
        ...(templateRender
          ? {
              deliveryTemplateVersionId: templateRender.versionRowId,
              deliveryTemplateId: templateRender.templateId,
              deliveryTemplateVersion: templateRender.version,
            }
          : {}),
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
      ...(templateRender ? { templateRebound: templateRender.rebound } : {}),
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
      return NextResponse.json({
        ...summary,
        added: 0,
        duplicate: true,
        ...(templateRender ? { templateRebound: templateRender.rebound } : {}),
      });
    }
    console.error('[inventory] single record add failed', error);
    return NextResponse.json({ error: 'ADD_FAILED' }, { status: 500 });
  }
}
