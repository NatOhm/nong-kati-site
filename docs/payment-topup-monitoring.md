# Automatic top-up financial monitoring

Candidate branch `feature/payment-operational-readiness` (baseline Build 794,
`bb8a027`). Automatic top-up stays **OFF**; this document describes the
monitoring and alerts only. Improved monitoring does **not** resolve F-1
(currency risk) and does **not** create a THB-only guarantee.

## 1. What is monitored

| Signal | Where | Trigger |
| --- | --- | --- |
| Failed automatic verification | Discord via `notifyTopupException` | Top-up route parks a row with a failure code (`AMOUNT_MISMATCH`, `RECEIVER_*`, `INVALID_SLIP`, `SLIP_DELAYED`, `SLIP_STALE`, `SLIP_TIME_FUTURE`) |
| Parked for manual review | Discord via `notifyTopupException` | Automatic top-up is OFF, verifier not configured, or evidence could not be recorded |
| Duplicate bank reference | Discord via `notifyTopupException` (critical) | `DUPLICATE_REF` at evidence write or claim conflict, `SLIP_DUPLICATE` |
| Provider error / timeout | Discord via `notifyTopupException` | `UPSTREAM_ERROR`, `RATE_LIMITED`, `QUOTA_EXCEEDED`, `NOT_CONFIGURED`, `AUTH_FAILED` (including a thrown adapter) |
| Credit failure | Discord via `notifyTopupException` (critical) | Credit transaction failed after the slip verified |
| Financial discrepancy | GitHub monitor webhook (`PRODUCTION_ALERT_WEBHOOK`) | `integrity.confirmedCount > 0` in ops-health |
| Pending age | GitHub monitor webhook | Any top-up pending longer than 15 minutes |
| Duplicate rows in 24 h | GitHub monitor webhook | `duplicateRefLast24h > 0` |

Each Discord alert carries the **top-up ID, amount, safe reason code,
timestamp and the admin destination** (`https://nongkatistore.com/management/topups`).
It never carries a slip image, credentials, full bank reference or customer
email. `DUPLICATE_REF:<bank reference>` is reduced to `DUPLICATE_REF` before
formatting.

### Administrator notification bell

The existing bell (`AdminNotificationCenter`) reads the same read-only
`/api/v1/admin/ops/queues` endpoint as the dashboard. It adds five top-up
categories beside the five existing queues:

| Queue id | Thai label | Severity | Shows |
| --- | --- | --- | --- |
| `topupReview` | รายการเติมเงินรอตรวจสอบ | warning | Pending top-up with no failure code or a manual-review park |
| `topupFailed` | ตรวจสลิปอัตโนมัติไม่ผ่าน | warning / critical | Amount/receiver mismatch, invalid/delayed/stale slip; credit failure is critical |
| `topupDuplicate` | สลิปซ้ำ / เลขอ้างอิงการโอนซ้ำ | critical | Blocked `DUPLICATE_REF` / `SLIP_DUPLICATE` attempt |
| `topupProvider` | ผู้ให้บริการตรวจสลิปขัดข้อง | warning | Provider error, timeout, quota, auth/config failure |
| `topupIntegrity` | พบความไม่ตรงกันทางการเงิน | critical | Confirmed ledger/claim mismatch, grouped once per top-up |

Each unresolved transaction appears in exactly one queue: confirmed integrity
findings take precedence, then pending rows by the most specific reason. A
resolved (completed or failed) row leaves the pending queues on the next
refresh. Each item links to `/management/topups?status=…&topup=<id>`, which
filters and highlights that row. New queues require `topups:read`, so roles
without that permission do not see them. The bell reads the database directly,
so it keeps working when Discord is unavailable.

## 2. Read-only ops-health block

`GET /api/v1/internal/ops-health` now returns:

```
topups: {
  pendingCount, oldestPendingAt, pendingOlderThan15m,
  stalePending: [{ topupId, amountThb, createdAt }],   // up to 10 samples
  failedVerificationLast24h: { total, duplicate, provider, mismatch, other },
  providerErrorsLast24h,
  completedLast24h,
  duplicateRefLast24h,
  integrity: {
    confirmedCount, confirmed: [{ kind, topupId, amountThb, createdAt, detail }],
    confirmedTruncated, byKind,
    historicalCompletedBankTransfers, manualApprovedBankTransfers,
    manualApprovedWithoutClaim
  }
}
```

Auth: `NK_INTERNAL_TOKEN` bearer, `x-cron-token` with `NK_CRON_SECRET`, or an
admin JWT. Anonymous callers get 401. The endpoint is never public and returns
no customer data or bank references.

