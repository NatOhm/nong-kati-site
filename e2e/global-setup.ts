/**
 * Deterministic browser fixtures.
 *
 * The specs name rows explicitly (`hbo-max-7-4k-4`, `hbo-max-7-4k`,
 * `e2e-sold-out`), but nothing used to create them: a fresh database produced
 * a dozen red specs that failed for a missing row rather than for anything they
 * test. This setup closes that hole by making a clean database produce exactly
 * the catalogue the suite expects, with no manual step.
 *
 * It refuses to run against anything that does not look like an isolated test
 * database. `DATABASE_URL` in this repo points at the shop, and a fixture run
 * against the shop would deactivate and restock real products.
 *
 * Order matters and mirrors the CI browser-smoke job: migrations → the smoke
 * seed (real catalogue + the manual-transfer channel) → the named catalogue
 * fixtures → the management fixtures (admin users, stranded order, completed
 * order with a known code) → verification.
 *
 * Every step is idempotent, so this is safe on an existing database and on a
 * brand-new one. Each script it runs is the same one CI runs; nothing is
 * reimplemented here.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { PrismaClient } from '@prisma/client';

import { isolatedDatabaseUrl } from './test-db-url';

const ROOT = path.resolve(__dirname, '..');

/** Same rule as the specs: .env.local for the test-runner process, explicit env wins. */
const envLocal = path.join(ROOT, '.env.local');
if (existsSync(envLocal)) process.loadEnvFile(envLocal);

function run(command: string, env: NodeJS.ProcessEnv): void {
  execFileSync(command, { cwd: ROOT, env, stdio: 'inherit', shell: true });
}

/**
 * `npm ci` regenerates the client (postinstall → `prisma generate`), but a
 * manual generate on another branch leaves this worktree holding a client whose
 * models do not match `prisma/schema.prisma`. Generating here would fix it, but
 * on Windows the query-engine DLL is locked whenever a dev server is running, so
 * the honest move is to detect the drift and name the command.
 */
async function assertClientMatchesSchema(url: string): Promise<void> {
  const probe = new PrismaClient({ datasources: { db: { url } } });
  try {
    await probe.order.findFirst();
  } catch (error) {
    if ((error as { code?: string }).code === 'P2022') {
      throw new Error(
        'e2e global setup: the generated Prisma client does not match prisma/schema.prisma (a column it expects is missing). Run `npx prisma generate` in the app directory, then re-run the suite.',
      );
    }
    throw error;
  } finally {
    await probe.$disconnect();
  }
}

export default async function globalSetup(): Promise<void> {
  const url = isolatedDatabaseUrl();
  // schema.prisma declares directUrl, so migrate needs both or it fails on env validation.
  const env = { ...process.env, DATABASE_URL: url, DATABASE_DIRECT_URL: url };

  run('npx prisma migrate deploy', env);

  // After migrate, not before: on a fresh database the tables only exist once
  // the migration has run, and a missing table would be reported as drift.
  // A client generated from another branch's schema queries columns this branch
  // does not have (P2022) and that failure surfaces inside a seed script,
  // looking like a bad fixture.
  await assertClientMatchesSchema(url);

  // 1. Catalogue + payment channel. `seed-smoke` runs `prisma db seed` itself
  //    (the 38-product catalogue) and upserts the manual-transfer SiteSetting
  //    the checkout gate needs without any payment keys.
  run('npx tsx scripts/seed-smoke.mjs', env);

  // 2. The rows specs address by name: hbo-max-7-4k-4, hbo-max-7-4k, e2e-sold-out.
  run('npx tsx scripts/seed-e2e-catalog.mjs', env);

  // 3. Management fixtures: the 2FA super-admin, the support_agent and
  //    finance_viewer roles, a stranded paid order, and a completed order whose
  //    delivered code plaintext the reveal spec asserts on.
  run('npx tsx scripts/seed-management-smoke.mjs', env);

  // Verification, not trust: the specs assert against these exact shapes, and a
  // fixture script that silently did nothing would look like a product bug.
  const check = new PrismaClient({ datasources: { db: { url } } });
  try {
    const products = await check.product.findMany({
      where: { slug: { in: ['hbo-max-7-4k-4', 'hbo-max-7-4k', 'e2e-sold-out'] } },
      include: { variants: { include: { _count: { select: { giftCodes: true } } } } },
    });
    const bySlug = new Map(products.map((p) => [p.slug, p]));
    const problems: string[] = [];
    if (!bySlug.get('hbo-max-7-4k-4')) problems.push('hbo-max-7-4k-4 missing');
    if (!bySlug.get('hbo-max-7-4k')) problems.push('hbo-max-7-4k missing');
    const soldOut = bySlug.get('e2e-sold-out');
    if (!soldOut) problems.push('e2e-sold-out missing');
    else if (!soldOut.variants.some((v) => v._count.giftCodes === 0 && v.stock === 0)) {
      problems.push('e2e-sold-out is not sold out (needs one variant with stock 0 and no available codes)');
    }
    // The admin legs cannot run at all without these, and the failure they
    // produce inside a spec ("smoke admin missing") reads like a product bug.
    // Emails carry a date stamp (mgmt-smoke-support-YYYYMMDD…), which is why the
    // specs look them up by prefix. Check the same way.
    for (const prefix of ['mgmt-smoke-support-', 'mgmt-smoke-finance-']) {
      const found = await check.adminUser.count({ where: { email: { startsWith: prefix } } });
      if (found === 0) problems.push(`management admin ${prefix}* missing`);
    }
    if (problems.length > 0) throw new Error(`e2e global setup: fixture verification failed — ${problems.join('; ')}`);
  } finally {
    await check.$disconnect();
  }
}
