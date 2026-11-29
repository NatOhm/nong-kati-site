/**
 * DELETE /api/v1/admin/products/[id] — PERMANENT hard delete (products:delete).
 *
 * D1 (accepted): a catalogue editor may edit and publish with
 * `products:write`, but permanently destroying a product — and detaching its
 * order history — requires the dedicated `products:delete` permission. The
 * role that owns this is catalogue_manager, which holds both; the split only
 * closes the door for roles that were never meant to delete.
 *
 * This used to be a soft-archive (isActive: false), which is why the client
 * could never actually remove a test product — it just got hidden. It is now
 * a real delete: the product, its variants and its unused gift codes are
 * destroyed in one transaction, guarded so we never pull a variant out from
 * under an in-flight order.
 *
 * Order history and every money total survive: the purge DETACHES each
 * historical `OrderItem` (variantId → null, migration
 * 20261025150000_nullable_catalog_variant_links) instead of deleting it, and
 * every rendered field is an FK-free snapshot — so a past order still renders
 * and totals correctly after the product row is gone. Delivered gift codes
 * survive the same way.
 * See src/lib/catalogPurge.ts for the full guard + delete order.
 */
import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/db';
import { checkPermission } from '@/lib/rbac';
import { getAdminToken } from '@/lib/adminRequest';
import { normalizeProductShortDescription } from '@/lib/ogShareSettings';
import { writeAuditLog } from '@/lib/auditLog';
import { purgeProduct, purgeVariantsInTx } from '@/lib/catalogPurge';
import {
  MAX_PRODUCT_NAME,
  MAX_PRODUCT_TEXT,
  MAX_VARIANTS_PER_PRODUCT,
  boundedText,
  isUniqueViolation,
  normalizeSku,
  parseNewVariant,
  parseTierPrice,
} from '@/lib/productInput';

export const dynamic = 'force-dynamic';

function bearer(req: NextRequest): string | null {
  const token = getAdminToken(req);
  if (!token) return null;
  return token;
}

/** Thrown inside the variant-reconcile transaction for stale row ids. */
class VariantOwnershipError extends Error {
  constructor() {
    super('VARIANT_NOT_FOUND');
    this.name = 'VariantOwnershipError';
  }
}

/**
 * Thrown inside PATCH when a package's `expectedUpdatedAt` no longer matches:
 * somebody else saved that row since this editor read it. The write is refused
 * instead of silently overwriting their price/stock (lost update).
 */
class StaleVariantError extends Error {
  constructor(readonly variantId: string) {
    super('STALE_VARIANT');
    this.name = 'StaleVariantError';
  }
}

/** Variant row as the admin screens read it (PUT and PATCH share one shape). */
function serializeVariant(v: {
  id: string;
  label: string;
  price: unknown;
  memberPrice: unknown;
  dealerPrice: unknown;
  stock: number;
  costThb: unknown;
  isActive: boolean;
  sortOrder: number;
  /** Absent on hand-built fixtures; the real column is always a Date. */
  updatedAt?: Date;
}) {
  return {
    id: v.id,
    label: v.label,
    price: Number(v.price),
    memberPrice: v.memberPrice === null ? null : Number(v.memberPrice),
    dealerPrice: v.dealerPrice === null ? null : Number(v.dealerPrice),
    stock: v.stock,
    cost: v.costThb === null ? null : Number(v.costThb),
    isActive: v.isActive,
    sortOrder: v.sortOrder,
    updatedAt: v.updatedAt instanceof Date ? v.updatedAt.toISOString() : null,
  };
}

/**
 * PUT /api/v1/admin/products/[id] — update product info, image and variants
 * (products:write). Only fields present in the body are changed.
 */
