/**
 * Detects credential-shaped *examples* in tracked files — the class gitleaks
 * does not model: a human-readable identity paired with a human-readable
 * password, in docs, fixtures, placeholders and message templates.
 *
 * Prints `path:line [rule]` only. Values are never printed.
 *
 *   node security-workstream/detect-credential-examples.mjs [root] [--strict] [--json]
 *
 * Default rules (fatal):
 *   credential-pair-inline    identity and password on one physical line
 *   credential-pair(±n)       identity line, password line within 4 lines
 *
 * Default rules (informational, exit 0):
 *   …[reserved-domain]        the identity is on an RFC 2606 reserved TLD
 *                             (.test/.invalid/.localhost/.local/.example),
 *                             so it cannot be a real account. Reported, not hidden.
 *
 * --strict adds (noisy, needs review before use as a gate):
 *   bearer-token, assigned-secret, email-password-inline
 *
 * Placeholder judgement runs on the MATCHED VALUE, never the whole line: a line
 * containing the word "placeholder" that also carries a real pair still fires.
 *
 * Exit 1 when a fatal finding exists, 0 otherwise (safe for pre-commit).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const JSON_OUT = args.includes('--json');
const STRICT = args.includes('--strict');
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd());

const SCAN_EXT = new Set([
  '.md', '.mdx', '.txt', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.html', '.yml', '.yaml', '.env', '.example',
]);
const SKIP_PATH = [
  /(^|\/)node_modules\//, /(^|\/)\.next\//, /(^|\/)\.git\//,
  /(^|\/)dist\//, /(^|\/)coverage\//, /package-lock\.json$/, /pnpm-lock\.yaml$/,
  // The positive-control corpus is credential-shaped ON PURPOSE: it exists so the
  // detector can be proven to fire. Excluded by exact path, not by value, so a
  // real pair anywhere else still trips the gate. Proven by running
  // `node scripts/security-controls/run-controls.mjs`.
  /(^|\/)scripts\/security-controls\//,
];

/** Fictional markers — applied to the matched value. */
const PLACEHOLDER_VALUE = [
  /example\.(com|org|net)/i, /^(user|account|mail|email)\d*$/i, /^pass(word)?\d*$/i,
  /^demo[-_]?/i, /^test[-_]?/i, /^sample[-_]?/i, /^dummy/i, /^changeme/i, /^xxxx+/i,
  /^<[^>]*>$/, /^\$\{.*\}$/, /^your[-_]/i, /^\*+$/, /REDACTED/i,
  /@nong-kati-test\.local$/i, /^(foo|bar|baz)\b/i, /^1234+$/, /^a{6,}$/i,
];

/**
 * Undeliverable domains: RFC 2606 reserved names, or no dot at all (`a@x`,
 * `admin@localhost`). An account there cannot be real, so the hit is reported
 * but does not fail the gate.
 */
const RESERVED_DOMAIN = /\.(test|invalid|localhost|local|example)$/i;
const isUndeliverable = (v) => {
  const d = domainOf(v);
  if (!d) return false;
  if (!d.includes('.')) return true;
  return RESERVED_DOMAIN.test(d);
};

const IDENTITY = /(?:✅\s*)?\b(mail|e-?mail|user(?:name)?|login|account)\b\s*[:=]\s*(\S*@\S+)/i;
const SECRET = /(?:✅\s*)?\b(pass(?:word)?|pwd|pin|รหัสผ่าน|รหัส)\b\s*[:=]\s*(\S{3,})/i;
const BEARER = /\bBearer\s+([A-Za-z0-9._~+/-]{20,})/;
const ASSIGNED = /\b(api[_-]?key|secret|token|password|passwd)\b\s*[:=]\s*["']([A-Za-z0-9_\-.]{16,})["']/i;
const INLINE_PAIR = /(\S+@\S+\.\w{2,})\s*[:|/]\s*(\S{4,})/;

const clean = (v) => (v ?? '').replace(/^['"`([]+|['"`)\].,;]+$/g, '');
const isPlaceholder = (v) => {
  const s = clean(v);
  return s === '' || PLACEHOLDER_VALUE.some((re) => re.test(s));
};
const domainOf = (v) => {
  const at = clean(v).indexOf('@');
  return at === -1 ? '' : clean(v).slice(at + 1).replace(/['"`)\].,;]+$/, '');
};

function trackedFiles() {
  // `git ls-files` only when the scan root IS the worktree root: from a subdirectory
  // it returns a subset, and inside an ignored directory it returns nothing at all —
  // which would make the harness silently pass.
  try {
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' }).trim();
    const same = path.resolve(top).toLowerCase() === path.resolve(root).toLowerCase();
    if (same) {
      const out = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
      const list = out.split('\0').filter(Boolean);
      if (list.length) return list;
    }
  } catch {
    /* not a git repo — walk */
  }
  const acc = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_PATH.some((re) => re.test(p + '/')) && e.name !== '.git') walk(p);
      } else acc.push(path.relative(root, p).split(path.sep).join('/'));
    }
  })(root);
  return acc;
}

