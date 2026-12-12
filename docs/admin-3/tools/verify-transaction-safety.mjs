#!/usr/bin/env node
/**
 * Admin 3.0 — transaction-safety clearance runner (LOCAL ONLY).
 *
 *   node docs/admin-3/tools/verify-transaction-safety.mjs
 *
 * Runs, against the isolated local app on 127.0.0.1:3103 and its MariaDB:
 *
 *   1. tests/admin-concurrency.test.ts        (existing real-HTTP suite)
 *   2. tests/db/financial-concurrency.test.ts (first-delivery, payment-resume,
 *      duplicate slip, refund, credit-adjustment measurement)
 *
 * Loads .env.local (never overrides a variable already set). Refuses a database
 * that is not loopback. No production access, no deployment, no real data: the
 * financial suite creates only synthetic fixtures and deletes them afterwards.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BASE = process.env.NK_TEST_BASE_URL ?? 'http://127.0.0.1:3103';

/** Minimal KEY=VALUE loader for .env.local — no dependency, no override. */
function loadEnvLocal() {
  const file = path.join(ROOT, '.env.local');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    console.error(`No .env.local at ${file} — refusing to guess credentials.`);
    process.exit(2);
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvLocal();
process.env.NK_TEST_BASE_URL = BASE;

const dbUrl = process.env.DATABASE_URL ?? '';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(dbUrl)) {
  console.error('DATABASE_URL is not loopback — refusing to run the DB suite.');
  process.exit(2);
}

const vitest = path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs');

// Distinct from any earlier run's login bucket (30 per IP per 30 min).
const WARM_IP = `10.250.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

async function warm() {
  // Dev compiles routes on first hit; the suites' hook budgets should not pay
  // for webpack. Failures here are reported by the suites themselves.
  for (const [route, body] of [
    ['/api/v1/auth/admin/login', { email: 'warmup@ci.local', password: 'x' }],
    ['/api/v1/auth/admin/refresh', { refreshToken: 'warmup' }],
  ]) {
    try {
      await fetch(`${BASE}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': WARM_IP },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000),
      });
    } catch {
      /* the suite will show the real connection error */
    }
  }
}

function run(args) {
  console.log(`\n$ node node_modules/vitest/vitest.mjs ${args.join(' ')}\n`);
  const result = spawnSync(process.execPath, [vitest, ...args], {
    cwd: ROOT,
    env: process.env,
    stdio: 'inherit',
  });
  return result.status ?? 1;
}

await warm();

let failed = 0;
failed |= run([
  'run',
  'tests/admin-concurrency.test.ts',
  '--hookTimeout=180000',
  '--testTimeout=180000',
]);
failed |= run([
  'run',
  '--config',
  'vitest.db.config.ts',
  'tests/db/financial-concurrency.test.ts',
  '--hookTimeout=180000',
  '--testTimeout=180000',
]);

if (failed) {
  console.error('\nTransaction-safety verification FAILED.');
  process.exit(1);
}
console.log('\nTransaction-safety verification passed.');
