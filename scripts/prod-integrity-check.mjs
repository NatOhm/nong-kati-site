#!/usr/bin/env node
/**
 * scripts/prod-integrity-check.mjs — READ-ONLY production relation check.
 *
 * Why: the 2.0 rehearsal found orphan `ProductVariant` rows in a clone that made
 * the management dashboard answer 500 (`Field product is required to return
 * data, got null`). Production has never been checked. This script answers that
 * question and its neighbours without deleting anything: every statement is a
 * SELECT, and there is no write path in this file at all.
 *
 * What it checks
 *   orphan-variant      ProductVariant whose product row is gone
 *   orphan-code         GiftCode still marked available with no variant to deliver
 *   orphan-code-variant GiftCode.variantId pointing at a missing variant
 *   orphan-move         StockMove.variant pointing at a missing variant
 *   orphan-order-item   OrderItem whose order or variant is missing
 *   orphan-attempt      PaymentAttempt whose order is missing
 *   orphan-topup        TopUpLog whose customer is missing
 *   empty-order         Revenue-status order with no items (never deliverable)
 *   unsellable-stock    Active variant with stock > 0 but zero available codes
 *                       (the availability predicate hides these by design; a
 *                       large number is an operational stock/upload backlog)
 *
 * Usage
 *   DATABASE_URL="mysql://…" node scripts/prod-integrity-check.mjs
 *   node scripts/prod-integrity-check.mjs --url="mysql://…" --json
 *
 * Exit: 0 all clear · 1 integrity findings · 2 cannot run.
 */

const argv = process.argv.slice(2);
const has = (name) => argv.includes(`--${name}`);
const argOf = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : '';
};

if (has('help') || argv.includes('-h')) {
  console.log(
    [
      'prod-integrity-check — read-only relation audit (never writes)',
      '',
      '  --url=<mysql://…>   database to read (default: $DATABASE_URL)',
      '  --json              machine-readable output',
      '  --help              this text',
    ].join('\n'),
  );
  process.exit(0);
}

for (const a of argv) {
  if (['--json', '--help', '-h'].includes(a)) continue;
  if (a.startsWith('--url=')) continue;
  console.error(`✖ prod-integrity-check: unknown flag ${a}.`);
  process.exit(2);
}

const url = argOf('url') || process.env.DATABASE_URL || '';

/** Each entry is a pure SELECT. `critical` findings fail the run. */
const CHECKS = [
  {
    name: 'orphan-variant',
    critical: true,
    description: 'ProductVariant with no Product (dashboard/listing crash risk)',
    sql: `SELECT COUNT(*) AS n FROM ProductVariant v
          LEFT JOIN Product p ON p.id = v.productId
          WHERE p.id IS NULL`,
  },
  {
    name: 'orphan-code',
    critical: true,
    description: 'Available GiftCode with variantId NULL (cannot be delivered)',
    sql: `SELECT COUNT(*) AS n FROM GiftCode
          WHERE status = 'available' AND variantId IS NULL`,
  },
  {
    name: 'orphan-code-variant',
    critical: true,
    description: 'GiftCode pointing at a missing variant',
    sql: `SELECT COUNT(*) AS n FROM GiftCode g
          LEFT JOIN ProductVariant v ON v.id = g.variantId
          WHERE g.variantId IS NOT NULL AND v.id IS NULL`,
  },
  {
    name: 'orphan-move',
    critical: true,
    description: 'StockMove pointing at a missing variant',
    sql: `SELECT COUNT(*) AS n FROM StockMove m
          LEFT JOIN ProductVariant v ON v.id = m.variantId
          WHERE m.variantId IS NOT NULL AND v.id IS NULL`,
  },
  {
    name: 'orphan-order-item',
    critical: true,
    description: 'OrderItem whose order or variant is missing',
    sql: `SELECT COUNT(*) AS n FROM OrderItem i
          LEFT JOIN \`Order\` o ON o.id = i.orderId
          LEFT JOIN ProductVariant v ON v.id = i.variantId
          WHERE o.id IS NULL OR (i.variantId IS NOT NULL AND v.id IS NULL)`,
  },
  {
    name: 'orphan-attempt',
    critical: true,
    description: 'PaymentAttempt whose order is missing',
    sql: `SELECT COUNT(*) AS n FROM PaymentAttempt a
          LEFT JOIN \`Order\` o ON o.id = a.orderId
          WHERE o.id IS NULL`,
  },
  {
    name: 'orphan-topup',
    critical: true,
    description: 'TopUpLog whose customer is missing',
    sql: `SELECT COUNT(*) AS n FROM TopUpLog t
          LEFT JOIN Customer c ON c.id = t.customerId
          WHERE c.id IS NULL`,
  },
  {
    name: 'empty-order',
    critical: false,
    description: 'Revenue-status order with no items',
    sql: `SELECT COUNT(*) AS n FROM \`Order\` o
          WHERE o.status IN ('payment_confirmed','code_delivered','completed')
            AND NOT EXISTS (SELECT 1 FROM OrderItem i WHERE i.orderId = o.id)`,
  },
  {
    name: 'unsellable-stock',
    critical: false,
    description: 'Active variant with stock > 0 but no available code',
    sql: `SELECT COUNT(*) AS n FROM ProductVariant v
          WHERE v.isActive = 1 AND v.stock > 0
            AND NOT EXISTS (
              SELECT 1 FROM GiftCode g
              WHERE g.variantId = v.id AND g.status = 'available'
            )`,
  },
];

async function main() {
  if (!url) {
    console.error('✖ prod-integrity-check: set DATABASE_URL or pass --url=<mysql://…>.');
    process.exit(2);
  }

  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url } } });

  const results = [];
  try {
    for (const check of CHECKS) {
      const rows = await prisma.$queryRawUnsafe(check.sql);
      const count = Number(rows[0]?.n ?? 0);
      results.push({ ...check, count });
    }
  } catch (e) {
    console.error(`✖ prod-integrity-check: ${e instanceof Error ? e.message : String(e)}`);
    await prisma.$disconnect().catch(() => undefined);
    process.exit(2);
  }
  await prisma.$disconnect().catch(() => undefined);

  const findings = results.filter((r) => r.count > 0);
  const failed = results.filter((r) => r.critical && r.count > 0);

  if (has('json')) {
    console.log(
      JSON.stringify(
        {
          ok: failed.length === 0,
          checks: results.map(({ name, critical, description, count }) => ({
            name,
            critical,
            description,
            count,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    console.log('Nong-Kati prod-integrity-check — read-only\n');
    for (const r of results) {
      const mark = r.count === 0 ? '✔' : r.critical ? '✖' : '!';
      console.log(`  ${mark} ${r.name.padEnd(20)} ${String(r.count).padStart(8)}  ${r.description}`);
    }
    console.log(
      `\n  ${findings.length === 0 ? 'No findings.' : `${findings.length} check(s) with rows — nothing was changed.`}`,
    );
  }

  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`✖ prod-integrity-check: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
});
