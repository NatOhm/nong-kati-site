#!/usr/bin/env node
/**
 * Seed a STAGING / UAT database with synthetic demonstration data.
 *
 * What it creates (nothing else is touched):
 *   1. one category  `cat-uat-demo`            — "สินค้าทดสอบ (UAT)"
 *   2. five demo products with variants        — prices, stock, encrypted gift codes
 *   3. three delivery templates                — email / credential pair / URL
 *   4. five demo orders                        — one per everyday status
 *   5. the `manual-transfer` SiteSetting       — clearly-labelled FAKE account
 *
 * Why this script instead of `prisma db seed`: `prisma/seed.ts` carries the real
 * 38-product catalogue (upserts by slug, safe but real copy), while
 * `prisma/seed-nongkatistore.ts` DELETES the catalogue first. Neither is a good
 * UAT fixture set: the client needs stock that can be sold out, orders in every
 * state, and templates to open — all synthetic, all removable.
 *
 * SAFETY — this refuses to run against production, twice over:
 *   · `NK_STAGING_SEED=1` must be set explicitly (no accidental `npx tsx …`)
 *   · the database name in DATABASE_URL must NOT be the production one
 * Every write is an upsert on a stable key, so re-running is idempotent and
 * only tops stock codes up. Nothing is ever deleted.
 *
 * Run (staging DB, from the app directory):
 *   NK_STAGING_SEED=1 DATABASE_URL='mysql://…' npx tsx scripts/seed-staging.mjs
 *
 * Gift codes are encrypted with the SAME key the app uses
 * (NK_GIFT_CODE_ENCRYPTION_KEY / NK_GIFT_CODE_ACTIVE_KEY_VERSION), so the
 * staging secret set must be present when this runs — codes written with a
 * different key decrypt to garbage on delivery.
 */

import { PrismaClient } from '@prisma/client';

import { encryptCode, hashCode } from '../src/lib/crypto/giftCode.ts';
import { contentHash } from '../src/lib/deliveryTemplate.ts';

const PRODUCTION_DB_NAMES = ['nongka_nongkati_nongkatistore'];
const LOG_PREFIX = '[staging-seed]';

function refuse(message) {
  console.error(`${LOG_PREFIX} REFUSED: ${message}`);
  process.exit(2);
}

