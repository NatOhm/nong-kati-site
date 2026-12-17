#!/usr/bin/env node
/**
 * scripts/check-topup-health.mjs — automatic top-up financial health check.
 *
 * Reads the existing read-only `GET /api/v1/internal/ops-health` with the
 * cron token (`x-cron-token`, same NK_CRON_SECRET as the other monitor
 * checks) and decides the top-up verdict HERE from the numbers — never from a
 * claimed `ok` field.
 *
 * FAIL conditions (exit 1):
 *   · one or more top-ups pending longer than 15 minutes;
 *   · any confirmed ledger ↔ VerifiedSlipClaim inconsistency;
 *   · any duplicate-reference row in the last 24 hours.
 *
 * A raw pending count is NOT a failure (a delayed bank slip can park briefly).
 * Provider errors are reported by ops-health and alerted at request time by
 * the route; this check does not keep the job red for 24 hours after a
 * provider recovers.
 *
 * EXIT CODES (same contract as monitor-health.mjs / check-sellable.mjs):
 *   0 = healthy
 *   1 = top-up financial attention required
 *   2 = the check could not run (no token, 401/503/404, unreachable,
 *       unreadable payload). Never read 2 as a financial incident by itself.
 *
 * Only node: builtins are used.
 */

const DEFAULTS = {
  url: 'https://nongkatistore.com',
  path: '/api/v1/internal/ops-health',
  timeoutMs: 15000,
  adminUrl: 'https://nongkatistore.com/management/topups',
};

const FLAG_ALIASES = {
  url: 'url',
  path: 'path',
  token: 'token',
  'timeout-ms': 'timeoutMs',
  webhook: 'webhook',
  'admin-url': 'adminUrl',
  help: 'help',
};

export function parseArgs(argv) {
  const opts = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = FLAG_ALIASES[arg.slice(2)] ?? arg.slice(2);
    if (key === 'help') return { ...opts, help: true };
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      opts[key] = true;
    } else {
      opts[key] = next;
      i++;
    }
  }
  return opts;
}

function listIssues(topups) {
  const issues = [];

  const stale = Number(topups?.pendingOlderThan15m);
  if (Number.isFinite(stale) && stale > 0) {
    const samples = Array.isArray(topups?.stalePending) ? topups.stalePending : [];
    const sampleText = samples
      .slice(0, 5)
      .map(
        (r) =>
          `${r.topupId} ฿${Number(r.amountThb).toFixed(2)} ${r.createdAt}`,
      )
      .join(', ');
    issues.push(
      `${stale} top-up(s) pending longer than 15 minutes` +
        (sampleText ? ` (${sampleText})` : ''),
    );
  }

  const duplicateRows = Number(topups?.duplicateRefLast24h);
  if (Number.isFinite(duplicateRows) && duplicateRows > 0) {
    issues.push(`${duplicateRows} duplicate-reference top-up row(s) in the last 24 hours`);
  }

  const confirmed = Number(topups?.integrity?.confirmedCount);
  if (Number.isFinite(confirmed) && confirmed > 0) {
    const rows = Array.isArray(topups?.integrity?.confirmed) ? topups.integrity.confirmed : [];
    const detail = rows
      .slice(0, 5)
      .map(
        (r) =>
          `${r.kind} topup=${r.topupId} ฿${Number(r.amountThb).toFixed(2)} ${r.createdAt}`,
      )
      .join('; ');
    issues.push(
      `${confirmed} confirmed ledger/claim inconsistenc${confirmed === 1 ? 'y' : 'ies'}` +
        (detail ? ` (${detail})` : ''),
    );
  }

  return issues;
}

/**
 * Pure verdict from the ops-health payload.
 * @returns {{ok: boolean, unusable: boolean, problems: string[], summary: string}}
 */
export function evaluateTopupHealth(payload) {
  const topups = payload && typeof payload === 'object' ? payload.topups : null;
  if (!topups || typeof topups !== 'object') {
    return {
      ok: false,
      unusable: true,
      problems: ['response carries no topups block'],
      summary: '',
    };
  }
  const numeric = [
    topups.pendingOlderThan15m,
    topups.duplicateRefLast24h,
    topups.integrity?.confirmedCount,
  ];
  if (!numeric.every((n) => Number.isFinite(Number(n)))) {
    return {
      ok: false,
      unusable: true,
      problems: ['topups block is missing numeric pending/duplicate/integrity counts'],
      summary: '',
    };
  }

  const problems = listIssues(topups);
  const summary =
    `pending ${Number(topups.pendingCount ?? 0)} ` +
    `(over 15m: ${Number(topups.pendingOlderThan15m)}), ` +
    `failed 24h ${Number(topups.failedVerificationLast24h?.total ?? 0)} ` +
    `(provider ${Number(topups.providerErrorsLast24h ?? 0)}), ` +
    `duplicate 24h ${Number(topups.duplicateRefLast24h)}, ` +
    `confirmed inconsistencies ${Number(topups.integrity?.confirmedCount ?? 0)}`;

  return { ok: problems.length === 0, unusable: false, problems, summary };
}

