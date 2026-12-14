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
| Approve / reject a deposit | `topups:approve` | super_admin, order_manager (owner policy) |
| View top-up history | `topups:read` | super_admin, support_agent, order_manager (to see what it approves) |
| Record a refund | `orders:refund` | super_admin, order_manager |
| Change a customer tier | `customers:write` | super_admin, catalogue_manager, order_manager |
| Run order/promotion maintenance (administrator) | `orders:write` / `promotions:write` | super_admin, order_manager / super_admin, catalogue_manager, marketing_manager |

### Owner decisions (2026-12-14)

1. **Deposit approval — decided.** Order managers approve deposits, so `order_manager` holds `topups:approve` and the `topups:read` needed to see the queue. Super Admin holds it too. No other role does.
2. **Wallet adjustments — decided.** Only `super_admin` holds `customers:credit`. No other role, including order managers, can move a wallet balance. A dedicated finance role was **not** created.
3. **Catalogue manager — unchanged.** It still edits customers and tiers and holds no money capability.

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
| Unit suites on the final candidate (10 files / 116 tests) | pass |
| DB suites on isolated MariaDB `nk_e2e_c01` (5 files / 24 tests) | pass |
| Live-server wallet/refund/fulfilment concurrency (12) | pass |
| Browser checks on the real Finance and Dashboard pages (9) | pass |

### Database-backed verification (isolated `nk_e2e_c01`)

Schema was applied with `prisma migrate deploy` from this worktree against a
local MariaDB database created for the purpose. No production data was touched.

| Surface | Proof |
|---|---|
| Summary = ledger = dashboard | `tests/db/financial-evidence-consistency.test.ts` compares all three for provider, manual, failed, pending and legacy orders and for deposits |
| Failed and pending attempts | `financial-classification` (3), `payment-invariants` (5) |
| Manually confirmed payments / approved deposits | `financial-classification`, `verified-slip-claim` (7) |
| Unknown historical provenance | `financial-evidence-consistency` legacy rows stay `unverified_historical` in every surface |
| Wallet precision | `monetary-precision` (unit) + `verified-slip-claim` |
| Wallet idempotency, duplicate slip, refund, fulfilment | `slip-attempt-race` (8) + live `financial-concurrency` (12) |

### Browser verification (Playwright, real pages, `127.0.0.1:4301`)

| Check | Result |
|---|---|
| Finance labels name the provenance the API returns (฿300 provider-verified, ฿70 admin claim, ฿30 legacy, ฿10 historical deposit) | pass |
| A 7-day ledger answer delayed 4 s cannot overwrite a newer 30-day selection | pass |
| The dashboard keeps the newest period under the same race | pass |
| `support_agent` sees no approve control, gets 403 on approve, and cannot open the ledger | pass |
| `order_manager` sees approve, but the credit button stays disabled | pass |

One label was corrected during browser review: the “รายการเก่าไม่มีหลักฐาน”
figure summed failed, pending and attempt-less orders while its note said
“ไม่มี PaymentAttempt”. The note now states both cases.

### Audit reproduction alignment

The supplied Audit 03, 04 and 05 packages are **not present** in this workspace
(searched by package name, `NK0x` identifiers and recent documents). Their
fixtures therefore could not be run literally. Reproduction used the recorded
finding descriptions and the regression suites above; this limitation is part
of the delivery, not hidden.

## 7. Migration

**None required.** No schema change, no column, no index, no data rewrite. The classifier reads existing columns only. A future migration is only justified if the shop wants an explicit provenance column written at settlement time; that is an owner decision, not a dependency of these corrections.

## 8. Outstanding credential remediation

No credential was rotated and no value is recorded here. This is a separate controlled maintenance operation and remains **open**.

**December exposure is not covered by the November rotations.** The November
rotations are historical evidence only. The December exposure stays
**outstanding** until a December rotation is performed *and* the revoked
credential is shown to fail (revocation evidence). Do not mark it closed on the
strength of the November records. Provider credential changes
(`NK_SLIP2GO_SECRET`, `NK_DISCORD_WEBHOOK_URL`) are a separate operation and
need owner authorization before anyone touches them.

| Credential | Exposure | Current status | Rotation prerequisite |
|---|---|---|---|
| `NK_CRON_SECRET` | Full value disclosed 2026-11-15 | Rotated 2026-11-15; verified 200 on four internal endpoints, old token 401, Plesk task 254 passed | none — historical, evidence retained |
| `INFISICAL_CLIENT_SECRET` | Full value disclosed 2026-11-15 | Rotated 2026-11-15; superseded client secret deleted in Infisical | none — historical |
| `NK_SLIP2GO_SECRET` (supplier) | Full value disclosed 2026-11-15 | **Not rotated** | Slip2Go merchant session; provider has no rotate endpoint and an IP allowlist blocks workstation testing |
| `NK_DISCORD_WEBHOOK_URL` | Partial (first 40 characters) disclosed 2026-11-15 | **Not rotated** | Discord session with Manage Webhooks on the target channel |

Production rotation requires explicit authorization and dependent-service verification (boot for Infisical, one slip check for Slip2Go, one sweep or Plesk task for cron, one test embed for Discord). Application corrections were **not** delayed for provider access.

## 9. Candidate

Branch `fix/security-financial-01`: two commits on top of `44d2dbf` — the
corrective (`c9b6ee3`, 28 files, +1,716 / −292) and the owner-policy /
verification follow-up (8 files, +527 / −14). The tip id is reported with the
delivery, because a commit cannot record its own hash.

No tag and no deployment. Build 764 remains the live baseline.
