import crypto from 'node:crypto';
import { createRequire } from 'node:module';
// READ-ONLY Build 821 schema / migration / payment setting / wallet snapshot.
// No INSERT/UPDATE/DELETE/DDL. Only SELECT, SHOW, CHECK TABLE.
const root = '/var/www/vhosts/nongkatistore.com/httpdocs';
const require = createRequire(root + '/package.json');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const out = { at: new Date().toISOString() };
const q = (sql, ...p) => prisma.$queryRawUnsafe(sql, ...p);
const one = async (sql, ...p) => (await q(sql, ...p))[0];

try {
  const tablesRows = await q("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name");
  const tables = tablesRows.map((r) => String(r.t ?? r.TABLE_NAME));
  out.tableCount = tables.length;
  out.tables = tables;
  out.newTables = {
    PaymentReconciliationCase: tables.includes('PaymentReconciliationCase'),
    ReceiverVerificationDiagnosticEvent: tables.includes('ReceiverVerificationDiagnosticEvent'),
  };

  const mig = await q('SELECT migration_name, finished_at, rolled_back_at, applied_steps_count FROM `_prisma_migrations` ORDER BY started_at');
  out.migrations = mig.map((m) => ({
    name: m.migration_name,
    finishedAt: m.finished_at,
    rolledBackAt: m.rolled_back_at,
    steps: Number(m.applied_steps_count),
  }));
  out.migrationCount = out.migrations.length;
  out.migrationsUnfinished = out.migrations.filter((m) => !m.finishedAt && !m.rolledBackAt).map((m) => m.name);
  out.migrationsRolledBack = out.migrations.filter((m) => m.rolledBackAt).map((m) => m.name);
  out.migrationHead = out.migrations.length ? out.migrations[out.migrations.length - 1].name : null;

  const peIdx = await q("SELECT INDEX_NAME AS i, NON_UNIQUE AS nu, COLUMN_NAME AS c FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'PaymentEvidence' ORDER BY INDEX_NAME, SEQ_IN_INDEX");
  out.paymentEvidenceIndexes = peIdx.map((r) => ({ i: String(r.i), nu: Number(r.nu), cols: String(r.c) }));
  out.paymentEvidenceHasPk = out.paymentEvidenceIndexes.some((x) => x.i === 'PRIMARY' && x.cols === 'id');
  out.paymentEvidenceHasOldUnique = out.paymentEvidenceIndexes.some((x) => x.i === 'PaymentEvidence_id_key');

  const colsRows = await q("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('Order','PaymentReconciliationCase','ReceiverVerificationDiagnosticEvent') ORDER BY TABLE_NAME, ORDINAL_POSITION");
  const byTable = {};
  for (const r of colsRows) {
    const t = String(r.t ?? r.TABLE_NAME);
    byTable[t] = byTable[t] || [];
    byTable[t].push(String(r.c ?? r.COLUMN_NAME));
  }
  out.orderColumns = {
    count: (byTable.Order || []).length,
    hasPaymentDeadlineAt: (byTable.Order || []).includes('paymentDeadlineAt'),
    hasPaymentReviewState: (byTable.Order || []).includes('paymentReviewState'),
    hasPaymentReviewResolution: (byTable.Order || []).includes('paymentReviewResolution'),
    hasPaymentReviewResolvedAt: (byTable.Order || []).includes('paymentReviewResolvedAt'),
    hasPaymentReviewResolvedBy: (byTable.Order || []).includes('paymentReviewResolvedBy'),
    hasPaymentReviewUpdatedAt: (byTable.Order || []).includes('paymentReviewUpdatedAt'),
  };
  out.caseColumns = {
    present: (byTable.PaymentReconciliationCase || []).length,
    hasResolution: (byTable.PaymentReconciliationCase || []).includes('resolution'),
    hasResolvedAt: (byTable.PaymentReconciliationCase || []).includes('resolvedAt'),
    hasResolvedBy: (byTable.PaymentReconciliationCase || []).includes('resolvedBy'),
  };

  const countTables = ['Order', 'PaymentAttempt', 'TopUpLog', 'PaymentEvidence', 'VerifiedSlipClaim', 'ReceiverVerificationDiagnostic', 'Refund', 'Invoice', 'GiftCode', 'StockMove', 'AuditLog', 'EmailOutbox', 'Customer', 'ProductVariant', 'AdminUser', 'SiteSetting', 'PaymentReconciliationCase', 'ReceiverVerificationDiagnosticEvent'];
  out.counts = {};
  for (const t of countTables) {
    if (!tables.includes(t)) continue;
    const r = await one('SELECT COUNT(*) AS c FROM `' + t + '`');
    out.counts[t] = Number(r.c);
  }

  const statusRows = await q('SELECT status, COUNT(*) AS c FROM `Order` GROUP BY status ORDER BY status');
  out.orderStatus = Object.fromEntries(statusRows.map((r) => [String(r.status), Number(r.c)]));
  const stRows = await q("SELECT paymentReviewState AS s, COUNT(*) AS c FROM `Order`" + (out.orderColumns.hasPaymentReviewState ? '' : ' WHERE 1=0') + ' GROUP BY paymentReviewState ORDER BY paymentReviewState').catch(() => []);
  out.orderPaymentReviewStates = Object.fromEntries(stRows.map((r) => [String(r.s), Number(r.c)]));
  const resRows = await q("SELECT paymentReviewResolution AS s, COUNT(*) AS c FROM `Order`" + (out.orderColumns.hasPaymentReviewResolution ? '' : ' WHERE 1=0') + ' GROUP BY paymentReviewResolution ORDER BY paymentReviewResolution').catch(() => []);
  out.orderPaymentReviewResolutions = resRows.map((r) => ({ resolution: r.s === null ? null : String(r.s), count: Number(r.c) }));
  if (out.newTables.PaymentReconciliationCase) {
    const c = await one('SELECT COUNT(*) AS cases, COUNT(`resolution`) AS resolved FROM `PaymentReconciliationCase`');
    out.cases = { cases: Number(c.cases), resolved: Number(c.resolved), unresolved: Number(c.cases) - Number(c.resolved) };
  }

  const att = await q('SELECT status, COUNT(*) AS c FROM `PaymentAttempt` GROUP BY status ORDER BY status');
  out.attemptStatus = Object.fromEntries(att.map((r) => [String(r.status), Number(r.c)]));

  const claim = await q('SELECT workflow, COUNT(*) AS c FROM `VerifiedSlipClaim` GROUP BY workflow ORDER BY workflow');
  out.claims = Object.fromEntries(claim.map((r) => [String(r.workflow), Number(r.c)]));

  const tu = await one("SELECT COUNT(*) AS total, SUM(status='completed') AS completed, SUM(status='failed') AS failed, SUM(status='pending') AS pending, SUM(CASE WHEN status='completed' THEN amountThb ELSE 0 END) AS completedSum, MAX(createdAt) AS maxCreatedAt FROM `TopUpLog`");
  out.topups = { total: Number(tu.total), completed: Number(tu.completed || 0), failed: Number(tu.failed || 0), pending: Number(tu.pending || 0), completedSum: Number(tu.completedSum || 0), maxCreatedAt: tu.maxCreatedAt };

  const wallets = await q('SELECT walletBalanceThb AS b FROM `Customer` WHERE walletBalanceThb <> 0 ORDER BY walletBalanceThb DESC');
  const walletAll = await one('SELECT COUNT(*) AS total, SUM(walletBalanceThb) AS sumBalances FROM `Customer`');
  out.wallets = {
    customers: Number(walletAll.total),
    nonzeroCount: wallets.length,
    sumBalances: Number(walletAll.sumBalances || 0),
    balancesDesc: wallets.map((r) => Number(r.b)),
  };

  const audit = await one('SELECT COUNT(*) AS c, MAX(createdAt) AS maxCreatedAt, MAX(id) AS maxId FROM `AuditLog`');
  out.audit = { count: Number(audit.c), maxCreatedAt: audit.maxCreatedAt, maxId: audit.maxId };

  const st = await one('SELECT `value`, `updatedAt`, MD5(CONCAT(`value`, \'|\', `updatedAt`)) AS h FROM `SiteSetting` WHERE `key` = ?', 'manual-transfer');
  if (st) {
    let mt = {};
    try { mt = JSON.parse(st.value); } catch {}
    out.manualTransfer = {
      settingUpdatedAt: st.updatedAt,
      md5ValueUpdatedAt: st.h,
      enabled: mt.enabled,
      accountType: mt.accountType,
      accountNumberMasked: typeof mt.accountNumber === 'string' ? mt.accountNumber.replace(/\d/g, 'x') : null,
      bankName: mt.bankName ?? null,
      autoTopupEnabled: mt.autoTopupEnabled,
      autoVerifyEnabled: mt.autoVerifyEnabled,
      receiverSetAt: mt.receiverSetAt ?? null,
      receiverHistoryCount: Array.isArray(mt.receiverHistory) ? mt.receiverHistory.length : null,
    };
  } else out.manualTransfer = null;

  const trig = await q("SELECT COUNT(*) AS c FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()");
  out.triggerCount = Number(trig[0].c);

  let bad = 0;
  for (const t of tables) {
    const r = await q('CHECK TABLE `' + t + '`');
    const msg = r.map((x) => `${x.Msg_type}:${x.Msg_text}`).join(',');
    if (!/status:OK/i.test(msg)) bad += 1;
  }
  out.checkedTables = tables.length;
  out.badTables = bad;

  const models = require('@prisma/client').Prisma?.dmmf?.datamodel?.models || [];
  const names = models.map((m) => m.name);
  out.prismaClient = {
    modelCount: names.length,
    hasPaymentReconciliationCase: names.includes('PaymentReconciliationCase'),
    hasReceiverVerificationDiagnosticEvent: names.includes('ReceiverVerificationDiagnosticEvent'),
    hasOrderPaymentReviewState: models.some((m) => m.name === 'Order' && m.fields.some((f) => f.name === 'paymentReviewState')),
    hasOrderPaymentDeadlineAt: models.some((m) => m.name === 'Order' && m.fields.some((f) => f.name === 'paymentDeadlineAt')),
  };
  out.snapshotSha256 = crypto.createHash('sha256').update(JSON.stringify({
    tableCount: out.tableCount, migrations: out.migrations.map((m) => m.name), counts: out.counts, wallets: out.wallets, manualTransfer: out.manualTransfer, audit: out.audit,
  })).digest('hex');
} catch (e) {
  out.error = e instanceof Error ? e.message : String(e);
  console.log('SCHEMA_CHECK_JSON_START');
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
  console.log('SCHEMA_CHECK_JSON_END');
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
}
console.log('SCHEMA_CHECK_JSON_START');
console.log(JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
console.log('SCHEMA_CHECK_JSON_END');
await prisma.$disconnect();
