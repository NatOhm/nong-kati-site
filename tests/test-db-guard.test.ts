import { afterEach, describe, expect, it } from 'vitest';
import { isolatedDatabaseUrl } from '../e2e/test-db-url';

/**
 * The database guard is the only thing standing between a destructive E2E run
 * and the shop's own data, so its refusals are tested rather than assumed.
 */
/** Next types `NODE_ENV` as read-only; the test needs to move it around. */
const env = process.env as Record<string, string | undefined>;
const saved = { E2E_DATABASE_URL: env['E2E_DATABASE_URL'], NODE_ENV: env['NODE_ENV'] };

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
});

const set = (url: string | undefined) => {
  if (url === undefined) delete env['E2E_DATABASE_URL'];
  else env['E2E_DATABASE_URL'] = url;
};

/** Every expectation below runs without NODE_ENV=production unless it sets it. */
const clearNodeEnv = () => delete env['NODE_ENV'];

describe('isolatedDatabaseUrl', () => {
  it('accepts the documented isolated database', () => {
    clearNodeEnv();
    set('mysql://root@127.0.0.1:3306/nk_e2e');
    expect(isolatedDatabaseUrl()).toBe('mysql://root@127.0.0.1:3306/nk_e2e');
  });

  it('accepts a suffixed isolated database on a test container', () => {
    clearNodeEnv();
    set('mysql://root@db:3306/nk_e2e_sprint01');
    expect(isolatedDatabaseUrl()).toContain('nk_e2e_sprint01');
  });

  it('requires E2E_DATABASE_URL instead of falling back to DATABASE_URL', () => {
    clearNodeEnv();
    set(undefined);
    env['DATABASE_URL'] = 'mysql://root@127.0.0.1:3306/nk_e2e';
    expect(() => isolatedDatabaseUrl()).toThrow(/E2E_DATABASE_URL is required/);
  });

  it.each([
    'mysql://root@127.0.0.1:3306/nongkati',
    'mysql://root@127.0.0.1:3306/nongkati_e2e_backup',
    'mysql://root@127.0.0.1:3306/shop-old-e2e',
    'mysql://root@127.0.0.1:3306/nk_e2e_prd',
  ])('refuses a name that is not exactly an isolated test database: %s', (url) => {
    clearNodeEnv();
    set(url);
    expect(() => isolatedDatabaseUrl()).toThrow(/refusing to touch database/);
  });

  it('refuses a correct name on a production host', () => {
    clearNodeEnv();
    set('mysql://app@db.nongkati.com:3306/nk_e2e');
    expect(() => isolatedDatabaseUrl()).toThrow(/refusing to touch database on host/);
  });

  it('refuses to run under NODE_ENV=production', () => {
    env['NODE_ENV'] = 'production';
    set('mysql://root@127.0.0.1:3306/nk_e2e');
    expect(() => isolatedDatabaseUrl()).toThrow(/NODE_ENV=production/);
  });

  it('refuses a malformed URL', () => {
    clearNodeEnv();
    set('not-a-url');
    expect(() => isolatedDatabaseUrl()).toThrow(/not a valid database URL/);
  });
});
