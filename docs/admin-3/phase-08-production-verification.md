# Phase 08 — Controlled production verification (email and slip)

Status: **procedures only. None of these checks has been run.**
Production access is not authorized. They run inside the approved window described in
`docs/admin-3/phase-08-deployment-runbook.md`.

Two kinds of check are separated on purpose:

- **Pre-deployment checks** run against the current live build (Build 749) before anything
  changes. They answer "is the provider reachable at all".
- **Post-deployment checks** need the new application. They answer "does the new build do it".

A pre-deployment check that fails is cheap: the release has not started. A post-deployment
check that fails is expensive: the new build is live.

---

## 1. Email delivery

One owner: `src/lib/email/config.ts` reads `NK_RESEND_API_KEY` and `NK_RESEND_FROM_EMAIL`.
Sending is Resend over HTTP. The SMTP fields in the settings tab cannot send mail — never
debug a mail failure there.

### Pre-deployment (current live build)

| # | Check | How | Pass |
| --- | --- | --- | --- |
| E1 | Keys exist | Plesk / Infisical: confirm the **names** `NK_RESEND_API_KEY` and `NK_RESEND_FROM_EMAIL` are present. Never read the values. | both present |
| E2 | Resend account healthy | Resend dashboard: sending domain verified, key active, quota not exhausted, recent bounces normal | domain verified, key active |
| E3 | The app accepts a reset request and believes it can send | `node scripts/reset-delivery-test.mjs --base=https://nongkatistore.com --email=<authorized owner-controlled address>` | exit 0, and the body does not say `EMAIL_DELIVERY_UNAVAILABLE` |
| E4 | The message actually arrives | Owner opens that mailbox | message within 5 minutes |
| E5 | Resend logs the delivery | Resend dashboard, last 15 minutes | status `delivered`, not `bounced`/`failed`/`rate_limited` |

Use an owner-controlled test address only. Never a customer address. The script prints no
token and no key.

If E3 fails with `EMAIL_DELIVERY_UNAVAILABLE`, the app has no usable sending configuration:
stop before the window. This is not a reason to roll back a build; it is a reason not to
start.

### Post-deployment (needs the new application)

| # | Check | How | Pass |
| --- | --- | --- | --- |
| E6 | Credit-adjustment email from the new drawer | Credit ฿1 to the named internal test customer with a reason | response `emailed: true`; mailbox receives the Thai template with amount and new balance |
| E7 | The reversal emails too | Deduct the same ฿1 with a reason | `emailed: true`; second message received |
| E8 | Reset link end to end | `/management/login` → forgot password → open the link from the mailbox | link sets a new password; TOTP still required; sign-in works |
| E9 | Order confirmation email | The ฿9 order from runbook step 10 | confirmation message received |

A mail failure never undoes a committed adjustment; the response says `emailed: false`. If
E6 shows `emailed: false` while E1–E5 passed, capture the response, the customer email used
and the Resend log, then fix forward. Do not repeat the credit to "make the mail send".

---

## 2. Slip verification (Slip2Go)

Provider contract: `POST {NK_SLIP2GO_BASE}/api/verify-slip/qr-base64/info` with
`Authorization: Bearer <NK_SLIP2GO_SECRET>`, default base `https://connect.slip2go.com`.
Verdicts: `200200` valid · `200401` receiver mismatch · `200402` amount · `200404` delayed
(Bangkok Bank publishes 2–3 minutes late) · `200501` duplicate · `401005/401006` quota ·
`401007` IP not whitelisted.

Two facts that decide how a result is read:

1. **Every retry is a paid provider call**, and a slip can be used once — a resubmit answers
   `200501`. A fresh genuine slip must be reserved for the window.
2. **A genuine Bangkok Bank slip to `199-1-73578-6` prints `199-1-xxx786`** (the middle is
   masked). The receiver check is containment plus a positional mask compare; a masked window
   such as `3578` is not a second account. Never edit the settings to make a mask match.

### Pre-deployment (current live build, no provider call)

| # | Check | How | Pass |
| --- | --- | --- | --- |
| S1 | Secret present | confirm `NK_SLIP2GO_SECRET` exists (name only) | present |
| S2 | Base URL | `NK_SLIP2GO_BASE` unset (uses the documented default) or set to `https://connect.slip2go.com` | correct |
| S3 | Server IP whitelisted | Slip2Go console: `147.50.254.11` on the allow list | listed |
| S4 | Quota | Slip2Go console: remaining verifications this month | more than the number of checks in this window |
| S5 | A fresh slip exists | owner confirms one unused genuine slip for a real ฿9 order | available |
| S6 | Duplicate protection on | provider setting `checkDuplicate` enabled | enabled |
| S7 | No stuck payment queue | admin order list: count of `pending_payment` and `pending_manual_fulfilment` older than 24 h | recorded, not necessarily zero |

