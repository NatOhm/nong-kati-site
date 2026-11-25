#!/usr/bin/env node
/**
 * Restore the catalog fixtures the browser specs name explicitly:
 * `hbo-max-7-4k-4` ("HBO Max 7 วัน 4K", home/search assertions) and
 * `hbo-max-7-4k` (the smoke checkout walk). The local/dev database had them
 * purged, so those specs failed for a missing row rather than for anything
 * they test, on BOTH engines.
 *
 * Also seeds `e2e-sold-out` — the deterministic sold-out card the iOS
 * long-press check needs (ios-safari.spec.ts looks for the `ดูสินค้า` link,
 * which only the stock === 0 branch of SearchProductCard renders). It is
 * created with zero gift codes so its stock can only read 0, and the spec
 * addresses it by query (`?q=e2e-sold-out`) because the catalog sinks sold-out
 * products below every purchasable one.
 *
 * All fixtures are `isFeatured: false` on purpose: the homepage featured grid
 * is `isFeatured && isActive` ordered by newest, so a featured fixture would
 * put a test product at the top of the storefront — and into any review
 * screenshot taken afterwards. Everything here is local/dev data; never run it
 * against production.
 *
 * Stock on the product page is the count of *available gift codes*, not the
 * `ProductVariant.stock` column (see getProductBySlug → _count.giftCodes), so
 * a variant with the column at 5 and no codes still renders "สินค้าหมด" and
 * never shows the add-to-cart button. This seeds encrypted codes and keeps the
 * column in step with them.
 *
 * Idempotent: upserts by slug and only tops codes up when they are missing.
 * Run: npx tsx scripts/seed-e2e-catalog.mjs   (it imports a .ts module)
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

// Same rule as playwright.config.ts: the test-runner process loads the app's
// own .env.local (existing process.env wins), because `npx tsx` does not.
// Without it the code-encryption key is missing and seeding dies half-way.
const envLocal = fileURLToPath(new URL('../.env.local', import.meta.url));
if (existsSync(envLocal)) process.loadEnvFile(envLocal);
import { encryptCode, hashCode } from '../src/lib/crypto/giftCode.ts';

const p = new PrismaClient();

const PRODUCT = {
  name: 'HBO Max 7 วัน 4K',
  slug: 'hbo-max-7-4k-4',
  sku: 'E2E-HBO-74K4',
  shortDescription: 'fixture for the browser suite',
  isActive: true,
  isFeatured: false,
};

const VARIANTS = [
  { label: '1 วัน', price: 25, sortOrder: 0 },
  { label: '7 วัน 4K (÷4)', price: 89, sortOrder: 1 },
  { label: '30 วัน', price: 219, sortOrder: 2 },
  { label: '1 เดือน', price: 249, sortOrder: 3 },
];

const CODES_PER_VARIANT = 5;

async function ensureCodes(variantId, want = CODES_PER_VARIANT) {
  const have = await p.giftCode.count({ where: { variantId, status: 'available' } });
  if (have < want) {
    const data = [];
    for (let i = have; i < want; i++) {
      const plain = `E2E-${variantId.slice(-6)}-${Date.now().toString(36)}-${i}`.toUpperCase();
      const { ciphertext, nonce } = encryptCode(plain);
      data.push({
        variantId,
        codeEncrypted: ciphertext,
        nonce,
        codeHash: hashCode(plain),
        status: 'available',
      });
    }
    await p.giftCode.createMany({ data });
  }
  return p.giftCode.count({ where: { variantId, status: 'available' } });
}

async function syncStock(variantId) {
  const available = await ensureCodes(variantId);
  await p.productVariant.update({
    where: { id: variantId },
    data: { stock: available, isActive: true },
  });
  return available;
}

try {
  // Reuse a category that already exists. Creating one would add a tile to the
  // homepage category grid (one extra row ≈120px) and change the storefront for
  // every screenshot taken after seeding — the fixture must not edit the shop.
  const category =
    (await p.category.findFirst({ where: { slug: 'video-streaming' } })) ??
    (await p.category.findFirst({ orderBy: { sortOrder: 'asc' } }));
  if (!category) throw new Error('seed-e2e-catalog: no category exists to attach the fixtures to');

  const product = await p.product.upsert({
    where: { slug: PRODUCT.slug },
    update: { ...PRODUCT, categoryId: category.id },
    create: { ...PRODUCT, categoryId: category.id },
  });

  for (const v of VARIANTS) {
    const existing = await p.productVariant.findFirst({
      where: { productId: product.id, label: v.label },
    });
    const variant =
      existing ??
      (await p.productVariant.create({
        data: { productId: product.id, label: v.label, price: v.price, sortOrder: v.sortOrder },
      }));
    await syncStock(variant.id);
  }

  console.log(`fixture ready: ${PRODUCT.slug} (${product.id})`);

  // Second slug the smoke checkout spec walks (`/product/hbo-max-7-4k`).
  const second = await p.product.upsert({
    where: { slug: 'hbo-max-7-4k' },
    update: { isActive: true, categoryId: category.id },
    create: {
      name: 'HBO Max 7 วัน 4K',
      slug: 'hbo-max-7-4k',
      sku: 'E2E-HBO-74K',
      shortDescription: 'fixture for the browser suite',
      isActive: true,
      isFeatured: false,
      categoryId: category.id,
    },
  });
  const secondVariant =
    (await p.productVariant.findFirst({ where: { productId: second.id } })) ??
    (await p.productVariant.create({
      data: { productId: second.id, label: '7 วัน 4K', price: 89, sortOrder: 0 },
    }));
  const secondStock = await syncStock(secondVariant.id);
  console.log(`fixture ready: ${second.slug} (${second.id}) stock=${secondStock}`);

  // Deterministic sold-out card: active, one variant, NO gift codes, and not
  // featured (a featured fixture would head the homepage's newest-featured
  // grid). The page's stock is the available-code count, so it can never drift
  // to "พร้อมส่ง" while the fixture is in place.
  const soldOut = await p.product.upsert({
    where: { slug: 'e2e-sold-out' },
    update: { isActive: true, isFeatured: false, categoryId: category.id },
    create: {
      name: 'E2E สินค้าหมด (ทดสอบ)',
      slug: 'e2e-sold-out',
      sku: 'E2E-SOLDOUT',
      shortDescription: 'fixture for the sold-out card branch',
      isActive: true,
      isFeatured: false,
      categoryId: category.id,
    },
  });
  const soldOutVariant =
    (await p.productVariant.findFirst({ where: { productId: soldOut.id } })) ??
    (await p.productVariant.create({
      data: { productId: soldOut.id, label: 'หมดสต็อก', price: 99, sortOrder: 0 },
    }));
  // A queryable alias, because the catalog sinks sold-out products below every
  // purchasable one (`byAvailability` wraps every sort), so on a catalogue this
  // size the card can never appear on page 1 of /search. `?q=e2e-sold-out`
  // narrows the listing to exactly this fixture instead of relying on rank.
  await p.productAlias.upsert({
    where: { productId_alias: { productId: soldOut.id, alias: 'e2e-sold-out' } },
    update: {},
    create: { productId: soldOut.id, alias: 'e2e-sold-out' },
  });
  // Column at 0 AND no codes: the card reads stock from codes, the column is
  // kept honest for anything that reads it.
  await p.productVariant.update({ where: { id: soldOutVariant.id }, data: { stock: 0 } });
  console.log(
    `fixture ready: ${soldOut.slug} (${soldOut.id}) availableCodes=${await p.giftCode.count({ where: { variantId: soldOutVariant.id, status: 'available' } })}`,
  );
} finally {
  await p.$disconnect();
}
