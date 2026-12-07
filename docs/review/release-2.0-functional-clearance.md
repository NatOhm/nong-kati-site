# Nong Kati 2.0 — Functional Release Clearance

Date: 2026-12-07 · Candidate branch: `feature/2.0-business-operations-01`
Frozen functional commit: `024ce2c8a8d99c5bc9dbf165a87745e0691c28ba`
Parent commit before this freeze: `b8d8765`
Production: Build 739 (unchanged; no production migration or deployment performed).

This is a **targeted** clearance. The earlier audit, migration rehearsal and
general regression cycle are not repeated here; this document covers only what
the 2026-12-07 client brief changed.

---

## 1. Financial classification (Task 1)

`src/lib/reports/financials.ts` now separates these numbers, and the management
dashboard displays them separately:

| Category | Field | Rule |
| --- | --- | --- |
| Recognised product sales | `grossRevenueThb` | Every revenue-status order (VAT-inclusive). Still shown even without proof. |
| External payments received | `externalReceivedThb` | Only a succeeded **provider** attempt. |
| Wallet-funded purchases | `walletFundedSalesThb` | `paymentMethod = wallet`; a debit, **not** new cash. |
| Wallet deposits | `walletDepositsThb` | Completed positive `TopUpLog` from customer channels, by their own date. |
| Complimentary / admin-granted | `complimentaryOrders` | Zero-charge order: fulfilled, never revenue. |
| Unclassified historical | `unclassifiedRevenueThb` | Revenue-status order with no `PaymentAttempt` at all. |
| Manual claims | `manualClaimThb` | Manual settlement with a typed reference — a claim, **not** proof. |
| Refunds | `refundedThb` | Money actually returned. |
| VAT | `vatThb` | Saved per-order VAT amounts. |
| Recorded product costs | `recordedCostThb` | Immutable `OrderItem.unitCostThb` × quantity. |
| Grants / refund credit | `adminGrantedCreditThb`, `refundCreditThb` | Not customer money, never counted as cash in. |
| True money in | `totalIncomingCashThb` | External payments + wallet deposits. |

`cashReceivedThb` = external payments only. A wallet purchase adds to sales and
to `walletFundedSalesThb`, never to cash. A top-up followed by a purchase in the
same period therefore counts **฿100 once**, not ฿140.

No historical row is rewritten. Unproven rows remain visible as
`manualClaim` / `unclassified` / `walletDepositsUnverified`.

Pinned on the real engine (`tests/db/financial-classification.test.ts`, 3 tests):
provenance split, top-up + spend in one range, legacy/granted credit.

Admin workflow inspected for PDF page 17: there is no separate "create order"
form. The workflow is the manual payment confirmation on a customer's order
(`/api/v1/admin/orders/[id]/verify-payment`), which since Update 01 requires a
bank reference (`settleManualPayment`). That reference is now classified as a
claim, not as received money.

---

## 2. Outstanding safety conditions (Task 2)

| Condition | Evidence | Result |
| --- | --- | --- |
| Replay protection during rollback to Build 739 | Database-level unique indexes `PaymentAttempt_slipVerifiedRef_key` and `TopUpLog_slipVerifiedRef_key` (read from `information_schema`), `VerifiedSlipClaim` table present; `tests/db/verified-slip-claim.test.ts` (7) + `tests/db/slip-attempt-race.test.ts` (8) pass on MariaDB | **Closed.** The guard survives an application rollback because it is stored in the schema and data, not in the Build 739 binary. |
| Independently verified payment evidence for manual approvals | `manualClaimThb` is excluded from cash; only provider-settled attempts count. Classification test asserts a manual reference does not become received money. | **Closed for reporting.** Independent re-verification of a manual transfer remains a human/provider step; the system no longer asserts it as proof. |
| Historical top-ups without trustworthy references | `walletDepositsUnverifiedThb/Count` (completed credit with no `slipVerifiedRef` and not gateway-settled), shown separately; real-DB test asserts ฿25 unverified vs ฿50 admin grant. | **Closed.** |
| Missing or invalid slip timestamps | `slipTimeProblem` rejects impossible timestamps (`SLIP_STALE`, `SLIP_TIME_FUTURE`) while an unreadable timestamp is not a verdict; covered in `tests/business-operations-01.test.ts`. | **Closed in code.** A fresh live slip is still required to re-prove provider behaviour (spent test slip). |
| Consistent support notification count and destination | `/api/v1/admin/tickets/unread` counts distinct tickets with unread customer messages; `AdminShell` adds it to the bell badge; `AdminTopBar` links the bell to `/management/tickets` on every management page. | **No inconsistency found.** |
| Automatic wallet credit disabled | `data.ts` default `autoTopupEnabled: false`; live setting read from the clone DB reports **OFF**. | **OFF.** Must stay off until controlled production verification. |

