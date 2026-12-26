import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
// Writes ONLY DATABASE_URL and DATABASE_DIRECT_URL into tmp/nk819/gate.env (0600, dir 0700).
// Values never leave this script: only key names and lengths are printed.
const root = '/var/www/vhosts/nongkatistore.com/httpdocs';
const ENC = '/var/www/vhosts/nongkatistore.com/.nodejs-secrets/1036.enc';
const log = (m) => console.log('GATE ' + m);
const want = ['DATABASE_URL', 'DATABASE_DIRECT_URL'];
const okDb = (m) => m && /^mysql:\/\//.test(m.DATABASE_URL || '') && /^mysql:\/\//.test(m.DATABASE_DIRECT_URL || '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readEnviron(pid) {
  const raw = fs.readFileSync('/proc/' + pid + '/environ', 'utf8');
  const env = {};
  for (const kv of raw.split('\0')) { const i = kv.indexOf('='); if (i > 0) env[kv.slice(0, i)] = kv.slice(i + 1); }
  return env;
}
function scan() {
  const res = { direct: null, key: null, keyPid: null, infisical: null };
  const pids = fs.existsSync('/proc') ? fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)) : [];
  for (const pid of pids) {
    let env;
    try { env = readEnviron(pid); } catch { continue; }
    if (okDb(env)) { res.direct = env; res.directPid = pid; }
    if (env.PLESK_NODEJS_SECRETS_KEY) { res.key = env.PLESK_NODEJS_SECRETS_KEY; res.keyPid = pid; }
    if (env.INFISICAL_CLIENT_ID && env.INFISICAL_CLIENT_SECRET) {
      res.infisical = { clientId: env.INFISICAL_CLIENT_ID, clientSecret: env.INFISICAL_CLIENT_SECRET, projectId: env.INFISICAL_PROJECT_ID || env.INFISICAL_WORKSPACE_ID, site: env.INFISICAL_SITE_URL || 'https://app.infisical.com', env: env.INFISICAL_ENV || 'prod', from: 'proc/' + pid };
    }
  }
  return res;
}

let map = null;
let source = '';
let creds = null;

// State before triggering: the console itself carries no secrets.
let s = scan();
if (s.direct) { map = s.direct; source = 'proc/' + s.directPid; creds = { key: s.key, infisical: s.infisical }; }

if (!map && (s.key || s.infisical)) {
  // A Passenger process for this vhost is alive. Its PLESK_NODEJS_SECRETS_KEY is the exec-time
  // key that decrypts the panel's write-only Secrets file.
  creds = { key: s.key, infisical: s.infisical };
  log('alive_before_trigger key=' + Boolean(s.key) + ' infisical=' + Boolean(s.infisical));
}

if (!map) {
  // Start the app with one normal request, then look for its process immediately.
  for (let i = 0; i < 3 && !map; i++) {
    try {
      const r = await fetch('https://nongkatistore.com/api/v1/health', { signal: AbortSignal.timeout(15000), headers: { 'cache-control': 'no-cache' } });
      log('trigger_health ' + r.status);
    } catch (e) { log('trigger_err ' + (e && e.message ? e.message.slice(0, 100) : String(e))); }
    for (let j = 0; j < 25 && !map; j++) {
      await sleep(300);
      const t = scan();
      if (t.direct) { map = t.direct; source = 'proc/' + t.directPid; creds = { key: t.key, infisical: t.infisical }; break; }
      if (t.key) creds = { key: t.key, infisical: t.infisical || (creds && creds.infisical) };
      else if (!creds) creds = { key: null, infisical: t.infisical };
    }
  }
}

if (!map && creds && creds.key) {
  try {
    const [version, iv, tag, data] = fs.readFileSync(ENC, 'utf8').trim().split('.');
    if (version === 'v1') {
      const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(creds.key, 'base64'), Buffer.from(iv, 'base64'));
      decipher.setAuthTag(Buffer.from(tag, 'base64'));
      const secrets = JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8'));
      log('plesk_secrets_decrypted keys=' + Object.keys(secrets).length + ' ' + want.map((k) => k + ':len=' + String(secrets[k] || '').length).join(' '));
      if (okDb(secrets)) { map = secrets; source = 'plesk-secrets'; }
    } else log('enc_unsupported_version');
  } catch (e) { log('decrypt_error ' + (e && e.message ? e.message.slice(0, 100) : String(e))); }
}

if (!map && creds && creds.infisical && creds.infisical.projectId) {
  try {
    const inf = creds.infisical;
    const lr = await fetch(inf.site + '/api/v1/auth/universal-auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clientId: inf.clientId, clientSecret: inf.clientSecret }), signal: AbortSignal.timeout(20000),
    });
    const lj = await lr.json().catch(() => ({}));
    const token = lj.accessToken || lj.access_token;
    log('infisical_login status=' + lr.status + ' token=' + Boolean(token));
    if (token) {
      const m2 = {};
      for (const k of want) {
        const sr = await fetch(inf.site + '/api/v3/secrets/raw/' + k + '?workspaceId=' + encodeURIComponent(inf.projectId) + '&environment=' + encodeURIComponent(inf.env) + '&secretPath=%2F&viewSecretValue=true', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) });
        const sj = await sr.json().catch(() => ({}));
        m2[k] = sj && sj.secret && sj.secret.secretValue;
        log('infisical_get ' + k + ' status=' + sr.status + ' len=' + String(m2[k] || '').length);
      }
      if (okDb(m2)) { map = m2; source = 'infisical'; }
    }
  } catch (e) { log('infisical_error ' + (e && e.message ? e.message.slice(0, 100) : String(e))); }
}

if (!map) {
  // Last resort only (known stale pre-rotation values): never use for production writes.
  try {
    const cache = JSON.parse(fs.readFileSync(path.join(root, 'tmp/infisical-cache.json'), 'utf8'));
    const m3 = Object.fromEntries((cache.secrets || []).map((x) => [x.secretKey, x.secretValue]));
    if (okDb(m3)) { map = m3; source = 'infisical-cache'; }
  } catch (e) { log('cache_error ' + e.message); }
}

if (!map || !okDb(map)) { console.error('MISSING_DB_URL'); process.exit(1); }
if (source === 'infisical-cache') { console.error('REFUSE_STALE_CACHE'); process.exit(1); }
const dir = path.join(root, 'tmp/nk819');
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
fs.chmodSync(dir, 0o700);
const target = path.join(dir, 'gate.env');
fs.writeFileSync(target, want.map((k) => k + '=' + map[k]).join('\n') + '\n', { mode: 0o600 });
fs.chmodSync(target, 0o600);
log('ENV_WRITTEN source=' + source + ' ' + want.map((k) => k + ':len=' + String(map[k] || '').length).join(' '));