export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { id } = await ctx.params;

  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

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

  const data: {
    name?: string;
    sku?: string | null;
    description?: string | null;
    shortDescription?: string | null;
    imageUrl?: string | null;
    categoryId?: string;
    isActive?: boolean;
    isFeatured?: boolean;
    tags?: { deleteMany: { productId: string }[]; create: { tagId: string }[] };
  } = {};

  if (typeof b['name'] === 'string' && b['name'].trim() !== '') data.name = b['name'].trim();
  // SKU: string เปลี่ยนรหัส (ต้องไม่ซ้ำ), null เคลียร์, ไม่ส่งมา = ไม่แก้
  if (b['sku'] === null) {
    data.sku = null;
  } else if (typeof b['sku'] === 'string') {
    const sku = b['sku'].trim().toUpperCase();
    if (sku === '') {
      data.sku = null;
    } else {
      const clash = await prisma.product.findUnique({ where: { sku } });
      if (clash && clash.id !== id) {
        return NextResponse.json({ error: 'SKU_TAKEN' }, { status: 409 });
      }
      data.sku = sku;
    }
  }
  if (typeof b['description'] === 'string' || b['description'] === null) {
    data.description = b['description'] as string | null;
  }
  // Short description (link-preview copy): string เปลี่ยน, null เคลียร์,
  // ไม่ส่งมา = ไม่แก้ — sanitize + cap ที่ normalizeProductShortDescription
  if (b['shortDescription'] === null) {
    data.shortDescription = null;
  } else if (typeof b['shortDescription'] === 'string') {
    const v = normalizeProductShortDescription(b['shortDescription']);
    data.shortDescription = v === '' ? null : v;
  }
  // Image: either a served upload path (/products/...) or null to clear.
  if (b['imageUrl'] === null) {
    data.imageUrl = null;
  } else if (typeof b['imageUrl'] === 'string' && b['imageUrl'].startsWith('/')) {
    data.imageUrl = b['imageUrl'];
  }
  if (typeof b['categoryId'] === 'string' && b['categoryId'] !== '') {
    const cat = await prisma.category.findUnique({ where: { id: b['categoryId'] } });
    if (!cat) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 400 });
    data.categoryId = b['categoryId'];
  }
  if (typeof b['isActive'] === 'boolean') data.isActive = b['isActive'];
  if (typeof b['isFeatured'] === 'boolean') data.isFeatured = b['isFeatured'];
  // Tags: replace-all semantics when present (array of tag ids).
  if (b['tagIds'] !== undefined) {
    if (!Array.isArray(b['tagIds'])) {
      return NextResponse.json({ error: 'INVALID_TAGS' }, { status: 400 });
    }
    const ids = [
      ...new Set((b['tagIds'] as unknown[]).filter((x): x is string => typeof x === 'string')),
    ];
    const valid = await prisma.tag.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (valid.length !== ids.length) {
      return NextResponse.json({ error: 'TAG_NOT_FOUND' }, { status: 400 });
    }
    data.tags = { deleteMany: [{ productId: id }], create: ids.map((tagId) => ({ tagId })) };
  }

  // Which dropped variant rows the save deleted vs force-kept as ปิด.
  let variantCleanup = { deletedIds: [] as string[], deactivatedIds: [] as string[] };
  // Variants: id-based reconcile (update in place / create new / remove
  // dropped). The old replace-all logic had two failure modes the client hit
  // on 19 Oct: (1) deleteMany violated onDelete: Restrict FKs (GiftCode,
  // CodeUploadBatch, InventorySnapshot) → HTTP 500, so any product with
  // uploaded codes could not be edited or moved to another category; (2) the
  // order-referenced path deactivated + re-created every variant on each
  // save, multiplying options and orphaning gift codes away from the
  // sellable variants. Rows are now reconciled by id; a dropped row goes
  // through purgeVariantsInTx — deleted with its never-sold codes when it
  // serves no live sale and holds no orphaned handover codes, deactivated
  // otherwise (the response's variantCleanup says which).
  if (b['variants'] !== undefined) {
    if (!Array.isArray(b['variants']) || b['variants'].length === 0) {
      return NextResponse.json({ error: 'VARIANTS_REQUIRED' }, { status: 400 });
    }
    const parsed = (b['variants'] as Record<string, unknown>[]).map((v) => {
      // Existing rows send their id; new rows omit it (or send '').
      const variantId =
        typeof v['id'] === 'string' && v['id'].trim() !== '' ? v['id'].trim() : null;
      const label = typeof v['label'] === 'string' ? v['label'].trim() : '';
      const price = typeof v['price'] === 'number' ? v['price'] : NaN;
      const stock = typeof v['stock'] === 'number' ? v['stock'] : NaN;
      const isActive = v['isActive'] !== false;
      if (!label || !Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
        return null;
      }
      // ต้นทุนต่อชิ้น (รายงานกำไร) — null ได้
      let cost: number | null = null;
      if (v['cost'] !== null && v['cost'] !== undefined && v['cost'] !== '') {
        cost = Number(v['cost']);
        if (!Number.isFinite(cost) || cost < 0) return null;
      }
      // Tier prices — optional, null means inherit the base price
      const tier = (raw: unknown): number | null => {
        if (raw === null || raw === undefined || raw === '') return null;
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? n : null;
      };
      const memberPrice = tier(v['memberPrice']);
      const dealerPrice = tier(v['dealerPrice']);
      return { variantId, label, price, stock, isActive, cost, memberPrice, dealerPrice };
    });
    if (parsed.some((v) => v === null)) {
      return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
    }
    // Snapshot existing stock per id so editor-driven changes land in the
    // ประวัติการจัดสต๊อก (StockMove) audit trail.
    const beforeVariants = await prisma.productVariant.findMany({
      where: { productId: id },
      select: { id: true, stock: true },
    });
    const beforeStockById = new Map(beforeVariants.map((v) => [v.id, v.stock]));
    const existingIds = new Set(beforeVariants.map((v) => v.id));
    for (const v of parsed) {
      // A row id that does not belong to this product is a stale editor
      // state — never let it write into another product's variants.
      if (v!.variantId && !existingIds.has(v!.variantId)) {
        return NextResponse.json({ error: 'VARIANT_NOT_FOUND' }, { status: 409 });
      }
    }

    try {
      await prisma.$transaction(
        async (tx) => {
          const keepIds = new Set<string>();
          for (let i = 0; i < parsed.length; i++) {
            const v = parsed[i]!;
            const fields = {
              label: v.label,
              price: v.price,
              memberPrice: v.memberPrice,
              dealerPrice: v.dealerPrice,
              stock: v.stock,
              costThb: v.cost,
              isActive: v.isActive,
              sortOrder: i,
            };
            if (v.variantId) {
              await tx.productVariant.update({ where: { id: v.variantId }, data: fields });
              keepIds.add(v.variantId);
            } else {
              const created = await tx.productVariant.create({
                data: { productId: id, ...fields },
              });
              keepIds.add(created.id);
            }
          }
          // Rows the payload dropped go through the variant purge: per-row
          // guards (live sale or orphaned handover codes → deactivate),
          // otherwise detach history and delete with never-sold codes.
          const removedIds = beforeVariants.filter((v) => !keepIds.has(v.id)).map((v) => v.id);
          variantCleanup = await purgeVariantsInTx(tx, removedIds);
          await tx.product.update({ where: { id }, data });
        },
        { timeout: 15000 },
      );
    } catch (e) {
      if (e instanceof VariantOwnershipError) {
        return NextResponse.json({ error: 'VARIANT_NOT_FOUND' }, { status: 409 });
      }
      console.error('[admin products] variant reconcile failed', id, e);
      return NextResponse.json({ error: 'VARIANT_UPDATE_FAILED' }, { status: 500 });
    }
    // Record stock deltas per variant id (new rows count as a restock from
    // zero); rows kept untouched have delta 0 and are skipped.
    const afterVariants = await prisma.productVariant.findMany({
      where: { productId: id },
      select: { id: true, stock: true },
    });
    const moves = afterVariants
      .map((v) => {
        const beforeStock = beforeStockById.get(v.id) ?? 0;
        return { variantId: v.id, delta: v.stock - beforeStock, stockAfter: v.stock };
      })
      .filter((m) => m.delta !== 0);
    if (moves.length > 0) {
      await prisma.stockMove.createMany({
        data: moves.map((m) => ({
          variantId: m.variantId,
          delta: m.delta,
          reason: m.delta > 0 ? 'restock' : 'adjust',
          refType: 'product_edit',
          note: 'ปรับสต๊อกจากหน้าแก้ไขสินค้า',
          stockAfter: m.stockAfter,
          actorType: 'admin',
          actorId: check.payload?.sub ?? null,
        })),
      });
    }
  } else if (Object.keys(data).length > 0) {
    await prisma.product.update({ where: { id }, data });
  }

  const updated = await prisma.product.findUnique({
    where: { id },
    include: {
      variants: { orderBy: { sortOrder: 'asc' } },
      tags: { include: { tag: true } },
    },
  });
  return NextResponse.json({
    id: updated!.id,
    variantCleanup,
    name: updated!.name,
    slug: updated!.slug,
    description: updated!.description,
    imageUrl: updated!.imageUrl,
    isActive: updated!.isActive,
    isFeatured: updated!.isFeatured,
    tags: updated!.tags.map((pt) => ({ id: pt.tag.id, name: pt.tag.name, slug: pt.tag.slug })),
    variants: updated!.variants.map(serializeVariant),
  });
}

