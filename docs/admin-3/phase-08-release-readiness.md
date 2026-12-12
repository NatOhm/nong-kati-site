# Phase 08 — Release readiness report (Admin 3.0)

Date: 2026-12-12
Candidate: `7f97e30` on `feature/admin-3.0-foundation`
Production baseline: Build 749 / `6629264`
Status: **release prepared, stopped at the authorization gate.**

Nothing in this phase touched production, Plesk, the production database or the deployment
branch. Automatic wallet credit and PIX-I05 remain OFF.

---

## 1. Resolved engineering defects

These are fixed and proven; they are **not** production risks.

| Defect | Fix | Evidence |
| --- | --- | --- |
| A repeated or retried wallet credit moved money twice | idempotency key + fingerprint, row lock, unique index, atomic ledger/audit | real HTTP + MariaDB 12/12; browser lost-response retry 15/15 |
| The success notice was erased by the drawer refresh | notice set after the refresh | browser harness 15/15 |
| Inventory handoff showed stale stock after Quick Add | latest-wins abort guard on load | Phase 03 harness 31/31, three consecutive runs |
| Deleting the last FAQ question did not clear it | explicit empty array clears | `tests/faq-settings.test.ts` 6/6 + Phase 07 harness |

## 2. Outstanding production risks

Carried forward. Each row states what is known and what is **not** proven.

### 2a. Historical incidents — not reconciled

| Risk | Status | What is missing |
| --- | --- | --- |
| Manual-confirmation double release: the admin manual path could settle two orders from one bank transfer (`release-2.0-final` §5, High) | Code path now requires a unique bank reference and writes `VerifiedSlipClaim` (Update 01, live since Build 739). | **No evidence that any historical duplicate settlement was searched for or reconciled.** This phase did not query production. |
| Top-ups without a trustworthy reference | Surfaced in reporting as `walletDepositsUnverifiedThb/Count`; never counted as cash in. | No reconciliation of those rows against bank records. Live count unknown. |
| Wallet credits made before this release | All existing `TopUpLog` rows keep `NULL` keys by design. | They cannot be de-duplicated after the fact; the ledger is the only record. |
| The 2026-11-22 incident left `.next.old` holding a `next dev` tree | Documented in `release-2.0-preflight.md`. | `.next.old` is **not** a rollback source until this deploy replaces it. |
| Supplier mailbox password was publicly served before 2.0 | Removed from the served tree. | No evidence in this repository that the password was rotated or the mailbox retired. Owner action. |

**Do not read these as reconciled.** There is no evidence trail for them in this workspace.

### 2b. Backup safeguards

| Requirement | Status |
| --- | --- |
| Nightly logical dump with `gzip -t` gate, SHA-256 sidecar and count-based pruning | Implemented (`scripts/backup-mariadb.sh`); rehearsed locally, not on the host. |
| Restore drill into a scratch schema with row-count parity | Implemented (`scripts/restore-drill.mjs`); used in earlier releases, not run against the current live dump. |
| Plesk full snapshot (files + database + media) | Plesk marks snapshots valid; a **restore of a Plesk snapshot has never been drilled** (it is destructive in place). |
| `.next.old` as a second application copy | One on-disk copy, no integrity record. Not a backup. |
| Backup contains media | Only the Plesk snapshot does. A database dump alone loses product images and private slips. |
| Encryption key in the backup | **No.** `NK_GIFT_CODE_ENCRYPTION_KEY` is an environment secret; without it stored gift codes are unreadable. |

### 2c. Unverified live operational capabilities

| Capability | Why it is unverified |
| --- | --- |
| Resend email delivery (password reset, order mail) | Local `.env.local` has no `NK_RESEND_*`. Only the wiring is unit-tested. |
| A fresh real Slip2Go verification | The test slip was already spent; only the provider's sandbox/mocks were exercised. |
| Live sign-in for the four non-exercised roles | Only `super_admin` and `finance_viewer` accounts exist locally. |
| Multi-process concurrency | Proven with one Next.js process and one MariaDB. |
| The owner's own browser profile | The browser proof used headless Chromium. |
| CI post-switch certification | The workflow needs `POSTSWITCH_TARGET_DATABASE_URL`, `PLESK_SSH_KEY`, `PLESK_SSH_HOST`; if they are still absent the job fails by design, not silently. |
| Automatic wallet credit | Disabled. Must stay disabled through this release. |
| PIX-I05 delivery templates | Disabled. Must stay disabled through this release. |

### 2d. Release-process risks found in this phase

1. ~~**The frozen commit has a stale unit test.**~~ **Closed:** corrected in `829db93`, test
   only, passes 4/4. No application or migration change.