const databaseUrl = process.env.DATABASE_URL ?? '';
if (!databaseUrl) refuse('DATABASE_URL is not set.');
if (process.env.NK_STAGING_SEED !== '1') {
  refuse('set NK_STAGING_SEED=1 to confirm this is a staging/UAT database.');
}
for (const name of PRODUCTION_DB_NAMES) {
  if (databaseUrl.includes(name)) refuse(`DATABASE_URL points at the production database (${name}).`);
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

const CATEGORY = { id: 'cat-uat-demo', slug: 'uat-demo', name: 'สินค้าทดสอบ (UAT)', icon: 'FlaskConical' };

/** A demo product: stable slug/id so re-runs update instead of duplicating. */
const PRODUCTS = [
  {
    slug: 'uat-streaming-30d',
    name: 'UAT Streaming 30 วัน (ข้อมูลทดสอบ)',
    short: 'สินค้าจำลองสำหรับทดสอบการขาย — ไม่ใช่สินค้าจริง',
    variants: [
      { label: '1 เครื่อง', price: '199.00', stock: 25 },
      { label: '4 เครื่อง', price: '399.00', stock: 12 },
    ],
  },
  {
    slug: 'uat-music-family-30d',
    name: 'UAT Music Family 30 วัน (ข้อมูลทดสอบ)',
    short: 'แพ็กเกจครอบครัวสำหรับทดสอบการส่งมอบแบบหลายช่องทาง',
    variants: [{ label: 'Family 6 คน', price: '249.00', stock: 18 }],
  },
  {
    slug: 'uat-design-pro-1y',
    name: 'UAT Design Pro 1 ปี (ข้อมูลทดสอบ)',
    short: 'ไว้ทดสอบสินค้าราคาสูงและรอบส่งมอบยาว',
    variants: [{ label: '1 ปี', price: '1290.00', stock: 6 }],
  },
  {
    slug: 'uat-video-premium-30d',
    name: 'UAT Video Premium 30 วัน (ข้อมูลทดสอบ)',
    short: 'สต็อกใกล้หมด — ใช้ทดสอบสถานะ "สินค้าใกล้หมด" และ "สินค้าหมด"',
    variants: [
      { label: '1 เดือน', price: '159.00', stock: 2 },
      { label: '3 เดือน (หมดสต็อก)', price: '429.00', stock: 0 },
    ],
  },
  {
    slug: 'uat-office-family-1y',
    name: 'UAT Office Family 1 ปี (ข้อมูลทดสอบ)',
    short: 'ใช้ทดสอบการแก้ไขราคา/สต็อกในหน้าแคตตาล็อก',
    variants: [{ label: 'Family 6 คน / 1 ปี', price: '1890.00', stock: 9 }],
  },
];

const CODES_PER_VARIANT = 10;

/** Three shapes the client will actually meet: 1 destination, 2 credentials, 1 URL. */
const TEMPLATES = [
  {
    productSlug: 'uat-streaming-30d',
    variantLabel: null,
    name: 'อีเมล + รหัสผ่าน (ทดสอบ)',
    content: {
      deliveryMethod: 'email',
      fields: [
        { key: 'fld_uat000000001', label: 'อีเมลที่ใช้เข้า', type: 'email', required: true },
        { key: 'fld_uat000000002', label: 'รหัสผ่าน', type: 'password', required: true },
        { key: 'fld_uat000000003', label: 'วันหมดอายุ', type: 'text', required: false },
      ],
      header: 'บัญชี UAT ของคุณ (ข้อมูลทดสอบ)',
      instructions: 'ข้อมูลนี้เป็นข้อมูลทดสอบสำหรับ UAT เท่านั้น ไม่ใช่บัญชีจริง',
    },
  },
  {
    productSlug: 'uat-music-family-30d',
    variantLabel: 'Family 6 คน',
    name: 'ลิงก์เชิญเข้ากลุ่ม (ทดสอบ)',
    content: {
      deliveryMethod: 'url',
      fields: [{ key: 'fld_uat000000004', label: 'ลิงก์เชิญ', type: 'url', required: true }],
      header: 'ลิงก์เชิญสำหรับ UAT',
      instructions: 'เปิดลิงก์นี้ได้เฉพาะในสภาพแวดล้อมทดสอบ',
    },
  },
  {
    productSlug: 'uat-design-pro-1y',
    variantLabel: null,
    name: 'บัญชีแชร์ (ทดสอบ)',
    content: {
      deliveryMethod: 'code',
      fields: [
        { key: 'fld_uat000000005', label: 'ชื่อผู้ใช้', type: 'text', required: true },
        { key: 'fld_uat000000006', label: 'รหัสผ่าน', type: 'password', required: true },
      ],
      header: 'บัญชี UAT (ข้อมูลทดสอบ)',
      instructions: 'ใช้ทดสอบการส่งมอบแบบบัญชีแชร์เท่านั้น',
    },
  },
];

const ORDER_STATUSES = ['pending_payment', 'payment_confirmed', 'code_delivered', 'completed', 'cancelled'];

const MANUAL_TRANSFER = {
  enabled: true,
  accountName: 'บัญชีทดสอบ UAT — ห้ามโอนเงินจริง',
  accountNumber: '0000000000',
  accountType: 'promptpay',
  bankName: null,
  qrImageUrl: null,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Seed a product plus its variants and gift codes; returns variant rows by label. */
async function seedProduct(prisma, spec) {
  const product = await prisma.product.upsert({
    where: { slug: spec.slug },
    update: {
      name: spec.name,
      shortDescription: spec.short,
      description: spec.short,
      categoryId: CATEGORY.id,
      isActive: true,
      // Deliberately NOT featured: a demo product must never surface on a
      // storefront screenshot the client forwards to anyone.
      isFeatured: false,
    },
    create: {
      id: `stg-${spec.slug}`,
      name: spec.name,
      slug: spec.slug,
      sku: `UAT-${spec.slug.toUpperCase().slice(0, 12)}`,
      shortDescription: spec.short,
      description: spec.short,
      categoryId: CATEGORY.id,
      isActive: true,
      isFeatured: false,
    },
  });

  const variants = {};
  for (const [index, variantSpec] of spec.variants.entries()) {
    const variant = await prisma.productVariant.upsert({
      where: { id: `stg-${spec.slug}-${index}` },
      update: { label: variantSpec.label, price: variantSpec.price, stock: variantSpec.stock, isActive: true, sortOrder: index },
      create: {
        id: `stg-${spec.slug}-${index}`,
        productId: product.id,
        label: variantSpec.label,
        price: variantSpec.price,
        stock: variantSpec.stock,
        isActive: true,
        sortOrder: index,
      },
    });
    variants[variantSpec.label] = variant;

    // Stock is only sellable when deliverable codes exist (src/lib/promotions.ts
    // gates every line on min(stock, available codes)). Top up, never replace.
    const available = await prisma.giftCode.count({ where: { variantId: variant.id, status: 'available' } });
    const missing = Math.max(0, Math.min(CODES_PER_VARIANT, variantSpec.stock) - available);
    if (missing > 0) {
      const rows = Array.from({ length: missing }, (_, i) => {
        const plain = `UAT-${spec.slug.toUpperCase().slice(0, 8)}-${index}-${Date.now().toString(36).toUpperCase()}-${i}`;
        const { ciphertext, nonce, keyVersion } = encryptCode(plain);
        return {
          variantId: variant.id,
          codeEncrypted: ciphertext,
          nonce,
          keyVersion,
          codeHash: hashCode(plain),
          status: 'available',
        };
      });
      await prisma.giftCode.createMany({ data: rows });
    }
  }

  return { product, variants };
}

async function seedTemplate(prisma, spec, productId, variantId, adminId) {
  const scopeKey = variantId ? `variant:${variantId}` : `product:${productId}`;
  const content = {
    deliveryMethod: spec.content.deliveryMethod,
    destinationKey: spec.content.fields[0].key,
    header: spec.content.header,
    fields: spec.content.fields,
    instructions: spec.content.instructions,
  };
  const hash = await contentHash(content);

  const template = await prisma.deliveryTemplate.upsert({
    where: { scopeKey_name: { scopeKey, name: spec.name } },
    update: { isArchived: false, updatedById: adminId },
    create: {
      productId,
      variantId,
      scopeKey,
      name: spec.name,
      currentVersion: 1,
      createdById: adminId,
      updatedById: adminId,
    },
  });

  await prisma.deliveryTemplateVersion.upsert({
    where: { templateId_version: { templateId: template.id, version: 1 } },
    update: {},
    create: {
      templateId: template.id,
      version: 1,
      deliveryMethod: content.deliveryMethod,
      destinationKey: content.destinationKey,
      header: content.header,
      fields: content.fields,
      instructions: content.instructions,
      contentHash: hash,
      createdById: adminId,
    },
  });
}

/** One demo order per everyday status, itemised with reconciled totals. */
async function seedOrders(prisma, demoVariants) {
  let index = 0;
  for (const status of ORDER_STATUSES) {
    index += 1;
    const source = demoVariants[index % demoVariants.length];
    const unitPrice = Number(source.variant.price);
    const orderNumber = `UAT-2026-${String(index).padStart(4, '0')}`;
    const quantity = 1;

    const existing = await prisma.order.findUnique({ where: { orderNumber }, select: { id: true } });
    if (existing) continue;

    const order = await prisma.order.create({
      data: {
        orderNumber,
        customerEmail: `uat.buyer${index}@example.test`,
        customerPhone: '0800000000',
        status,
        paymentMethod: 'manual-transfer',
        subtotalThb: unitPrice * quantity,
        vatAmountThb: 0,
        totalAmountThb: unitPrice * quantity,
        tosAcceptedAt: new Date(),
        tosVersion: 'uat',
        notes: 'ข้อมูลทดสอบ UAT — ไม่มีการชำระเงินจริง',
        confirmationUuid: `stg-uat-order-${index}`,
        ...(status === 'completed' ? { completedAt: new Date() } : {}),
        items: {
          create: [
            {
              variantId: source.variant.id,
              productNameTh: source.productNameTh,
              productNameEn: source.productNameEn,
              skuCode: `UAT-${index}`,
              denominationThb: unitPrice,
              quantity,
              unitPriceThb: unitPrice,
              unitPriceExVat: unitPrice,
              unitVatAmount: 0,
              lineTotalThb: unitPrice * quantity,
              finalLineTotalThb: unitPrice * quantity,
              finalLineExVat: unitPrice * quantity,
              finalLineVatAmount: 0,
              deliveryStatus: status === 'code_delivered' || status === 'completed' ? 'delivered' : 'pending',
              ...(status === 'code_delivered' || status === 'completed' ? { deliveredAt: new Date() } : {}),
            },
          ],
        },
      },
      select: { id: true },
    });
    console.log(`${LOG_PREFIX} order ${orderNumber} (${status}) → ${order.id}`);
  }
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const prisma = new PrismaClient();
  try {
    const host = new URL(databaseUrl.replace(/^mysql:\/\//, 'http://')).host;
    console.log(`${LOG_PREFIX} target host: ${host}`);

    await prisma.category.upsert({
      where: { slug: CATEGORY.slug },
      update: { name: CATEGORY.name, icon: CATEGORY.icon },
      create: { id: CATEGORY.id, slug: CATEGORY.slug, name: CATEGORY.name, icon: CATEGORY.icon, sortOrder: 900 },
    });
    console.log(`${LOG_PREFIX} category ${CATEGORY.slug} ✔`);

    const demoVariants = [];
    for (const spec of PRODUCTS) {
      const { product, variants } = await seedProduct(prisma, spec);
      let codes = 0;
      for (const variant of Object.values(variants)) {
        demoVariants.push({ productNameTh: product.name, productNameEn: product.name, variant });
        codes += await prisma.giftCode.count({ where: { variantId: variant.id, status: 'available' } });
      }
      console.log(`${LOG_PREFIX} product ${spec.slug}: ${Object.keys(variants).length} variants, ${codes} available codes ✔`);
    }

    // Templates are authored by an operator account; fall back to a stable id so
    // the seed also works before `create-admin` has run.
    const admin = await prisma.adminUser.findFirst({ where: { role: 'super_admin' }, select: { id: true } });
    const adminId = admin?.id ?? 'stg-uat-operator';
    for (const spec of TEMPLATES) {
      const productRow = await prisma.product.findUnique({ where: { slug: spec.productSlug } });
      if (!productRow) throw new Error(`template target product missing: ${spec.productSlug}`);
      const variantRow = spec.variantLabel
        ? await prisma.productVariant.findFirst({ where: { productId: productRow.id, label: spec.variantLabel } })
        : null;
      if (spec.variantLabel && !variantRow) throw new Error(`template target variant missing: ${spec.variantLabel}`);
      await seedTemplate(prisma, spec, productRow.id, variantRow?.id ?? null, adminId);
      console.log(`${LOG_PREFIX} template "${spec.name}" ✔`);
    }

    await seedOrders(prisma, demoVariants);

    await prisma.siteSetting.upsert({
      where: { key: 'manual-transfer' },
      update: { value: JSON.stringify(MANUAL_TRANSFER) },
      create: { key: 'manual-transfer', value: JSON.stringify(MANUAL_TRANSFER) },
    });
    console.log(`${LOG_PREFIX} manual-transfer SiteSetting (FAKE account) ✔`);

    const counts = {
      products: await prisma.product.count({ where: { slug: { startsWith: 'uat-' } } }),
      orders: await prisma.order.count({ where: { orderNumber: { startsWith: 'UAT-' } } }),
      templates: await prisma.deliveryTemplate.count({ where: { product: { slug: { startsWith: 'uat-' } } } }),
    };
    console.log(`${LOG_PREFIX} done: ${counts.products} demo products, ${counts.orders} demo orders, ${counts.templates} templates`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} FAILED:`, err);
  process.exit(1);
});