### Confirmed vs historical/manual

`integrity.confirmed` counts only:

- automatic completion (`slipVerifiedBy` starts `slip2go:` or `slipok:`) with
  no `VerifiedSlipClaim` for the same top-up ID;
- automatic completion whose claim amount or bank reference differs;
- a top-up claim whose `TopUpLog` row is missing or not `completed`;
- a top-up claim whose amount differs from its completed row.

These are **not** confirmed inconsistencies and never alert:

- completed bank transfers with `slipVerifiedBy = null` (historical rows from
  before automatic verification) — counted in `historicalCompletedBankTransfers`;
- legitimate manual approvals (`slipVerifiedBy = admin:<id>`) — counted in
  `manualApprovedBankTransfers`; a missing claim for one is counted in
  `manualApprovedWithoutClaim` for context only.

The check compares ledger rows and slip claims. It does not reconstruct the
whole wallet balance from an independent ledger.

### Blocked duplicates vs confirmed duplicate credits

- A **blocked duplicate attempt** is a parked row with `failureReason`
  `DUPLICATE_REF…` or `SLIP_DUPLICATE`. It never credits. It is counted in
  `failedVerificationLast24h.duplicate` and `duplicateRefLast24h`; it is not a
  `integrity.confirmed` finding.
- A **confirmed duplicate credit** cannot be stored under the current unique
  indexes (`VerifiedSlipClaim.ref` and `TopUpLog.slipVerifiedRef`). If one ever
  appears, it shows as a confirmed ledger/claim mismatch in `integrity`.

### Query bounds

The production baseline on 2026-12-17 held 12 completed top-ups and 25 slip
claims. The read queries use indexes (`TopUpLog.createdAt`,
`VerifiedSlipClaim.workflow`) and return at most 10 stale samples. The integrity
comparison reads all `topup` claims and their matching rows; it adds no limit
because a truncated read would report false missing claims.

## 3. Monitor wiring

`.github/workflows/prod-health-monitor.yml` runs
`scripts/check-topup-health.mjs` with the existing `NK_CRON_SECRET` and
`PRODUCTION_ALERT_WEBHOOK`. Exit codes: `0` healthy, `1` attention required,
`2` the check could not run (never read as a financial incident by itself).

Run locally:

```bash
NK_CRON_SECRET=… node scripts/check-topup-health.mjs --url https://nongkatistore.com
```

## 4. Configuration to verify before activation

| Setting | Purpose | How to verify |
| --- | --- | --- |
| App `NK_DISCORD_WEBHOOK_URL` | Request-time top-up exception alerts | `/management/settings` → notification section → **ส่งข้อความทดสอบ** (admin session required) |
| GitHub repo secret `PRODUCTION_ALERT_WEBHOOK` | Monitor failure alerts (same Discord webhook) | GitHub → Settings → Secrets → Actions; run the workflow manually once |
| GitHub repo secret `NK_CRON_SECRET` | Auth for `ops-health` read by the monitor | Must equal the server value; the monitor fails loudly if unset |
| `HEALTHCHECKS_PING_URL` | Dead-man switch for red runs | Already set; a red top-up step makes the job red and reports `/fail` |

The webhook values are never committed. This candidate could not re-run the
live settings test because the admin session was expired; re-test it once an
admin session is available.

## 5. Limitations

### Monitoring frequency

- GitHub `schedule` on this public repo lands **4–5 times a day, 3–5 hours
  apart** (measured 2026-11-05), not every 10 minutes. `pendingOlderThan15m`
  can therefore be detected hours late.
- Runner IPs can be blocked by Imunify360 (HTTP 403); the check then exits `2`
  and does not prove the ledger is clean.
- The request-time Discord alert in the top-up route is the timely channel.

### Notification delivery

- Discord sends are fire-and-forget: 5 s timeout, no retry, no delivery
  record. A Discord outage or removed webhook loses the alert but the database
  row remains.
- Dedupe is process-local memory: one exact top-up + reason per 30 minutes,
  and provider-error alerts are capped to one per minute. It resets on app
  restart and is not shared across processes. No migration or worker was
  added.
- A failed Discord alert never interrupts or rolls back a credit. Credit and
  claim remain in one Serializable transaction; alerts run after the write.
- No automatic disable, refund or repair. A person still reviews pending,
  duplicate, and mismatch rows and can turn automatic top-up OFF.

### Scope

- Improved monitoring does not close F-1 currency risk or guarantee THB-only.
- The admin notification bell now shows the five top-up categories through the
existing ops-queues endpoint; it has no separate push channel of its own.
- Credit-email failures remain console-only (unchanged).
