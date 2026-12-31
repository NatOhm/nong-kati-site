import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
// Verifies: staged source schema hash, generated client schema hash, generated model metadata,
// new-table counts through the generated client, migration rows, docroot stamps.
const root = '/var/www/vhosts/nongkatistore.com/httpdocs';
const require = createRequire(root + '/package.json');
const { PrismaClient } = require('@prisma/client');
const sha = (p) => (fs.existsSync(p) ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') : null);
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : null);
const out = { at: new Date().toISOString() };
try {
  out.hashes = {
    stagedSchema: sha(root + '/.next-stage/prisma/schema.prisma'),
    generatedSchema: sha(root + '/node_modules/.prisma/client/schema.prisma'),
    htaccess: sha(root + '/.htaccess'),
    nextBuildId: read(root + '/.next/BUILD_ID'),
    nextGitSha: read(root + '/.next/GIT_SHA'),
    nextBuildNumber: read(root + '/.next/BUILD_NUMBER'),
    nextVersion: read(root + '/.next/VERSION'),
    oldBuildId: read(root + '/.next.old/BUILD_ID'),
    oldGitSha: read(root + '/.next.old/GIT_SHA'),
    extractCheck: read(root + '/extract-check.txt'),
  };
  const gen = fs.readFileSync(root + '/node_modules/.prisma/client/schema.prisma', 'utf8');
  out.generatedSchemaChecks = {
    hasPaymentEvidenceModel: /model\s+PaymentEvidence\s*\{/.test(gen),
    hasDiagnosticModel: /model\s+ReceiverVerificationDiagnostic\s*\{/.test(gen),
    hasCompositePk: /@@id\(\[workflow,\s*recordId\]\)/.test(gen),
    hasRestrictRelation: /order\s+Order\s+@relation\([^)]*onDelete:\s*Restrict/.test(gen),
  };
  const models = require('@prisma/client').Prisma?.dmmf?.datamodel?.models || [];
  const names = models.map((m) => m.name);
  const pe = models.find((m) => m.name === 'PaymentEvidence');
  out.dmmf = {
    modelCount: names.length,
    hasPaymentEvidence: names.includes('PaymentEvidence'),
    hasReceiverVerificationDiagnostic: names.includes('ReceiverVerificationDiagnostic'),
    paymentEvidenceFields: pe ? pe.fields.map((f) => f.name) : null,
  };
  const prisma = new PrismaClient();
  out.counts = {
    paymentEvidence: await prisma.paymentEvidence.count(),
    receiverVerificationDiagnostic: await prisma.receiverVerificationDiagnostic.count(),
  };
  const mig = await prisma.$queryRawUnsafe('SELECT migration_name, finished_at, rolled_back_at FROM `_prisma_migrations` ORDER BY started_at');
  out.migrations = mig.map((m) => ({ name: m.migration_name, finishedAt: m.finished_at, rolledBackAt: m.rolled_back_at }));
  await prisma.$disconnect();
} catch (e) {
  out.error = e instanceof Error ? e.message : String(e);
  console.log('VERIFY_JSON_START');
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
  console.log('VERIFY_JSON_END');
  process.exit(1);
}
console.log('VERIFY_JSON_START');
console.log(JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
console.log('VERIFY_JSON_END');
