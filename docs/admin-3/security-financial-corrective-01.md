# Security and Financial Integrity — Corrective Update 01

**Baseline:** production Build 764, commit `44d2dbfb7385b2d638f75f281c6c369f7065c624`.
**Branch:** `fix/security-financial-01`, created from that commit in an isolated worktree.
**Date:** 2026-12-14.
**Status:** application candidate ready for review. Nothing deployed. No production database write, no migration, no credential changed.

## 1. Finding → correction

| Finding | Correction | Where |
|---|---|---|
| NK05-01 | Every state-changing internal sweep now separates scheduled-service authentication (`NK_CRON_SECRET`) from administrator authorization, and an administrator needs the operation's own capability. A bare valid JWT no longer runs maintenance. Restricted roles get 403; a forced password change gets 403 `PASSWORD_CHANGE_REQUIRED`. | `src/lib/internalMaintenance.ts`; `internal/orders/expire`, `internal/orders/slip-recheck`, `internal/email-outbox/drain`, `internal/promotions/expire` |
| NK03-01, NK04-01, NK04-02, NK04-03, NK05-03 | One shared payment evidence classifier now feeds the financial summary, the ledger drill-down and the dashboard. Failed and pending provider attempts are not money. An administrator's settlement never inherits provider provenance. A duplicate-prevention reference (`slipVerifiedRef`) is not proof. Unknown historical data is labelled, not guessed. | `src/lib/payment/evidence.ts`; `src/lib/reports/financials.ts`; `admin/finance/ledger`; `admin/dashboard` |
| NK02-01, NK03-02 | Dashboard and Finance reporting use the same latest-request-wins guard as the inventory page. An older answer, or its error, cannot overwrite a newer period. | `src/lib/latestRequest.ts`; `management/finance/page.tsx`; `management/dashboard/page.tsx` |
| NK04-08 | A wallet adjustment with more than two decimals is refused before any write (`INVALID_PRECISION`), so a non-zero submission can never become a zero-value transaction. Decimal behaviour for valid amounts is unchanged. | `src/api/adminCustomers.ts` |
| NK05-04 | Money-moving actions have dedicated capabilities: `customers:credit` for wallet adjustments, `topups:approve` for manual deposit approval. Neither is held by a catalogue, order, support, finance-viewer or marketing role. | `src/types/auth.ts`; `admin/customers/[id]`; `admin/topups/[id]` |

## 2. Payment evidence classes

| Class | Meaning | Counted as verified incoming cash |
|---|---|---|
| `provider_verified` | A succeeded attempt on a real provider gateway, with no administrator marker | yes |
| `manual_confirmed` | `manual` gateway, or `slipVerifiedBy = admin:<id>` | no |
| `unverified_historical` | Revenue row with no readable provenance | no |
| `pending_verification` | A provider attempt exists and has not settled | no |
| `failed_attempt` | Only failed provider attempts | no |
| `internal_wallet` | Wallet purchase — a debit | no |
| `admin_credit` | Credit granted by the shop | no |
| `refund_credit` | Refund returned as wallet credit | no |
| `complimentary` | Zero-charge delivery | no |

Evidence is read from columns that already exist: `PaymentAttempt.status`, `gatewayName`, `slipVerifiedBy`, `webhookSignatureValid`; `TopUpLog.status`, `method`, `slipVerifiedRef`, `slipVerifiedBy`. No column was added, no historical row was rewritten, and no missing evidence was invented.

Manual deposit approval now writes `slipVerifiedBy = admin:<id>`, so the manual claim is distinguishable from provider verification from this release forward. Rows approved before this change read `slipVerifiedRef` without a verifier; they are classified `manual_confirmed`, not provider-verified.

## 3. Capability matrix (current)

| Action | Required capability | Roles that hold it |
|---|---|---|
| View finance ledger | `reports:read` | super_admin, catalogue_manager, finance_viewer, marketing_manager |
| Adjust wallet credit | `customers:credit` | super_admin |
| Approve / reject a deposit | `topups:approve` | super_admin |
| View top-up history | `topups:read` | super_admin, support_agent |
| Record a refund | `orders:refund` | super_admin, order_manager |
| Change a customer tier | `customers:write` | super_admin, catalogue_manager, order_manager |
| Run order/promotion maintenance (administrator) | `orders:write` / `promotions:write` | super_admin, order_manager / super_admin, catalogue_manager, marketing_manager |