---

## 3. Production data and authentication readiness (Task 3)

- **Read-only integrity check:** `scripts/prod-integrity-check.mjs` (SELECT only).
  Checks orphan variants, orphan/undeliverable gift codes, orphan stock moves,
  order items, payment attempts, top-ups, revenue orders without items, and
  stocked variants with no available code. Exit 1 on critical findings (no
  `--write` exists). Verified against the rehearsal clone: it detected the 20
  orphan variants present there and made no change.
- **Production records are not deleted.** Any orphan found must be reviewed and
  exported before removal, and removal is a separate owner-approved action.
- **Password reset configuration:** `src/lib/email/config.ts` is the single
  owner (`NK_RESEND_API_KEY`, `NK_RESEND_FROM_EMAIL`). The local `.env.local`
  has **neither**, so local delivery is unavailable (expected). Production
  configuration cannot be verified from this workstation; controlled test:
  `node scripts/reset-delivery-test.mjs --base=<origin> --email=<authorized
  test account>` — it reports the response and an explicit
  `EMAIL_DELIVERY_UNAVAILABLE` signal, without printing tokens.
- **Availability predicate:** every fulfilment path requires available
  `GiftCode` rows (`fulfilOrder`), including manual/template delivery methods,
  so requiring code inventory for availability cannot hide a sellable
  non-code product. The clone reports 46 active variants with stock but no
  code — those are genuinely undeliverable and are correctly hidden; they are
  an upload/stock backlog, not a regression.
- **Server-side checkout:** order creation re-reads price, tier and stock from
  the database and ignores client prices; payment claims run inside
  serializable/conditional transactions. No client-side price is trusted.

---

## 4. Release artifact and rollback (Task 4)

Freeze state and commands:

```bash
git log -1 --format=%H          # candidate commit (see freeze record)
sha256sum prisma/migrations/*/migration.sql prisma/migrations/migration_lock.toml
npm run typecheck
npm test
npm run lint
npm run secret:scan
npm run build                    # production build
```

Migration checksums at freeze:

```
411e8d2f…9069450  20261115000000_baseline
5d822058…f582bfc  20261117093000_giftcode_available_requires_variant
967cbafa…f6e8da5  20261129120000_delivery_templates
5f8de397…3a9aa5c  20261207000000_business_operations_01
00969ee0…f77f608  migration_lock.toml
0d7d1666…f64b9    prisma/schema.prisma
```

Gates at freeze: `tsc` 0 · eslint 0 · unit 1800 passed / 9 skipped · DB
financial+replay suites pass · `secret:scan` no leaks (789 commits) ·
production build succeeds.

**Backup before deploy (owner runs):**

1. Full MariaDB dump: `mysqldump --single-transaction --routines nongka_… >
   backup-<date>.sql`, store outside the docroot, record its sha256.
2. Copy the current `.next` to `.next.rollback-<build>` on the host.
3. Record the live bundle/GIT_SHA and the previous migration state.

**Rollback:**

1. Restore the `.next.rollback-<build>` directory and restart Passenger
   (`touch tmp/restart.txt`).
2. The new migration is additive. If it must be undone, restore the dump taken
   in step 1; no data is dropped by the app itself.
3. Verify `/api/v1/health` (`database: ok`), `/api/v1/products` 200, and the
   admin dashboard renders.

**Deployment:** HostAtom → Plesk bundle ritual only, after owner authorization.
Do not run a production migration or deploy from this candidate yet.

---

## 5. Client design decisions (Task 5)

Recorded in `docs/review/desktop-correction-decisions.md`. All eight approved
directions belong to the **descendant desktop workstream**, not this freeze.
No desktop redesign is included in the candidate.

## 6. Feedback tracking (Task 6)

`docs/client-feedback-status.md` §4 now lists every reconciliation item with
classification and evidence. **Limitation:** the original `งานเว็บ.pdf` is not
present in this workspace (no `.pdf` anywhere), so only pages **4** and **17**
named in the brief can be cited. Page numbers for the remaining findings cannot
be filled in until the file is supplied; nothing was guessed.

---

## 7. Release recommendation

**GO for the functional candidate**, with two conditions before production:

1. Resend is configured in production and one controlled reset email is
   delivered to an authorized test account (local keys are absent, so this was
   not provable here).
2. Auto-credit stays OFF until the controlled production verification.

**HOLD** on the desktop correction workstream (separate descendant branch) and
on enabling automatic wallet credit. No production migration/deployment has
been performed; it requires the owner's explicit authorization.
