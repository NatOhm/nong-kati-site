/**
 * The one rule both the Playwright config and the fixture setup use: browser
 * fixtures may only be written to a database whose name marks it as a test
 * database. `DATABASE_URL` in this repo points at the shop.
 */
export function isolatedDatabaseUrl(): string {
  const url = process.env['E2E_DATABASE_URL'] ?? process.env['DATABASE_URL'];
  if (!url) {
    throw new Error(
      'e2e: no E2E_DATABASE_URL or DATABASE_URL. Point it at an isolated test database (its name must contain "e2e").',
    );
  }
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!/(^|[_-])e2e([_-]|$)/i.test(name)) {
    throw new Error(
      `e2e: refusing to touch database "${name}" — the name must contain "e2e" so fixtures can never edit real data.`,
    );
  }
  return url;
}