2. **The build environment is not the documented one by default.** This workstation's Node is
   26.1.0; `package.json` requires `>=20.19 <21`. The artifact was therefore built with
   **Node 20.20.2 in a Linux container**, not with the usual local Windows build. Same commit,
   same lockfile, same stamp; the checksum in §3 identifies these exact bytes.
3. **`src/app/admin-3-preview` ships inside the build.** It is a design harness that returns
   404 in a production build (verified). It carries no data and no permission, but it is code
   in the artifact.
4. **Five baseline test failures** remain (stale resend/refund copy, two dead colour
   utilities, inline order-status labels, hero copy drift). None touches money, auth,
   inventory or fulfilment.

### 2e. Known product limitations

- Idempotency lives in a React ref: a full page reload during an unresolved submission
  loses the key. In-page retry is protected.
- Credit idempotency covers admin credits only; debits and refund credit are unchanged.
- Promotion scope shows counts, not names; no settings history; confirmation dialogs are a
  UI guard only; no staff 2FA reset; no live storefront preview; no paid-at timestamp.

---

## 3. Release readiness summary

| Item | Value |
| --- | --- |
| Frozen candidate | source commit and artifact identity below; branch `feature/admin-3.0-foundation` |
| Production baseline | Build 749 / `6629264` (its `buildId` must be read live at the window) |
| Artifact | `security-workstream/artifact-backups/nk-admin3-7f97e30.tar.gz` |
| Artifact SHA-256 | `a4cd6690ab8e4ee5f0dda06e85b0ebd7c96f54dd9798bc9230e3ca977ffe61e2` |
| Artifact identity | `BUILD_ID 6sN7RvRLepSfsT1LEdl6f` · `BUILD_NUMBER 762` · `VERSION 1.2.6` |
| Artifact boot test | healthy, `database: ok`, version/product/root/login 200, preview 404 |
| Migration | `20261212090000_wallet_adjustment_idempotency` — one pending, rehearsed, data unchanged |
| Migration rehearsal | applied in 4 s on an isolated copy; unique index enforced; 100k-row index build 1.05 s |
| Deployment runbook | `docs/admin-3/phase-08-deployment-runbook.md` (12 steps + rollback) |
| Migration runbook | `docs/admin-3/phase-08-production-migration.md` |
| Freeze record | `docs/admin-3/phase-08-release-candidate.md` |

## 4. Outstanding owner and employee acceptance

### Owner

1. **Decide the test correction.** Either authorize one test-only commit (the four-file
   working-tree change already exists) and re-freeze, or accept the stale test in writing.
2. **Complete Admin 3.0 visual acceptance.** Phase 07 inspected four of twelve screenshots;
   the other eight were generated but not opened. This is the owner's call, not a defect.
3. **Authorize the window and name the rollback decision maker.** Confirm the 02:00–03:00
   ICT slot and who can call a stop.
4. **Confirm Resend works in production** with one controlled reset email to an authorized
   address. The shop cannot send mail if this is wrong.
5. **Confirm the environment rows exist** before the window (presence only, never values):
   the five `INFISICAL_*` rows, `VERCEL_GIT_COMMIT_REF=master`, and the two Plesk Secrets.
6. **Accept the rollback rule:** if the application is rolled back, credit adjustments stay
   suspended until an idempotent build is live again.
7. **Confirm automatic wallet credit and PIX-I05 stay OFF.**
8. **Approve the real-money checks in the window:** one ฿9 order with a real slip, and one
   small credit on a named internal customer, reversed after verification.

### Employees

1. Operate the new confirm-and-retry message on credit adjustments; never press cancel and
   start again when the result is uncertain.
2. Walk through blocked order → restock → delivery on the live build with a supervisor.
3. Reconcile the ledger and audit rows from the window checks, and know who to call if a
   duplicate appears.

## 5. Recommendation

**GO for deployment authorization, with owner acceptance still open.** The engineering
blocker is closed: the candidate is now self-consistent (`829db93`), the artifact is rebuilt
from that exact source, and the migration is rehearsed with data intact.

Conditions attached to the GO:

1. Owner acceptance is recorded before the window: the remaining Phase 07 screenshots are
   still unreviewed, and email delivery plus a real slip are still unverified. Their
   procedures are in `docs/admin-3/phase-08-production-verification.md`; the pre-deployment
   half must pass before the window opens.
2. The window follows `phase-08-deployment-runbook.md` exactly: backup and its restore check,
   migration before the new build, `prisma generate`, restart, gate, then the smoke and money
   checks.
3. Credit adjustments are suspended during the migration and the restart, and again for the
   whole of any rollback.

Production access, the production migration and the deployment still need separate written
authorization. This phase stops here.
