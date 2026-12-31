import crypto from 'node:crypto';
import { createRequire } from 'node:module';
// Read-only DB record: configuration, pending transaction, counts, recent activity.
const root = '/var/www/vhosts/nongkatistore.com/httpdocs';
const require = createRequire(root + '/package.json');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const PENDING_TOPUP = 'cmxsyqh9m0002ug9k6ael59w8';
const out = { at: new Date().toISOString() };
try {
  const q = (sql, ...p) => prisma.$queryRawUnsafe(sql, ...p);
  const one = async (sql, ...p) => (await q(sql, ...p))[0];

  // receiving-account configuration (SiteSetting key manual-transfer)
  const setting = await one('SELECT `value`, `updatedAt` FROM `SiteSetting` WHERE `key` = ?', 'manual-transfer');
  let mt = {};
  try { mt = setting ? JSON.parse(setting.value) : {}; } catch {}
  out.manualTransfer = {
    settingUpdatedAt: setting?.updatedAt ?? null,
    enabled: mt.enabled, accountType: mt.accountType, accountName: mt.accountName,
    accountNumber: mt.accountNumber, bankName: mt.bankName ?? null, qrImageUrl: mt.qrImageUrl ?? null,
    autoTopupEnabled: mt.autoTopupEnabled, autoVerifyEnabled: mt.autoVerifyEnabled,
    receiverVersion: mt.receiverVersion ?? null, receiverSetAt: mt.receiverSetAt ?? null,
    receiverHistoryCount: Array.isArray(mt.receiverHistory) ? mt.receiverHistory.length : null,
  };

  // storefront content setting (CR07 popup background) — must be unchanged by deployment
  const sc = await one('SELECT `value`, `updatedAt` FROM `SiteSetting` WHERE `key` = ?', 'storefrontContent');
  let scj = null;
  try { scj = sc ? JSON.parse(sc.value) : null; } catch {}
  out.storefrontContent = sc ? {
    settingUpdatedAt: sc.updatedAt,
    valueSha256: crypto.createHash('sha256').update(sc.value).digest('hex'),
    popup: {
      enabled: scj?.popup?.enabled ?? null,
      displayMode: scj?.popup?.displayMode ?? null,
      background: scj?.popup?.background ?? null,
      image: scj?.popup?.image ?? null,
      titleLength: typeof scj?.popup?.title === 'string' ? scj.popup.title.length : null,
      textLength: typeof scj?.popup?.text === 'string' ? scj.popup.text.length : null,
      actionEnabled: scj?.popup?.actionEnabled ?? null,
    },
  } : null;

  // homepage promo carousel slides — must be unchanged by deployment
  const slides = await q('SELECT id, imageUrl, label, href, alt, `sortOrder`, isActive, updatedAt FROM `HeroSlide` ORDER BY `sortOrder`, id');
  out.heroSlides = {
    count: slides.length,
    activeCount: slides.filter((s) => s.isActive === 1 || s.isActive === true).length,
    rows: slides.map((s) => ({
      id: s.id,
      hasImage: Boolean(s.imageUrl),
      labelLength: typeof s.label === 'string' ? s.label.length : null,
      href: s.href,
      alt: s.alt,
      sortOrder: Number(s.sortOrder),
      isActive: s.isActive === 1 || s.isActive === true,
      updatedAt: s.updatedAt,
    })),
    hash: crypto.createHash('sha256').update(JSON.stringify(slides)).digest('hex'),
  };

  // pending ฿20 top-up — must be preserved exactly
  const topup = await one('SELECT * FROM `TopUpLog` WHERE `id` = ?', PENDING_TOPUP);
  out.pendingTopup = topup || null;
  out.pendingTopupCustomer = topup
    ? await one('SELECT `id`,`email`,`walletBalanceThb`,`updatedAt` FROM `Customer` WHERE `id` = ?', topup.customerId)
    : null;

  // tables + counts
  const tables = (await q("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name")).map((r) => r.t ?? r.TABLE_NAME);
  out.tableCount = tables.length;
  out.hasNewTables = {
    PaymentEvidence: tables.includes('PaymentEvidence'),
    ReceiverVerificationDiagnostic: tables.includes('ReceiverVerificationDiagnostic'),
  };
  const countTables = ['Order', 'PaymentAttempt', 'TopUpLog', 'GiftCode', 'StockMove', 'AuditLog', 'VerifiedSlipClaim', 'Invoice', 'Refund', 'EmailOutbox', 'Customer', 'ProductVariant'];
  out.counts = {};
  for (const t of countTables) {
    const r = await one('SELECT COUNT(*) AS c FROM `' + t + '`');
    out.counts[t] = Number(r.c);
  }

  // migrations
  out.migrations = (await q('SELECT migration_name, finished_at, rolled_back_at, applied_steps_count FROM `_prisma_migrations` ORDER BY started_at')).map((m) => ({
    name: m.migration_name, finishedAt: m.finished_at, rolledBackAt: m.rolled_back_at, steps: Number(m.applied_steps_count),
  }));

  // in-flight visibility
  const pendingOrder = await one("SELECT COUNT(*) AS c FROM `Order` WHERE status IN ('pending_payment','pending')");
  const pendingManual = await one("SELECT COUNT(*) AS c FROM `Order` WHERE status = 'pending_manual_fulfilment'");
  const pendingAttempt = await one("SELECT COUNT(*) AS c FROM `PaymentAttempt` WHERE status = 'pending'");
  const pendingTopups = await one("SELECT COUNT(*) AS c FROM `TopUpLog` WHERE status = 'pending'");
  out.pending = { orders: Number(pendingOrder.c), pendingManualFulfilment: Number(pendingManual.c), paymentAttemptsPending: Number(pendingAttempt.c), topupsPending: Number(pendingTopups.c) };

  const maxes = {};
  for (const [k, sql] of Object.entries({
    orderUpdatedAt: 'SELECT MAX(updatedAt) AS m FROM `Order`',
    attemptUpdatedAt: 'SELECT MAX(updatedAt) AS m FROM `PaymentAttempt`',
    auditCreatedAt: 'SELECT MAX(createdAt) AS m FROM `AuditLog`',
    topupCreatedAt: 'SELECT MAX(createdAt) AS m FROM `TopUpLog`',
  })) maxes[k] = (await one(sql)).m;
  out.maxTimestamps = maxes;

  out.recentAttempts = (await q('SELECT id, orderId, status, amountThb, failureReason, createdAt, updatedAt FROM `PaymentAttempt` ORDER BY updatedAt DESC LIMIT 5')).map((r) => ({
    id: r.id, orderId: r.orderId, status: r.status, amountThb: String(r.amountThb), failureReason: r.failureReason, createdAt: r.createdAt, updatedAt: r.updatedAt,
  }));
  out.recentAudit = (await q('SELECT id, action, tableName, recordId, createdAt FROM `AuditLog` ORDER BY createdAt DESC LIMIT 8')).map((r) => ({
    id: r.id, action: r.action, tableName: r.tableName, recordId: r.recordId, createdAt: r.createdAt,
  }));
} catch (e) {
  out.error = e instanceof Error ? e.message : String(e);
  console.log('RECORD_JSON_START');
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
  console.log('RECORD_JSON_END');
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
}
console.log('RECORD_JSON_START');
console.log(JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
console.log('RECORD_JSON_END');
await prisma.$disconnect();
