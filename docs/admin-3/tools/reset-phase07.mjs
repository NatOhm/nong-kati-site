#!/usr/bin/env node
/**
 * Admin 3.0 — Phase 07 local fixture reset.
 *
 *   node docs/admin-3/tools/reset-phase07.mjs           # create the fixtures
 *   node docs/admin-3/tools/reset-phase07.mjs --clean   # remove them
 *
 * Runs the existing synthetic seeds in one step, against the isolated local
 * MariaDB only (DATABASE_URL in .env.local must point at nk-mariadb on
 * 127.0.0.1:3307). No production access, no external messages or payments:
 * NK_PAYMENT_MOCK=true and NK_OTP_DEV_MODE=1 in .env.local.
 *
 * Created:
 *   - blocked paid order NK-P3-0001 and ready order NK-P3-0002 (Phase 03)
 *   - blocked / ready / pending-slip orders, unread customer message and one
 *     confirmed sale (seed-queues, NK-QV-*)
 *   - finance classifications, wallet ledger rows and a support ticket
 *     (Phase 05, NK-P5-*)
 *   - one synthetic promotion and one coupon (seed-marketing)
 *
 * Administrators (created once with scripts/create-admin.ts, not by this
 * reset): owner@test.local (super_admin) and viewer@test.local (finance_viewer).
 * TOTP secrets are in docs/admin-3/phase-07-final-acceptance.md.
 */
import { execSync } from 'node:child_process';

const CLEAN = process.argv.includes('--clean');
const ENV = ['seed-phase03.ts', 'seed-queues.ts', 'seed-phase05.ts', 'seed-marketing.ts'];
const CLEAN_ORDER = [
  'seed-marketing.ts',
  'seed-phase05.ts',
  'seed-queues.ts',
  'seed-phase03.ts',
];
const scripts = CLEAN ? CLEAN_ORDER : ENV;

for (const script of scripts) {
  const args = CLEAN ? ' --clean' : '';
  console.log(`\n→ ${script}${args}`);
  execSync(`npx tsx --env-file=.env.local docs/admin-3/tools/${script}${args}`, {
    stdio: 'inherit',
  });
}

console.log(
  CLEAN
    ? '\nAll Phase 03 / queue / Phase 05 synthetic rows removed.'
    : '\nFixtures ready. Sign in at http://127.0.0.1:3103/management/login',
);
