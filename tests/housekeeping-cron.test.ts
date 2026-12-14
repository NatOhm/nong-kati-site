/**
 * Housekeeping cron wiring — audit finding 2 (2026-10-26).
 *
 * The sweep endpoints (orders/promotions expiry, email-outbox drain, slip
 * retention) existed and were correct but had NO caller anywhere:
 * `pending_payment` rows never expired and the outbox drained only after a
 * confirmation. prod-health-monitor.yml is now their scheduler (GitHub cron
 * is the only always-on scheduler available on shared hosting), pinned here
 * the same way G8 pins the health monitor's own wiring — a refactor must not
 * be able to silently unplug it.
 *
 *  H1 — both schedules exist: the 10-minute sweep tick and the daily tick.
 *       (The daily entry caught a real regression while this gate was being
 *       written: the `- cron:` line for it was dropped while its comment
 *       shipped.)
 *  H2 — every internal endpoint this job owns is curled with the cron
 *       secret header.
 *  H3 — the two storage jobs have exactly ONE owner. afdb89a (Package B,
 *       2026-12-14) moved the 30-day slip retention and the media-orphan
 *       sweep to the Plesk scheduler (03:45 daily) because GitHub `schedule`
 *       is best-effort on a public repo and the daily tick was being throttled
 *       away — those two jobs had never run from here. A second caller would
 *       mean two deletions a day, so this gate now forbids the paths instead
 *       of pinning the old daily-only `if` branch.
 *  H4 — an unset NK_CRON_SECRET fails the step loudly (exit 1 + ::error)
 *       instead of letting the endpoints 503 in silence — silent
 *       disablement was the original bug.
 *  H5 — every route the cron calls accepts the `x-cron-token` header the
 *       workflow actually sends. Found on the live server (2026-10-26):
 *       drain read only `x-outbox-token`, so its tick would have 401'd in
 *       production forever while every workflow-side assertion stayed green.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const workflow = readFileSync(
  path.join(process.cwd(), '.github/workflows/prod-health-monitor.yml'),
  'utf8',
);

describe('housekeeping cron wiring (prod-health-monitor.yml)', () => {
  it('H1: keeps both schedules — the 10-minute sweep tick and the daily tick', () => {
    expect(workflow).toContain("- cron: '*/10 * * * *'");
    expect(workflow).toContain("- cron: '17 3 * * *'");
  });

  it('H2: curls every internal endpoint it owns with the cron secret header', () => {
    for (const ep of [
      'internal/orders/expire',
      'internal/promotions/expire',
      'internal/email-outbox/drain',
      'internal/orders/slip-recheck',
    ]) {
      expect(workflow, `${ep} must be called by the housekeeping step`).toContain(ep);
    }
    expect(workflow).toContain('-H "x-cron-token: $NK_CRON_SECRET"');
    expect(workflow).toContain('${{ secrets.NK_CRON_SECRET }}');
  });

  it('H3: the two storage jobs have one owner — GitHub must not call them', () => {
    const endpointsLine = workflow
      .split('\n')
      .find((line) => line.trim().startsWith('endpoints="internal/orders/expire'));
    expect(endpointsLine, 'the housekeeping endpoint list is missing').toBeTruthy();
    expect(endpointsLine).not.toContain('internal/settings/slip-retention');
    expect(endpointsLine).not.toContain('internal/media/sweep');

    // Absent from every curl in the job, not just from the list: a hardcoded
    // `curl …/slip-retention` below would be a second scheduler just as surely
    // as a longer endpoint line. Both are destructive, so the check is on the
    // path, and the media sweep must never run without `apply=1` handling here.
    expect(workflow).not.toContain('/api/v1/internal/settings/slip-retention');
    expect(workflow).not.toContain('/api/v1/internal/media/sweep');

    // And the file must say where they went, so a future reader does not
    // "restore" them as a missing caller.
    expect(workflow).toContain('Plesk scheduler');
    expect(workflow).toMatch(/one owner/i);
  });

  it('H4: an unset secret fails the step loudly instead of failing silently', () => {
    const guardAt = workflow.indexOf('if [ -z "$NK_CRON_SECRET" ]');
    expect(guardAt, 'NK_CRON_SECRET guard missing from the housekeeping step').toBeGreaterThan(-1);
    const guardBlock = workflow.slice(guardAt).split('\n').slice(0, 4).join('\n');
    expect(guardBlock).toContain('::error title=NK_CRON_SECRET missing');
    expect(guardBlock).toContain('exit 1');
  });

  it('H5: every called route accepts the x-cron-token header the workflow sends', () => {
    const routes = [
      'internal/orders/expire/route.ts',
      'internal/promotions/expire/route.ts',
      'internal/email-outbox/drain/route.ts',
      'internal/orders/slip-recheck/route.ts',
      'internal/settings/slip-retention/route.ts',
      'internal/media/sweep/route.ts',
    ];
    // The shared helper (NK05-01) reads the header for the sweeps that route
    // administrators through it; media/slip-retention still read it directly.
    const helper = readFileSync(
      path.join(process.cwd(), 'src/lib/internalMaintenance.ts'),
      'utf8',
    );
    expect(
      helper.includes("headers.get('x-cron-token')"),
      'the shared maintenance helper must read x-cron-token',
    ).toBe(true);

    for (const r of routes) {
      const src = readFileSync(path.join(process.cwd(), 'src/app/api/v1', r), 'utf8');
      const readsDirectly = src.includes("headers.get('x-cron-token')");
      const usesHelper = src.includes('authorizeMaintenance');
      expect(
        readsDirectly || usesHelper,
        `${r} must read x-cron-token (directly or through authorizeMaintenance) — ` +
          `the workflow sends ONLY that header; an endpoint that reads only ` +
          `x-outbox-token 401s in production forever`,
      ).toBe(true);
    }
  });

  it('H6: a failed sweep run also pings the alert webhook (once per run)', () => {
    // Annotations only reach humans who open CI. A sweep dead for weeks with
    // nobody looking is exactly the failure mode this whole monitor exists to
    // prevent — so the run must also POST to PRODUCTION_ALERT_WEBHOOK.
    expect(workflow).toContain('PRODUCTION_ALERT_WEBHOOK');
    expect(workflow).toContain('housekeeping failed:$failed');
    // Dual shape: Discord ignores `text` and Slack ignores `content`.
    expect(workflow).toContain('\\"text\\":');
    expect(workflow).toContain('\\"content\\":');
    // Must be gated on an actually-failed run, or every 10-minute tick pings.
    expect(workflow).toContain('if [ "$fail" = "1" ] && [ -n "$PRODUCTION_ALERT_WEBHOOK" ]');
  });
});