### Owner decisions requested

1. **Deposit approval:** should `order_manager` keep this duty? It previously could approve (through `customers:write`). This update gives it to `super_admin` only, because the finding is about money authority. If order managers must approve deposits, grant `topups:approve` to that role — an explicit decision, not a silent default.
2. **Wallet adjustments:** should any role other than `super_admin` adjust credit? No role currently does. A dedicated finance role was **not** created.
3. **Catalogue manager:** it can still edit customers and tiers, but no longer moves money. Confirm that matches its job description.

## 4. Maintenance authorization contract

| Caller | Credential | Additional check |
|---|---|---|
| Scheduled service (Plesk task / GitHub cron) | `NK_CRON_SECRET` in `x-cron-token`, `x-outbox-token` or `Authorization: Bearer` | none — machine identity |
| Administrator | admin JWT | operation capability, live account state, no mandatory password change |
| Anyone else | — | 401 |
| Unconfigured secret | — | 503, fail-closed (unchanged) |

`internal/media/sweep` and `internal/settings/slip-retention` remain scheduled-only; they never accepted an admin JWT.

## 5. Monetary precision

`adminAdjustCustomerCredit` now:

- rejects a non-finite or zero amount (`INVALID_AMOUNT`);
- rejects more than two decimals (`INVALID_PRECISION`) instead of rounding to zero;
- rejects an amount that rounds to zero;
- keeps the existing `Decimal(10,2)` write and the idempotency contract unchanged.

## 6. Verification

| Check | Result |
|---|---|
| `tsc --noEmit` (whole project, worktree) | pass |
| ESLint on every changed file | 0 errors, 0 warnings |
| New: maintenance authorization (8) | pass |
| New: payment evidence classifier (13) | pass |
| New: summary provenance (1) | pass |
| New: ledger evidence rows (1) | pass |
| New: monetary precision (4) | pass |
| New: latest-request guard (4) | pass |
| Regression: admin authz matrix (11), stored accounts (47), nav sections, workspaces | pass |
| Regression: dashboard month scope (3), business operations (17), wallet month totals, credit adjustment email, top-up review | pass |
| Regression: housekeeping cron (6), order expiry, email outbox, slip re-check, slip retention, media sweep | pass |

Reused audit fixtures: the DB classification suite (`tests/db/financial-classification.test.ts`) gained the provider marker its fixture implied, and a new assertion path for failed/pending attempts runs without a database. The DB suites were **not** executed: they need a loopback `DATABASE_URL`, which this workstation does not have in the isolated worktree.

Not verified here: browser rendering of the Finance and Dashboard pages. The change is limited to the load guard and labels, but it was not viewed.

## 7. Migration

**None required.** No schema change, no column, no index, no data rewrite. The classifier reads existing columns only. A future migration is only justified if the shop wants an explicit provenance column written at settlement time; that is an owner decision, not a dependency of these corrections.

## 8. Outstanding credential remediation

No credential was rotated and no value is recorded here. This is a separate controlled maintenance operation and remains **open**.

| Credential | Exposure | Current status | Rotation prerequisite |
|---|---|---|---|
| `NK_CRON_SECRET` | Full value disclosed 2026-11-15 | Rotated 2026-11-15; verified 200 on four internal endpoints, old token 401, Plesk task 254 passed | none — historical, evidence retained |
| `INFISICAL_CLIENT_SECRET` | Full value disclosed 2026-11-15 | Rotated 2026-11-15; superseded client secret deleted in Infisical | none — historical |
| `NK_SLIP2GO_SECRET` (supplier) | Full value disclosed 2026-11-15 | **Not rotated** | Slip2Go merchant session; provider has no rotate endpoint and an IP allowlist blocks workstation testing |
| `NK_DISCORD_WEBHOOK_URL` | Partial (first 40 characters) disclosed 2026-11-15 | **Not rotated** | Discord session with Manage Webhooks on the target channel |

Production rotation requires explicit authorization and dependent-service verification (boot for Infisical, one slip check for Slip2Go, one sweep or Plesk task for cron, one test embed for Discord). Application corrections were **not** delayed for provider access.

## 9. Candidate

Branch `fix/security-financial-01`: one commit on top of `44d2dbf` (28 files,
+1,716 / −292). Its id is reported with the delivery, because a commit cannot
record its own hash.
No tag, no artifact, no deployment. Build 764 remains the live baseline.
