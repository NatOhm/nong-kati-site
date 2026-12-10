# Production incident — 2026-12-08: Plesk Import Dump recreated the database

Status: **recorded, not reconciled.** The write window cannot be reconstructed
from any evidence available on this workstation. No claim of zero data loss is
made.

## 1. What happened (owner's account, ICT)

| Time | Event |
| --- | --- |
| 01:56 | Production database export created (`tmp/prod-dump-20261208.zip`, 7,459,280 bytes). |
| 02:18:52 | Plesk **Import Dump** ran with `recreateDatabase` checked, so it dropped and recreated the production database. |
| ~02:33 | Production restored from the 01:56 export. |
| after | The approved additive migration was applied through Prisma; Build 744 was deployed. |

The restored database matched the 01:56 export: 30 products, 86 variants, 246
orders, 59 customers, 173 gift codes.

## 2. The open question

The restore proves the database equals the **01:56** state. It cannot prove that
no customer wrote anything between 01:56 and 02:18:52 or between 02:18:52 and
02:33, because those writes were removed with the recreated database and are
absent from the restored copy by construction.

The window is about **37 minutes**. During it the shop could accept orders,
slip uploads, wallet top-ups, registrations, support messages and fulfilments.
Any such write is lost unless separate evidence exists outside the database.

## 3. Evidence examined

| Source | Result |
| --- | --- |
| Workspace search for the dump (`prod-dump-20261208`, `20261208`, `Import Dump`, `recreateDatabase`) | **No file, no log, no note.** The export is not on this workstation. |
| Plesk File Manager, subscription home | The export **does exist on the host**: `httpdocs/nongka_nongkati_nongkatistore_prebuild744_20261208.sql.zip`, 7.1 MB, modified 2026-12-08 01:56. It was not opened, read or downloaded. |
| Repository records, both the app repo and the workspace | No incident report predates this file. |
| Production HTTP, read-only | Build 744 serves; `/api/v1/health` is `healthy` with `database: ok`; `/` and `/api/v1/products` answer 200. |
| GitHub Actions history | The health monitor runs every few hours; there is no run inside the 01:56–02:33 window, so it shows nothing about writes. |
| Local test database `nk_itest_giftcode` | A test database, not a copy of production; it cannot stand in for the missing rows. |

## 4. Evidence that exists but is not reachable from here

| Source | Why it is unavailable | What it would prove |
| --- | --- | --- |
| The 01:56 export itself | Present on the host at `httpdocs/nongka_nongkati_nongkatistore_prebuild744_20261208.sql.zip`, not on this workstation. | The exact baseline, and whether the restore was complete. It cannot show writes after 01:56. |
| Production `AuditLog`, `Order`, `PaymentAttempt`, `TopUpLog`, `Customer`, `EmailOutbox`, `SupportTicket` rows | The shop user is `@localhost` and SSH is disabled; this workstation cannot open the database. Restored rows also stop at 01:56. | Nothing about the gap: rows created in the window are gone. |
| Order-number sequence / auto-increment values | Same database access. **Weak evidence:** the restore resets every counter to the 01:56 state, so a lost order leaves no gap. Only a counter that was not reset (for example an external numbering service) could show one. | Little on its own; useful only next to an external log. |
| Plesk access and error logs | Outside the docroot; the panel needs a session this workstation does not have. | POSTs to order, slip, top-up and registration routes during the window. |
| Resend email log | Needs the dashboard login; no key or session is on this workstation. | Order confirmations, delivery and password-reset mail sent between 01:56 and 02:33. |
| Slip2Go provider log | Needs the merchant dashboard login. | Slip verification calls made during the window — direct evidence of attempted payments. |
| Omise | The shop's checkout uses the manual-transfer branch, which never calls a provider for these orders. | No independent record exists on this path. |

No automated reconstruction was attempted, as instructed. No production record
was read or changed.

## 5. Reconciliation outcome

**No active financial or operational discrepancy was observed.** The live
application is healthy, the restored row counts match the 01:56 export, and no
customer has reported a missing order in the records available here.

**This is not proof that none occurred.** The decisive checks — order-number
continuity and provider/email logs for the window — could not be run:

- order-number continuity needs a read-only database session that this
  workstation does not have;
- the Resend and Slip2Go dashboards need logins that are not available here.

The earlier statement "no customer data loss" is therefore **not supported** by
evidence and must not be repeated. The correct status is: **unverified, no
discrepancy found.**

## 6. Prevention

1. **Never run Import Dump against production.** Import into an empty scratch
   database, verify, then use the documented restore procedure
   (`docs/db-backup-restore.md`).
2. **Treat `recreateDatabase` as destructive.** The panel presents it as an
   option on a normal import; production credentials must not be used on that
   screen at all.
3. **Enable MariaDB binary logging** with at least 7 days of retention, so a
   dump plus the binary log allows point-in-time recovery. Without it, every
   minute between dumps is unrecoverable.
4. **Write order and payment events outside the database** as well: the app
   already writes structured server logs; ship them off-host so a database-level
   restore cannot erase them.
5. **Two-person check before a destructive panel action**, and a fresh snapshot
   immediately before any import.
6. **Keep the export off the workstation** long enough to verify it; the 7.4 MB
   export for this incident is not available anywhere this workspace can read.

## 7. Owner follow-up that would close this incident

- Export the **Resend delivery log** for 2026-12-08 01:30–03:00 ICT. A
  confirmation, delivery or reset mail in that window is proof of a write that
  the restored database does not hold.
- Export the **Slip2Go verification log** for the same window. A verified slip
  is proof of a payment attempt.
- Export the **Plesk access log** for the same window. POSTs to order, slip,
  top-up, registration and support routes name the affected customers.
- Only then compare with the restored rows. A row-level order-number check
  cannot prove anything by itself, because the restore reset the counters.

If any of those shows a transaction that the restored database lacks, the
incident becomes a financial discrepancy and needs separate resolution.
