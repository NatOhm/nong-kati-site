/**
 * Desktop Correction 01 — synthetic fixture for the last two functional gaps.
 *
 * Task 3 of the closure brief: the isolated database has no active promotion
 * and no sellable inventory, so the banner composition and the cart → checkout
 * route could not be verified. This script adds exactly those two things to the
 * LOCAL test database (`nk_itest_giftcode`, 127.0.0.1) and nothing else:
 *
 *   1. SiteSetting `promoBanner` — enabled, with a headline, body and CTA.
 *   2. Two available gift codes on the first variant of one featured product,
 *      plus the matching `stock` increment and `StockMove` row.
 *
 * Codes are encrypted with the same AES-256-GCM scheme the app uses
 * (`src/lib/crypto/giftCode.ts`), with the key from `.env.local`, so the rows
 * are valid inventory rather than placeholders.
 *
 * Safety:
 *   · refuses to run unless DATABASE_URL points at 127.0.0.1/localhost;
 *   · refuses to run when NODE_ENV is production;
 *   · writes only the rows listed above and prints their ids;
 *   · `node fixture.cjs --clean` removes those rows, restores the stock it
 *     added and turns the banner off again.
 *
 * Usage (from the worktree):
 *   node docs/review/desktop-correction-01/tools/fixture.cjs
 *   node docs/review/desktop-correction-01/tools/fixture.cjs --clean
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '../../../..');
const envPath = path.join(root, '.env.local');

function loadEnv() {
  if (!fs.existsSync(envPath)) throw new Error('.env.local not found at ' + envPath);
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2];
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
loadEnv();

const url = process.env.DATABASE_URL ?? '';
if (process.env.NODE_ENV === 'production') {
  throw new Error('refusing to run with NODE_ENV=production');
}
if (!/[@/](127\.0\.0\.1|localhost)[:/]/.test(url)) {
  throw new Error('refusing to run: DATABASE_URL is not a local database');
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const PROMO = {
  enabled: true,
  headline: 'ดูหนัง ดูซีรีส์ ได้แบบจุใจ',
  body: 'ข้อมูลทดสอบ Desktop Correction 01 — ไม่ใช่แคมเปญจริง',
  ctaLabel: 'ดูสินค้า',
  ctaHref: '/search',
  tone: 'coral',
};
const CODE_PREFIX = 'DC01-SYNTH';
const NOTE = 'Desktop Correction 01 synthetic fixture';

/** Deterministic plaintext, so `--clean` can find its own rows by dedup hash. */
function codeFor(suffix, n) {
  return `${CODE_PREFIX}-${suffix}-${n}`;
}

function encrypt(plain) {
  const hex = process.env.NK_GIFT_CODE_ENCRYPTION_KEY;
  if (!/^[0-9a-fA-F]{64}$/.test(hex ?? '')) {
    throw new Error('NK_GIFT_CODE_ENCRYPTION_KEY missing or malformed in .env.local');
  }
  const keyVersion = process.env.NK_GIFT_CODE_ACTIVE_KEY_VERSION === '2' ? 2 : 1;
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(hex, 'hex'), nonce);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const ciphertext = Buffer.concat([encrypted, cipher.getAuthTag()]);
  const codeHash = crypto.createHash('sha256').update(plain.trim().toUpperCase()).digest();
  return { ciphertext, nonce, codeHash, keyVersion };
}

async function seed() {
  const bento = await prisma.siteSetting.upsert({
    where: { key: 'promoBanner' },
    create: { key: 'promoBanner', value: JSON.stringify(PROMO) },
    update: { value: JSON.stringify(PROMO) },
    select: { key: true, updatedAt: true },
  });

  // The first featured product, in the same order the homepage shelf reads it.
  const product = await prisma.product.findFirst({
    where: { isFeatured: true, isActive: true },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      slug: true,
      name: true,
      variants: {
        orderBy: { sortOrder: 'asc' },
        select: { id: true, label: true, price: true, stock: true },
      },
    },
  });
  if (!product || product.variants.length === 0) throw new Error('no featured product with variants');
  const variant = product.variants[0];

  const suffix = variant.id.slice(-4).toUpperCase();

  const created = [];
  for (let i = 0; i < 2; i += 1) {
    const plain = codeFor(suffix, i + 1);
    const enc = encrypt(plain);
    const row = await prisma.giftCode.upsert({
      where: { codeHash: enc.codeHash },
      create: {
        variantId: variant.id,
        codeEncrypted: enc.ciphertext,
        nonce: enc.nonce,
        keyVersion: enc.keyVersion,
        codeHash: enc.codeHash,
        status: 'available',
      },
      update: { status: 'available', variantId: variant.id, reservedAt: null, deliveredAt: null },
      select: { id: true },
    });
    created.push(row.id);
  }

  // Stock must cover the codes: sellableStock = min(stock, available codes).
  const codes = await prisma.giftCode.count({
    where: { variantId: variant.id, status: 'available' },
  });
  if (variant.stock < codes) {
    const added = codes - variant.stock;
    const updated = await prisma.productVariant.update({
      where: { id: variant.id },
      data: { stock: { increment: added } },
      select: { stock: true },
    });
    await prisma.stockMove.create({
      data: {
        variantId: variant.id,
        delta: added,
        reason: 'restock',
        refType: 'manual',
        note: NOTE,
        stockAfter: updated.stock,
        actorType: 'admin',
        actorId: null,
      },
    });
    console.log(`stock ${variant.stock} → ${updated.stock} (+${added})`);
  }

  console.log(JSON.stringify({
    promotion: bento,
    product: { slug: product.slug, name: product.name },
    variant: { id: variant.id, label: variant.label, price: Number(variant.price) },
    codes: created.length,
    availableCodes: codes,
  }, null, 2));
}

async function clean() {
  const product = await prisma.product.findFirst({
    where: { isFeatured: true, isActive: true },
    orderBy: { createdAt: 'desc' },
    select: { variants: { orderBy: { sortOrder: 'asc' }, select: { id: true } } },
  });
  const variant = product?.variants[0];
  if (!variant) throw new Error('no featured variant to clean');
  const suffix = variant.id.slice(-4).toUpperCase();

  // The plaintext is deterministic, so the dedup hash identifies exactly the
  // two rows this script wrote — no other fixture's codes are touched.
  const hashes = [1, 2].map((n) =>
    crypto.createHash('sha256').update(codeFor(suffix, n)).digest(),
  );
  const deleted = await prisma.giftCode.deleteMany({
    where: { variantId: variant.id, codeHash: { in: hashes }, status: 'available' },
  });

  const moves = await prisma.stockMove.findMany({
    where: { variantId: variant.id, note: NOTE },
    select: { delta: true },
  });
  const delta = moves.reduce((sum, m) => sum + m.delta, 0);
  if (delta > 0) {
    await prisma.productVariant.update({
      where: { id: variant.id },
      data: { stock: { decrement: delta } },
    });
  }
  await prisma.stockMove.deleteMany({ where: { note: NOTE } });
  await prisma.siteSetting.upsert({
    where: { key: 'promoBanner' },
    create: { key: 'promoBanner', value: JSON.stringify({ ...PROMO, enabled: false }) },
    update: { value: JSON.stringify({ ...PROMO, enabled: false }) },
  });
  console.log(JSON.stringify({ removedCodes: deleted.count, stockReducedBy: delta }, null, 2));
}

(process.argv.includes('--clean') ? clean() : seed())
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