/**
 * PATCH /api/v1/admin/products/[id] — PARTIAL update for the quick surface
 * (products:write).
 *
 * Why a second verb instead of reusing PUT: PUT treats the variants array as
 * the complete set and purges rows the payload omits. A quick form that posts
 * one edited package through PUT would delete every other package. Here a
 * missing row is simply not touched — only rows carrying an `id` (or new rows
 * with no `id`) are written.
 *
 * Body (all optional):
 *   { name, sku, description, shortDescription, imageUrl, categoryId,
 *     isActive, isFeatured, tagIds,
 *     variants: [{ id?, label?, price?, cost?, memberPrice?, dealerPrice?,
 *                  stock?, isActive?, expectedUpdatedAt? }] }
 *
 * `expectedUpdatedAt` (ISO, as GET returns it) turns the write into a
 * compare-and-swap: the row is updated only when `updatedAt` still matches,
 * inside the transaction. Two editors holding the same snapshot therefore get
 * one 200 and one 409 STALE_VARIANT, never a lost price change.
 *   stock changes land in StockMove (`product_quick_edit`).
 */
export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:write');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const { id } = await ctx.params;

  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!existing) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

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

  const data: {
    name?: string;
    sku?: string | null;
    description?: string | null;
    shortDescription?: string | null;
    imageUrl?: string | null;
    categoryId?: string;
    isActive?: boolean;
    isFeatured?: boolean;
    tags?: { deleteMany: Record<string, never>; create: { tagId: string }[] };
  } = {};

  if (b['name'] !== undefined) {
    const name = typeof b['name'] === 'string' ? boundedText(b['name'], MAX_PRODUCT_NAME) : '';
    if (!name) return NextResponse.json({ error: 'NAME_REQUIRED' }, { status: 400 });
    data.name = name;
  }
  if (b['sku'] !== undefined) {
    const skuParse = normalizeSku(b['sku']);
    if (!skuParse.ok) return NextResponse.json({ error: 'INVALID_SKU' }, { status: 400 });
    if (skuParse.value !== null) {
      const clash = await prisma.product.findUnique({
        where: { sku: skuParse.value },
        select: { id: true },
      });
      if (clash && clash.id !== id) {
        return NextResponse.json({ error: 'SKU_TAKEN' }, { status: 409 });
      }
    }
    data.sku = skuParse.value;
  }
  if (typeof b['description'] === 'string' || b['description'] === null) {
    data.description =
      typeof b['description'] === 'string'
        ? boundedText(b['description'], MAX_PRODUCT_TEXT)
        : null;
  }
  if (b['shortDescription'] === null) {
    data.shortDescription = null;
  } else if (typeof b['shortDescription'] === 'string') {
    const v = normalizeProductShortDescription(b['shortDescription']);
    data.shortDescription = v === '' ? null : v;
  }
  if (b['imageUrl'] === null) {
    data.imageUrl = null;
  } else if (typeof b['imageUrl'] === 'string' && b['imageUrl'].startsWith('/')) {
    data.imageUrl = b['imageUrl'];
  }
  if (typeof b['categoryId'] === 'string' && b['categoryId'] !== '') {
    const cat = await prisma.category.findUnique({ where: { id: b['categoryId'] } });
    if (!cat) return NextResponse.json({ error: 'CATEGORY_NOT_FOUND' }, { status: 400 });
    data.categoryId = b['categoryId'];
  }
  if (typeof b['isActive'] === 'boolean') data.isActive = b['isActive'];
  if (typeof b['isFeatured'] === 'boolean') data.isFeatured = b['isFeatured'];
  if (b['tagIds'] !== undefined) {
    if (!Array.isArray(b['tagIds'])) {
      return NextResponse.json({ error: 'INVALID_TAGS' }, { status: 400 });
    }
    const ids = [
      ...new Set((b['tagIds'] as unknown[]).filter((x): x is string => typeof x === 'string')),
    ];
    const valid = await prisma.tag.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (valid.length !== ids.length) {
      return NextResponse.json({ error: 'TAG_NOT_FOUND' }, { status: 400 });
    }
    data.tags = { deleteMany: {}, create: ids.map((tagId) => ({ tagId })) };
  }

  // ── Package rows: update what is addressed, create what is new, delete
  //    NOTHING. Deletion stays on PUT, which is the full-set editor.
  type VariantPatchFields = {
    label?: string;
    price?: number;
    costThb?: number | null;
    memberPrice?: number | null;
    dealerPrice?: number | null;
    stock?: number;
    isActive?: boolean;
  };
  type VariantPatch = {
    id: string;
    expected: Date | null;
    beforeStock: number;
    data: VariantPatchFields;
  };
  const variantUpdates: VariantPatch[] = [];
  const variantCreates: {
    label: string;
    price: number;
    stock: number;
    cost: number | null;
    memberPrice: number | null;
    dealerPrice: number | null;
    isActive: boolean;
  }[] = [];

  if (b['variants'] !== undefined) {
    if (!Array.isArray(b['variants'])) {
      return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
    }
    if (b['variants'].length > MAX_VARIANTS_PER_PRODUCT) {
      return NextResponse.json(
        { error: 'TOO_MANY_VARIANTS', max: MAX_VARIANTS_PER_PRODUCT },
        { status: 400 },
      );
    }
    const rows = await prisma.productVariant.findMany({
      where: { productId: id },
      select: { id: true, stock: true },
    });
    const stockById = new Map(rows.map((r) => [r.id, r.stock]));

    for (const raw of b['variants'] as Record<string, unknown>[]) {
      const variantId =
        typeof raw['id'] === 'string' && raw['id'].trim() !== '' ? raw['id'].trim() : null;
      // A row id that belongs to another product is stale editor state.
      if (variantId !== null && !stockById.has(variantId)) {
        return NextResponse.json({ error: 'VARIANT_NOT_FOUND' }, { status: 409 });
      }

      if (variantId === null) {
        const created = parseNewVariant(raw);
        if (!created) return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
        variantCreates.push(created);
        continue;
      }

      const fields: VariantPatchFields = {};
      if (raw['label'] !== undefined) {
        const label = typeof raw['label'] === 'string' ? boundedText(raw['label'], 200) : '';
        if (!label) return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
        fields.label = label;
      }
      if (raw['price'] !== undefined) {
        const price = Number(raw['price']);
        if (!Number.isFinite(price) || price < 0) {
          return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
        }
        fields.price = price;
      }
      for (const key of ['cost', 'memberPrice', 'dealerPrice'] as const) {
        if (raw[key] === undefined) continue;
        const parsed = parseTierPrice(raw[key]);
        if (!parsed.ok) return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
        if (key === 'cost') fields.costThb = parsed.value;
        else if (key === 'memberPrice') fields.memberPrice = parsed.value;
        else fields.dealerPrice = parsed.value;
      }
      if (raw['stock'] !== undefined) {
        const stock = Number(raw['stock']);
        if (!Number.isInteger(stock) || stock < 0) {
          return NextResponse.json({ error: 'INVALID_VARIANT' }, { status: 400 });
        }
        fields.stock = stock;
      }
      if (typeof raw['isActive'] === 'boolean') fields.isActive = raw['isActive'];

      let expected: Date | null = null;
      if (raw['expectedUpdatedAt'] !== undefined && raw['expectedUpdatedAt'] !== null) {
        const parsed = new Date(String(raw['expectedUpdatedAt']));
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json({ error: 'INVALID_EXPECTED_UPDATED_AT' }, { status: 400 });
        }
        expected = parsed;
      }

      // Nothing but a stale token is not an edit — ignore, do not bump updatedAt.
      if (Object.keys(fields).length === 0) continue;
      variantUpdates.push({
        id: variantId,
        expected,
        beforeStock: stockById.get(variantId) ?? 0,
        data: fields,
      });
    }
  }

  const touchedProduct = Object.keys(data).length > 0;
  if (!touchedProduct && variantUpdates.length === 0 && variantCreates.length === 0) {
    return NextResponse.json({ error: 'NOTHING_TO_UPDATE' }, { status: 400 });
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        for (const update of variantUpdates) {
          // Compare-and-swap on updatedAt: the conditional updateMany is the
          // race guard, not a read-then-write that two requests can interleave.
          const { count } = await tx.productVariant.updateMany({
            where: {
              id: update.id,
              productId: id,
              ...(update.expected ? { updatedAt: update.expected } : {}),
            },
            data: update.data,
          });
          if (count === 0) throw new StaleVariantError(update.id);

          const newStock = update.data.stock;
          if (typeof newStock === 'number' && newStock !== update.beforeStock) {
            await tx.stockMove.create({
              data: {
                variantId: update.id,
                delta: newStock - update.beforeStock,
                reason: newStock > update.beforeStock ? 'restock' : 'adjust',
                refType: 'product_quick_edit',
                note: 'ปรับสต๊อกจากการแก้ไขสินค้าด่วน',
                stockAfter: newStock,
                actorType: 'admin',
                actorId: check.payload?.sub ?? null,
              },
            });
          }
        }
        for (const created of variantCreates) {
          await tx.productVariant.create({
            data: {
              productId: id,
              label: created.label,
              price: created.price,
              memberPrice: created.memberPrice,
              dealerPrice: created.dealerPrice,
              stock: created.stock,
              costThb: created.cost,
              isActive: created.isActive,
            },
          });
        }
        if (touchedProduct) {
          await tx.product.update({ where: { id }, data });
        }
        await writeAuditLog({
          actorType: 'admin',
          actorId: check.payload?.sub ?? 'unknown',
          actorEmail: check.payload?.email ?? '',
          action: 'product.update',
          tableName: 'Product',
          recordId: id,
          metadata: {
            fields: Object.keys(data),
            variantsUpdated: variantUpdates.length,
            variantsCreated: variantCreates.length,
          },
          tx,
        });
      },
      { timeout: 15000 },
    );
  } catch (e) {
    if (e instanceof StaleVariantError) {
      return NextResponse.json(
        { error: 'STALE_VARIANT', variantId: e.variantId },
        { status: 409 },
      );
    }
    if (isUniqueViolation(e, 'sku')) {
      return NextResponse.json({ error: 'SKU_TAKEN' }, { status: 409 });
    }
    console.error('[admin products] quick update failed', id, e);
    return NextResponse.json({ error: 'UPDATE_FAILED' }, { status: 500 });
  }

  const updated = await prisma.product.findUnique({
    where: { id },
    include: { variants: { orderBy: { sortOrder: 'asc' } } },
  });
  return NextResponse.json({
    id: updated!.id,
    name: updated!.name,
    slug: updated!.slug,
    isActive: updated!.isActive,
    variants: updated!.variants.map(serializeVariant),
  });
}