export function formatTopupAlert(problems, opts = {}) {
  const adminUrl = String(opts.adminUrl ?? DEFAULTS.adminUrl);
  const detail = problems.join('; ');
  return `🚨 nongkatistore.com top-up financial check failed: ${detail} — review ${adminUrl}`;
}

async function sendWebhook(url, message) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: message, content: message }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) console.warn(`⚠ webhook returned HTTP ${res.status}`);
  } catch (err) {
    console.warn(`⚠ webhook delivery failed: ${err?.message ?? err}`);
  }
}

function detail(text) {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed.error === 'string') return parsed.error;
  } catch {
    // not JSON
  }
  return text.slice(0, 200);
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(
      [
        'Top-up financial health check — pending age, duplicate refs, ledger/claim inconsistencies',
        '',
        'Flags:',
        `  --url <base>       default ${DEFAULTS.url}`,
        `  --path <path>      default ${DEFAULTS.path}`,
        '  --token <value>    cron token (or NK_CRON_SECRET from the env)',
        `  --timeout-ms <n>   default ${DEFAULTS.timeoutMs}`,
        '  --webhook <url>    POST {"text","content"} on failure',
        `  --admin-url <url>  default ${DEFAULTS.adminUrl}`,
        '',
        'Exit: 0 healthy / 1 top-up attention required / 2 the check could not run',
      ].join('\n'),
    );
    return 0;
  }

  const baseUrl = String(opts.url ?? DEFAULTS.url).replace(/\/+$/, '');
  const path = String(opts.path ?? DEFAULTS.path);
  const timeoutMs = Number(opts.timeoutMs ?? DEFAULTS.timeoutMs);
  const webhook = opts.webhook ?? null;
  const adminUrl = String(opts.adminUrl ?? DEFAULTS.adminUrl);
  const token = String(opts.token ?? env.NK_CRON_SECRET ?? '');

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    console.error(`✖ --timeout-ms must be a positive number (got ${opts.timeoutMs})`);
    return 2;
  }
  if (!token) {
    console.error(
      '✖ no cron token — set NK_CRON_SECRET (or --token). ops-health answers 401 without it.',
    );
    return 2;
  }

  const url = `${baseUrl}${path}`;
  let res;
  let text;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: 'application/json',
        'x-cron-token': token,
        'user-agent': 'nong-kati-topup-health-check/1.0',
      },
    });
    text = await res.text();
  } catch (err) {
    console.error(`✖ cannot reach ${url} — ${err?.message ?? err}`);
    return 2;
  }

  if (res.status === 404) {
    console.error(
      `✖ ${url} answered HTTP 404 — this build does not carry the endpoint yet. Not a top-up incident.`,
    );
    return 2;
  }
  if (res.status === 401 || res.status === 503) {
    console.error(
      `✖ ${url} answered HTTP ${res.status} (${detail(text)}) — check NK_CRON_SECRET in the server env and repo secret.`,
    );
    return 2;
  }
  if (!res.ok) {
    console.error(`✖ ${url} answered HTTP ${res.status} — ${detail(text)}`);
    return 2;
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    console.error(`✖ ${url} did not return JSON: ${text.slice(0, 200)}`);
    return 2;
  }

  const verdict = evaluateTopupHealth(body);
  if (verdict.unusable) {
    console.error(`✖ ${verdict.problems[0]}`);
    return 2;
  }

  if (!verdict.ok) {
    const line = `TOP-UP ATTENTION — ${verdict.problems.join('; ')}`;
    console.error(`✖ ${line}`);
    process.stdout.write(
      `::error title=nongkatistore.com top-up financial health::${line.replace(/\n/g, ' ')}\n`,
    );
    if (webhook) {
      await sendWebhook(String(webhook), formatTopupAlert(verdict.problems, { adminUrl }));
    }
    return 1;
  }

  console.log(`✓ top-up health — ${verdict.summary}`);
  return 0;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (invokedDirectly) {
  main()
    .then((code) => {
      process.exit(code);
    })
    .catch((err) => {
      console.error(`✖ top-up health check error: ${err?.message ?? err}`);
      process.exit(2);
    });
}
