# External integrations — safe verification matrix

Prepared 2026-12-05 for the Build 719/720 release candidate. **Nothing in this matrix was
executed against a live provider during the audit**, and no customer transaction was created.
Each row says who can run it, where, and what "verified" looks like.

Legend: **S** = sandbox/stub, verifiable from a workstation against the local build ·
**M** = manual owner check in a real browser/console · **P** = production-only, needs the live
host, the real credentials and (usually) a real customer-shaped action.

| Integration | Env keys (names only) | S | M | P | How to verify | Pass looks like |
| --- | --- | --- | --- | --- | --- | --- |
| Manual transfer (the live payment path) | none — `SiteSetting: manual-transfer` | ✅ | ✅ | ✅ | Local: checkout → order → upload slip. Production: `GET /api/v1/payments/manual-info` | Local order reaches `pending_payment`; the panel shows the account the settings hold |
| Slip verification — Slip2Go | `NK_SLIP2GO_SECRET`, optional `NK_SLIP2GO_BASE` | ⚠️ | ✅ | ✅ | Stub-shaped local run (`SLIP_VERIFY_BASE_OVERRIDE`); the real call only from the host (server IP is whitelisted, workstations are not) | `200200` valid / `200401` receiver / `200402` amount / `200501` duplicate; order self-confirms only on a valid slip |
| Slip verification — SlipOk (alternative) | `NK_SLIP_OK_KEY`, `NK_SLIP_OK_BRANCH` | ⚠️ | ✅ | ✅ | Only if the owner has switched provider; otherwise unset means "not used" | Unset keys leave the provider skipped, never a fake verdict |
| Card gateway — Opn/Omise | `NK_OMISE_SECRET_KEY`, `NK_OMISE_WEBHOOK_SECRET` | ⚠️ | ✅ | ✅ | Not the live path (keys are unset in production). If ever enabled: sandbox keys + a signed webhook replay | Checkout offers the channel only when the keys are present; webhook without `x-omise-signature` is refused |
| Transactional email — Resend | `NK_RESEND_API_KEY`, `NK_RESEND_FROM_EMAIL` | ✅ | ✅ | ✅ | Local: order confirmation + magic link with a test key. Production: one real send to the owner's address | `/api/v1/health` clean AND the message arrives; a half-configuration must show "not configured", never a fake "sent" |
| OAuth — Google | `NK_GOOGLE_CLIENT_ID`, `NK_GOOGLE_CLIENT_SECRET` | ✅ | ✅ | ✅ | Local callback against the dev client; production callback against the registered origin | Sign-in returns a session; an unregistered redirect URI is refused by the provider, not silently accepted |
| OAuth — LINE | `LINE_CHANNEL_ID`, `LINE_CHANNEL_SECRET` | ✅ | ✅ | ✅ | Same shape as Google | Same |
| OAuth — Facebook | `NK_FB_APP_ID`, `NK_FB_APP_SECRET` | ✅ | ✅ | ✅ | Same shape as Google (app must be in Live mode for production) | Same |
| SMS OTP — Twilio | `NK_TWILIO_ACCOUNT_SID`, `NK_TWILIO_AUTH_TOKEN`, `NK_TWILIO_FROM_NUMBER`, `NK_OTP_DEV_MODE` | ✅ | ✅ | ✅ | Local with `NK_OTP_DEV_MODE=1` (code logged, nothing sent). Production: one real OTP to the owner's own handset | Code arrives; `NK_OTP_DEV_MODE` must be unset in production or no SMS is sent at all |
| Rate limiting (shared) | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | ✅ | — | ✅ | Production `internal/ops-health` reports the limiter mode | Shared limiter reported, not the in-process fallback |
| Alerts | `NK_DISCORD_WEBHOOK_URL` | — | ✅ | ✅ | One test alert from the host only | Message appears; an unset webhook must not fail an order |
| Object storage / media | `NK_MEDIA_DIR`, `NK_SLIP_DIR` | ✅ | ✅ | ✅ | Local upload → file on disk under the media dir; production: one product image + one slip | Files land under the configured dir; slips are not web-served |
| Production environment | Plesk env (5 × `INFISICAL_*`, `VERCEL_GIT_COMMIT_REF`) + Plesk **Secrets** (`DATABASE_URL`, `DATABASE_DIRECT_URL`) | — | ✅ | ✅ | Presence check only — never read a secret value in the panel | Boot succeeds, `/api/v1/health` says `database: ok`, and no secret is displayed |
| Physical mobile devices | — | — | — | ✅ | iPhone (Safari) + Android (Chrome) on the real storefront | Safe-area, sticky buy bar, slip upload from the camera roll, keyboard not covering the field |

## Sandbox checks that were actually run

- **Slip verification, offline:** the receiver-policy and slip-verdict unit suites run against the
  captured provider shapes (valid, wrong amount, receiver mismatch, duplicate, delayed). They do
  not call the provider.
- **Payment safety, offline:** `NK_PAYMENT_MOCK` is ignored when `NODE_ENV=production`; the manual
  confirmation path is covered by `tests/manual-confirmation.test.ts` and the MariaDB invariant
  suite (one slip, one order, concurrent confirmations).
- **Email, offline:** `email/config.ts` is the single owner of "configured?"; the honesty tests
  assert that a half-configured mailer reports unconfigured rather than pretending to send.
- **OAuth / SMS, offline:** each provider is skipped while its keys are unset; the routes return a
  clear "provider not configured" instead of a broken redirect.

## Production-only checks that must be done by the owner, in this order

1. `GET /api/v1/version` reports the build you published, and `/api/v1/health` is `healthy` with
   `database: ok` and a low uptime.
2. One **real** order the owner places and pays themselves (smallest denomination): slip upload →
   admin confirm with a bank reference → codes delivered to the customer page. This is the only
   check that exercises the provider, the mailbox and the delivery path together.
3. One **real** OTP to the owner's handset (if phone sign-in is enabled), and one OAuth sign-in
   per provider that is configured.
4. One **real** email (order confirmation) — confirm it lands in the inbox, not only in Resend's
   dashboard.
5. Physical iPhone + Android pass on the live origin: homepage → category → product → cart →
   checkout, plus slip upload from the camera roll.
6. Delete the test order's codes afterwards, or leave it as the owner's own purchase — but do not
   ship the test customer data into reporting.

## What is explicitly out of scope here

- Load testing the payment path with real money.
- Enabling any provider that is unset in production (`NK_OMISE_*`, SlipOk, Upstash) as part of the
  release.
- Reading secret values from the Plesk panel or Infisical for verification. Presence, length and
  behaviour only.
