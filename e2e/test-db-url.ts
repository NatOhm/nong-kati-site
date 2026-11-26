/**
 * The one rule both the Playwright config and the fixture setup use: browser
 * fixtures may only be written to an explicitly named, isolated test database
 * on an approved host.
 *
 * Why not just "the name contains e2e": `nongkati_e2e_backup`, `shop-old-e2e`
 * or a restored dump all satisfy a substring test while holding real data, and
 * `DATABASE_URL` in this repo points at the shop. The guard therefore checks
 * four independent things and refuses on any of them:
 *
 * 1. **Identity** — `E2E_DATABASE_URL` must be set. Falling back to the app's
 *    own connection string is how a destructive run reaches production.
 * 2. **Name** — the database must be `nk_e2e` or `nk_e2e_<slug>`, matched as a
 *    whole token, not a substring, and the slug may not be a word that marks a
 *    copy of real data (`prd`, `prod`, `live`, `backup`, `dump`, `old`, …).
 * 3. **Host** — loopback, or an explicit test-container service name. A
 *    production host is refused even if someone names a database `nk_e2e`.
 * 4. **Environment** — refused outright under `NODE_ENV=production`.
 */
const TEST_DATABASE = /^nk_e2e(_[a-z0-9]{1,24})?$/i;

/** Slugs that describe a copy of production rather than a disposable test database. */
const REAL_DATA_SLUG = /(^|_)(prd|prod|production|live|backup|bak|dump|restore|old|staging|copy)(_|$)/i;

/** Loopback plus the service names a CI compose file may use for a test MySQL. */
const APPROVED_TEST_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', 'mysql', 'db', 'mariadb']);

export function isolatedDatabaseUrl(): string {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('e2e: refusing to run with NODE_ENV=production — browser fixtures write to the database.');
  }

  const url = process.env['E2E_DATABASE_URL'];
  if (!url) {
    throw new Error(
      'e2e: E2E_DATABASE_URL is required and must name an isolated test database (e.g. nk_e2e). ' +
        'DATABASE_URL is deliberately not used as a fallback: it points at the shop.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('e2e: E2E_DATABASE_URL is not a valid database URL.');
  }

  const name = parsed.pathname.replace(/^\//, '');
  if (!TEST_DATABASE.test(name)) {
    throw new Error(
      `e2e: refusing to touch database "${name}" — it must be exactly "nk_e2e" or "nk_e2e_<slug>", ` +
        'so a backup or a restored dump can never be mistaken for the test database.',
    );
  }

  if (REAL_DATA_SLUG.test(name)) {
    throw new Error(
      `e2e: refusing to touch database "${name}" — its name marks a copy of real data, not an isolated test database.`,
    );
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!APPROVED_TEST_HOSTS.has(host)) {
    throw new Error(
      `e2e: refusing to touch database on host "${host}" — only loopback or a test container ` +
        `(${[...APPROVED_TEST_HOSTS].join(', ')}) is allowed.`,
    );
  }

  return url;
}