/**
 * DELETE /api/v1/admin/products/[id] — PERMANENT hard delete (products:delete).
 *
 * This used to be a soft-archive (isActive: false), which is why the client
 * could never actually remove a test product — it just got hidden. It is now
 * a real delete: the product, its variants and its unused gift codes are
 * destroyed in one transaction, guarded so we never pull a variant out from
 * under an in-flight order.
 *
 * Order history and every money total survive: the purge DETACHES each
 * historical `OrderItem` (variantId → null, migration
 * 20261025150000_nullable_catalog_variant_links) instead of deleting it, and
 * every rendered field is an FK-free snapshot — so a past order still renders
 * and totals correctly after the product row is gone. Delivered gift codes
 * survive the same way.
 * See src/lib/catalogPurge.ts for the full guard + delete order.
 */
export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const token = bearer(req);
  if (!token) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const check = await checkPermission(token, 'products:delete');
  if (!check.allowed) {
    return NextResponse.json({ error: check.error ?? 'FORBIDDEN' }, { status: 403 });
  }
  const actor = check.payload!;
  const { id } = await ctx.params;
  const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;

  const result = await purgeProduct({
    productId: id,
    actor: { sub: actor.sub, email: actor.email },
    ipAddress,
  });

  if (result.ok) {
    return NextResponse.json({ ok: true, name: result.name, counts: result.counts });
  }
  switch (result.error) {
    case 'NOT_FOUND':
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    case 'IN_FLIGHT_ORDER':
      return NextResponse.json(
        { error: 'IN_FLIGHT_ORDER', orderNumbers: result.orderNumbers },
        { status: 409 },
      );
    case 'ORPHANED_RESERVED_CODE':
      return NextResponse.json(
        { error: 'ORPHANED_RESERVED_CODE', count: result.count },
        { status: 409 },
      );
    default:
      // PURGE_FAILED carries the caught server message so the admin sees the
      // real cause in the toast instead of digging in server logs.
      return NextResponse.json(
        { error: 'PURGE_FAILED', detail: result.detail ?? 'unknown error' },
        { status: 500 },
      );
  }
}