const findings = [];
/** Passwords the repo itself refuses to create (`scripts/create-admin.ts` FORBIDDEN). */
const RETIRED_DEFAULT = new Set(['admin123', 'catalogue123', 'orders123']);

const push = (rel, line, rule, identity, secret, context = '') => {
  const undeliverable = identity ? isUndeliverable(identity) : false;
  // The password can be an expression with a literal fallback
  // (`process.env.X ?? 'catalogue123'`), so scan the quoted literals too.
  const quoted = [...(context || secret || '').matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2]);
  const retired = RETIRED_DEFAULT.has(clean(secret)) || quoted.some((v) => RETIRED_DEFAULT.has(v));
  findings.push({
    rel,
    line,
    rule,
    informational: undeliverable || retired,
    note: retired ? 'retired default password' : undeliverable ? 'undeliverable domain' : undefined,
  });
};

for (const rel of trackedFiles()) {
  if (SKIP_PATH.some((re) => re.test(rel))) continue;
  const ext = path.extname(rel).toLowerCase();
  if (!SCAN_EXT.has(ext) && !rel.endsWith('.env.example')) continue;
  let text;
  try {
    text = fs.readFileSync(path.join(root, rel), 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\u0000')) continue;
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 4000) continue;
    const id = IDENTITY.exec(line);
    const sec = SECRET.exec(line);

    if (id && sec && !isPlaceholder(id[2]) && !isPlaceholder(sec[2])) {
      push(rel, i + 1, 'credential-pair-inline', id[2], sec[2], line);
    } else if (id && !isPlaceholder(id[2])) {
      for (let j = Math.max(0, i - 4); j < Math.min(lines.length, i + 5); j++) {
        if (j === i) continue;
        const s = SECRET.exec(lines[j]);
        if (s && !isPlaceholder(s[2])) {
          push(rel, i + 1, `credential-pair(${j - i > 0 ? '+' : ''}${j - i})`, id[2], s[2], lines[j]);
          break;
        }
      }
    }

    if (!STRICT) continue;
    const be = BEARER.exec(line);
    if (be && !isPlaceholder(be[1])) findings.push({ rel, line: i + 1, rule: 'bearer-token', informational: false });
    const as = ASSIGNED.exec(line);
    if (as && !isPlaceholder(as[2]) && !/process\.env|env\[|os\.environ/.test(line))
      findings.push({ rel, line: i + 1, rule: 'assigned-secret', informational: false });
    const ip = INLINE_PAIR.exec(line);
    if (ip && !isPlaceholder(ip[1]) && !isPlaceholder(ip[2]))
      push(rel, i + 1, 'email-password-inline', ip[1]);
  }
}

const seen = new Set();
const unique = findings.filter((f) => {
  const k = `${f.rel}:${f.line}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});
const fatal = unique.filter((f) => !f.informational);

if (JSON_OUT) {
  console.log(JSON.stringify({ fatal: fatal.length, informational: unique.length - fatal.length, findings: unique }, null, 2));
} else {
  for (const f of unique) {
    console.log(`${f.rel}:${f.line} [${f.rule}]${f.note ? ` — ${f.note}, cannot be live` : ''}`);
  }
  if (fatal.length === 0) {
    console.log(`\n✔ no live-looking credential examples${unique.length ? ` (${unique.length} informational)` : ''}`);
  } else {
    console.log(`\n✖ ${fatal.length} live-looking location(s). Values are not printed on purpose.`);
  }
}
process.exit(fatal.length === 0 ? 0 : 1);