S1–S6 are console and env checks: no money, no provider call, no order. S7 is a baseline so a
stuck order after the deploy can be told apart from one that was already stuck.

### Post-deployment (needs the new application)

| # | Check | How | Pass |
| --- | --- | --- | --- |
| S8 | Real slip, real order | ฿9 order, real transfer, upload the genuine slip | provider verdict returned; on `200200` the order completes and the codes are delivered |
| S9 | Delayed slip is not a dead end | if the verdict is `200404 SLIP_DELAYED`, the panel keeps the order usable and the retry works after a few minutes | retry reaches a final verdict; no second order needed |
| S10 | Receiver comparison is honest | read the recorded `slipReceiver` and compare it with `199-1-73578-6` | accepted when containment holds; a masked BBL window is accepted, not flagged |
| S11 | Duplicate is refused | upload the **same** slip against a second order | `200501` duplicate; the second order is not settled |
| S12 | Wrong amount is refused | **not run live** — it needs a second genuine slip with a different amount | none; recorded as an untested path |
| S13 | No double settlement | after S8, one `PaymentAttempt`, one order settlement, one set of codes | exact |

If S8 returns `500 FULFILMENT_FAILED`: the order must exist as `pending_manual_fulfilment`,
not be lost. That is the designed parking behaviour; fulfil it by hand and record it.

If S8 returns `200401 RECEIVER_MISMATCH` on a genuine BBL slip: that is the known mask-middle
case. Stop the check, keep the order, and escalate — do not change the receiver settings and
do not approve the order "to move on" without the owner's decision.

If S8 returns `401007`: the server IP is not whitelisted. Nothing on the application can fix
that; pause slip verification and tell the owner.

---

## 3. Which checks need the new build

| Check | Old build is enough | Needs the new build |
| --- | --- | --- |
| E1–E5 email reachability and delivery | yes | — |
| E6–E9 email through the new admin drawer and login | — | yes |
| S1–S7 provider readiness | yes | — |
| S8–S13 real slip, retry UX, receiver record, duplicate | — | yes |

The two capabilities that are **only** provable after the deploy are therefore: the new
credit-adjustment email/notice path, and the real slip flow on the new order screens.

## 4. Evidence to record

For every check: the check id, the time (ICT), who ran it, the exact output or verdict code,
and the row ids touched.

| Field | Example |
| --- | --- |
| Provider verdict | `200200` |
| Slip reference | `016301135420CTF09818` |
| Masked receiver | `199-1-xxx786` |
| Order | `NK-2026-000183` |
| Order status after | `completed` |
| Codes delivered | `9` |
| Credit key | `8f2c…` (the browser key) |
| Ledger row id / audit row id | `cmx…` / `cmx…` |
| Email response | `emailed: true` |

No secret value, token or full account number goes into the log.

## 5. Stop rules

| Failure | Effect on the release |
| --- | --- |
| E1/E2 fail before the window | do not start; the shop cannot send mail |
| E3–E5 fail before the window | do not start; treat mail as broken |
| E6–E9 fail after the deploy | fix forward; mail is not the money path; keep monitoring |
| S1–S6 fail before the window | do not start the slip check; decide with the owner whether to deploy with manual confirmation only |
| S8/S13 fail after the deploy | treat as a payment failure: stop new orders, follow the rollback criteria |
| S10 receiver mismatch on a genuine slip | stop the check, escalate to the owner |
| S11 duplicate is accepted | stop: money can be taken twice; roll back per the runbook |

## 6. Safeguards that stay in force

These are not changed by this phase and apply during the verification:

1. Database backup and its integrity check run before the migration (runbook steps 3–4).
2. The migration runs before the new build is served; the new columns are never dropped by a
   rollback.
3. TLS verification is never disabled.
4. Incident reconciliation stays an open owner item; this document does not claim any
   historical incident is reconciled.
5. A rollback keeps the idempotency columns and suspends administrator credit adjustments.
6. Automatic wallet credit stays OFF.
7. PIX-I05 delivery templates stay OFF.
