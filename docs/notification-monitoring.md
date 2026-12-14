# Notification monitoring — what to read, and what not to alert on

Status: implemented in Package C (2026-12-14). Applies to
`GET /api/v1/internal/ops-health`.

## Why this exists

The email outbox (`EmailOutbox`) keeps every row it has ever written. A long
tail of failures from before the outbox retry path was fixed therefore stays in
the table forever — 21 rows on 2026-12-14. The old health payload reported one
number (`deadLetterEmails`) for all of them.

One number cannot answer "is something broken now?". Every reader that alerted
on it re-announced the same months-old rows on every check, which is how a
monitor becomes noise and then gets ignored. Historical rows are evidence and
must be kept; they are not an incident.

## What the endpoint now returns

```json
"notifications": {
  "failed": 21,
  "failedLast24h": 0,
  "lastFailureAt": "2026-11-19T08:12:44.000Z",
  "pending": 3
}
```

| Field | Meaning | How to use it |
| --- | --- | --- |
| `failed` | Every row with `status = 'failed'`, all time. | Context only. Never a threshold, never an alert condition. |
| `failedLast24h` | Rows that became `failed` in the previous 24 hours (`updatedAt` of the failing attempt). | The alert condition. A non-zero value means a failure happened since the last look. |
| `lastFailureAt` | `updatedAt` of the newest failed row, ISO-8601, or `null` when there are none. | Tells you whether `failed` is old news or minutes old. |
| `pending` | Rows still waiting to be delivered (`status = 'pending'`). | Queue health. A `pending` count that climbs and does not drain is the worker, not the mail provider. |

`deadLetterEmails` is still in the payload and equals
`notifications.failed`, so existing readers keep working.

## Interpretation rules

1. Alert when `notifications.failedLast24h > 0`.
2. Do not alert on `notifications.failed` alone. If it is non-zero but
   `failedLast24h` is 0, nothing new broke — read `lastFailureAt` if you need
   the age of the backlog.
3. `lastFailureAt` in the future of the 24-hour window is the same statement as
   `failedLast24h = 0`, expressed as a timestamp.
4. A rising `pending` with `failedLast24h = 0` points at a stopped or slow
   drain, not at delivery failures. The `internal/email-outbox/drain` sweep is
   the first thing to check.
5. Never delete or rewrite failed rows to make the number smaller. They are the
   audit trail of what a customer did not receive.

## Retention

All historical notification records are preserved. This change reads the table;
it does not prune, rewrite or retry anything.
