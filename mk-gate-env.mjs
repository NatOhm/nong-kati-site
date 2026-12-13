#!/usr/bin/env node
/**
 * mk-gate-env.mjs — runs ON THE HOST from the Run Node.js console.
 *
 * Builds tmp/nk-deploy/gate.env without anyone reading a credential:
 *   1. finds the Passenger app process, reads /proc/<pid>/environ (the plain
 *      INFISICAL_* rows the panel passed at exec time);
 *   2. authenticates with Universal Auth and reads DATABASE_URL,
 *      DATABASE_DIRECT_URL and NK_JWT_SECRET from Infisical `prod`;
 *   3. writes the file 0600 and prints key names with value LENGTHS only.
 *
 * Usage (quote-free, so it works in the Plesk console):
 *   npm explore next -- node <dir>/mk-gate-env.mjs --out=<dir>/gate.env
 */
import fs from 'node:fs';

const argv = process.argv.slice(2);
const arg = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : '';
};
const OUT = arg('out');
if (!OUT) {
  console.error('mk-gate-env: --out=<file> is required');
  process.exit(2);
}

function environOfPassenger() {
  const pids = fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n));
  for (const pid of pids) {
    let environ = '';
    try {
      environ = fs.readFileSync(`/proc/${pid}/environ`, 'utf8');
    } catch {
      continue;
    }
    if (!environ.includes('INFISICAL_CLIENT_SECRET=')) continue;
    const map = {};
    for (const pair of environ.split('\0')) {
      const at = pair.indexOf('=');
      if (at > 0) map[pair.slice(0, at)] = pair.slice(at + 1);
    }
    if (map.INFISICAL_CLIENT_ID && map.INFISICAL_CLIENT_SECRET) return { pid, map };
  }
  return null;
}

function parseEnviron(text) {
  const map = {};
  for (const pair of text.split('\0')) {
    const at = pair.indexOf('=');
    if (at > 0) map[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return map;
}

const found = (() => {
  const hit = environOfPassenger();
  if (hit) return hit;
  const file = arg('environ');
  if (!file || !fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  const map = parseEnviron(text);
  if (!map.INFISICAL_CLIENT_ID || !map.INFISICAL_CLIENT_SECRET) return null;
  return { pid: `file:${file}`, map };
})();
if (!found) {
  console.error('mk-gate-env: no room with INFISICAL_* (use --environ=<grep dump of /proc/*/environ>)');
  process.exit(1);
}
const env = found.map;
console.log(`mk-gate-env: pid ${found.pid}, identity ${String(env.INFISICAL_CLIENT_ID).slice(0, 8)}…`);

const site = (env.INFISICAL_SITE_URL || 'https://app.infisical.com').replace(/\/+$/, '');
const login = await fetch(`${site}/api/v1/auth/universal-auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ clientId: env.INFISICAL_CLIENT_ID, clientSecret: env.INFISICAL_CLIENT_SECRET }),
});
const auth = await login.json().catch(() => ({}));
if (!auth.accessToken) {
  console.error(`mk-gate-env: login failed (${login.status})`);
  process.exit(1);
}

const want = ['DATABASE_URL', 'DATABASE_DIRECT_URL', 'NK_JWT_SECRET'];
const values = {};
for (const key of want) {
  const q = new URLSearchParams({
    workspaceId: env.INFISICAL_PROJECT_ID || '',
    environment: env.INFISICAL_ENV || 'prod',
    secretPath: '/',
    viewSecretValue: 'true',
  });
  const res = await fetch(`${site}/api/v3/secrets/raw/${key}?${q}`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  if (!res.ok) {
    console.error(`mk-gate-env: ${key} not readable (${res.status})`);
    process.exit(1);
  }
  const body = await res.json().catch(() => ({}));
  const value = body?.secret?.secretValue ?? body?.secretValue ?? '';
  if (!value) {
    console.error(`mk-gate-env: ${key} is empty`);
    process.exit(1);
  }
  values[key] = value;
}

const lines = [
  `DATABASE_URL=${values.DATABASE_URL}`,
  `DATABASE_DIRECT_URL=${values.DATABASE_DIRECT_URL}`,
  `TARGET_DATABASE_URL=${values.DATABASE_URL}`,
  `NK_JWT_SECRET=${values.NK_JWT_SECRET}`,
  '',
];
fs.writeFileSync(OUT, lines.join('\n'), { mode: 0o600 });
fs.chmodSync(OUT, 0o600);

for (const key of want) console.log(`mk-gate-env: ${key} length ${String(values[key]).length}`);
console.log(`mk-gate-env: wrote ${OUT} (0600)`);
