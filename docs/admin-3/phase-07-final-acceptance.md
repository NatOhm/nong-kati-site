# Admin 3.0 — Phase 07 final engineering acceptance

Date: 2026-12-12
Branch: `feature/admin-3.0-foundation`
Candidate under acceptance: commit **after** `7dbfdd8` (this document's commit). Parent is the Phase 06 candidate.
Environment: isolated local worktree `webapp/nong-kati/nong-kati/.worktrees/admin-3-foundation`, MariaDB container `nk-mariadb` at `127.0.0.1:3307/nk_admin3`, dev server `http://127.0.0.1:3103`.

No production access, no Plesk, no deployment, no production database connection, no customer data. Feature freeze respected: no new business capability, no storefront redesign, no database migration, no payment or accounting rewrite, no Living Hero integration. `docs/admin-3/database-architecture.md` is untouched (still untracked).

## 1. Candidate and environment verification

- Source baseline confirmed with `git log`: Phase 06 candidate `7dbfdd8`, parent `4d27aff`, on `feature/admin-3.0-foundation`.
- Changes made during Phase 07 (all inside the approved scope):
  - `src/app/management/inventory/page.tsx` — latest-wins load (stock-refresh fix).
  - `src/lib/faqSettings.ts` — an explicit empty FAQ list now clears (defect found in Task 7).
  - `tests/faq-settings.test.ts` — pins the clear behaviour.
  - `docs/admin-3/tools/verify-phase03.mjs` — waits for the banner value, not a fixed 1.2 s.
  - `docs/admin-3/tools/verify-phase04.mjs` — login navigation timeout 30 s → 90 s (cold dev compile).
  - New: `docs/admin-3/tools/verify-phase07.mjs`, `reset-phase07.mjs`, this report and `evidence/phase-07/`.
- `DATABASE_URL` / `DATABASE_DIRECT_URL` point at the local MariaDB only. `.env.local` sets `NK_PAYMENT_MOCK=true` and `NK_OTP_DEV_MODE=1`.
- **Automatic wallet credit is OFF.** No `manual-transfer` row exists; `getManualTransferInfo()` defaults `autoTopupEnabled` to `false` (`src/lib/data.ts:976`) and only `=== true` enables it (`:990`).
- **PIX-I05 remains disabled.** `NK_DELIVERY_TEMPLATES` is unset; `isDeliveryTemplatesEnabled()` defaults off; the Quick Add dialog presented no template control during the runs.
- Worktrees and `docs/admin-3/references/` are unchanged.

## 2. Stock-refresh failure — root cause and resolution

**Symptom.** After two Quick Add records the inventory handoff banner could still read `พร้อมส่ง 0` instead of `พร้อมส่ง 2 · พอส่งแล้ว` (reported in Phases 04 and 05).

**Cause: a client request race, not stale stock and not an inventory inconsistency.**
The inventory page called `load()` on mount and again after every saved account, without a latest-wins guard. On a cold dev server the first GET (pre-add list, 0 codes) could resolve *after* the post-add GETs and overwrite `items` with its older payload. The banner reads `estimatedAvailable` from that list, so it showed 0. The orders page already had an `AbortController` guard; the inventory page did not. A plain retry masked the race because the second run had a warm cache and no slow first request.

**Resolution.**
- `load()` now aborts the previous request and ignores any response that is no longer current (`controller.signal.aborted || loadAbortRef.current !== controller`), the same pattern as `orders/page.tsx`.
- `verify-phase03.mjs` waits for the banner to show `พร้อมส่ง 2` (30 s) instead of sleeping 1.2 s, so a slow compile cannot be read as a failure.
- No stock, order status or payment logic changed.

**Proof.** `node docs/admin-3/tools/verify-phase03.mjs` was run three times consecutively on the same server: **31/31, 31/31, 31/31**, each including the replenishment check (`พร้อมส่ง 2 · พอส่งแล้ว`) and the first delivery of 2 codes.

## 3. Fulfillment and payment safety

All checks below are local, synthetic and use the real handlers.

| Check | Evidence |
| --- | --- |
| Pending payment cannot trigger fulfilment | Order page offers delivery only for paid status; `tests/order-guards.test.ts` (unpaid hold), `tests/holds.test.ts` |
| Insufficient inventory stays blocked | Phase 03 run: `ขาด 2`, no delivery button, handoff with exact variant |
| Replenishment updates the right variant | Quick Add pinned `30 วัน · ของหมด`, stock 4 → 5, banner `พร้อมส่ง 2` |
| Returning to the order shows current availability | Return link opened `NK-P3-0001` and it reported `พอส่ง` |
| First delivery consumes the correct inventory | `verify-payment → 200 {status:"completed",resumed:true,codesDelivered:2}`; delivery history written |
| Repeated / concurrent first delivery cannot duplicate stock | `tests/reconciliation-rerun.test.ts` (first call `resumed:false` 2 codes, second call `resumed:true`); claim is serializable and status-guarded |
| Payment-resume handler does not duplicate payment records, slip claims or wallet rows | `tests/reconciliation-rerun.test.ts`, `tests/payment-recovery.test.ts`, `tests/slip-verify-tx-retry.test.ts`, `tests/manual-confirmation.test.ts` |
| Resend allocates no extra stock | Phase 03 dialog says `ไม่ตัดสต็อกเพิ่ม`; `tests/admin-resend-email.test.ts` |
| Failed fulfilment/email never reports false success | `tests/payment-recovery.test.ts` (200 only after a real commit; `pending_manual_fulfilment` instead of 500), `tests/credit-adjustment-email.test.ts` (`emailed:false`) |
| Dashboard counts stay consistent | Phase 03 run: blocked queue 1 = one destination row; 37 catalogue rows; empty queues explain themselves |

Not demonstrated here: the real-HTTP parallelism suite `tests/admin-concurrency.test.ts` is skipped without `NK_TEST_BASE_URL`. Idempotency is covered by the transaction/state tests above, but a live 20-way parallel first-delivery run is still outstanding (documented limitation).

## 4. Financial acceptance

`node docs/admin-3/tools/verify-phase05.mjs` — **51/51 checks passed**. The seeded ledger reconciled exactly:

| Classification | Amount (THB) |
| --- | --- |
| Confirmed external order payment | 300 |
| Pending slip verification (separate from revenue) | 150 |
| Unverified historical transaction | 200 |
| Wallet-funded purchase (not new external money) | 100 |
| Verified wallet deposit | 500 |
| Unverified deposit | 120 |
| Administrator-granted credit | 50 |
| Refund credit | 30 |
| Total incoming cash (raw) | 920 |
| Evidence-backed incoming money | **800** = 300 + (620 − 120) |
| Gross profit | 280 |
| Known-cost revenue / unknown-cost revenue | 400 / 200 |
| Profit coverage | 67% |

Also proven: each drill-down row carries date, reference, method, verification and source; drill-down totals equal the summary per class; wallet spending is not added to incoming money; a custom historical range returns an empty consistent result; the finance page total equals the dashboard total (600); pending slip value is not revenue. Historical cost snapshots are unaffected by editing current product costs (`verify-phase04` **35/35**, snapshot check). VAT/invoice behaviour is covered by `tests/vat-display.test.ts`, `tests/vat-settings.test.ts`, `tests/tax-invoice-setting.test.ts`, `tests/tax-invoice-order-drop.test.ts`, `tests/checkout-tax-invoice-gate.test.ts`.

No speculative accounting rule was added.

## 5. Wallet and refund safety

Covered by `verify-phase05` (51/51) and the existing suites:

- Credit adjustment targets only the named customer (฿500 → ฿550) and is recorded once (`verify-phase05`, `tests/credit-adjustment-email.test.ts`).
- Amount validation and insufficient-balance refusal; the email reports `emailed:false` on a mail outage without undoing the adjustment.
- Duplicate refund is refused with `409 ALREADY_REFUNDED`; only `completed` may be refunded (`tests/admin-refund.test.ts`).
- Refunds void the delivered codes in the same transaction, do not return stock, and write the audit row.
- Wallet credit is labelled separately from a bank refund in the UI and confirmation.
- Delivered digital codes cannot be recalled; the product does not pretend otherwise.

Risk noted, not blocking: there is no idempotency key for a credit adjustment typed twice by the same operator; the ledger shows both rows and the confirmation names the amount and customer. Documented limitation.

## 6. Authorization and authentication

- `tests/admin-authz-matrix.test.ts` calls **every** admin route with no token and with each of the six roles, deriving the expected result from `ROLE_PERMISSIONS`. Missing bearer → 401, missing permission → 403, present permission → passes the guard. New routes without a matrix row fail the suite.
- `node docs/admin-3/tools/verify-auth.mjs` — **21/21 passed** on the live server: login with TOTP, shell, deep links, permission-aware navigation, restricted routes, logout, post-logout deep-link bounce, storefront isolation.
- Live restricted-role proof uses `viewer@test.local` (`finance_viewer`): financial adjustments and settings writes are refused in the UI and by the server.
- Session failure and refresh rotation are covered by `tests/admin-cookie-session.test.ts`, `tests/admin-forced-password-change.test.ts`, `tests/lockout-expiry.test.ts`, `tests/password-reset.test.ts`.
- 2FA and existing authentication are unchanged.

Limitation: only two local administrator accounts exist (`super_admin`, `finance_viewer`). The other four roles are proven at the route-guard level by the matrix suite, not by a live signed-in account.

## 7. Complete workspace compatibility

`node docs/admin-3/tools/verify-phase07.mjs` — **50/50 checks passed**:

- The rail links all eight workspaces; each opens with its content: ภาพรวม, คำสั่งซื้อ, สินค้าและคลัง, การเงิน, ลูกค้า, การตลาด, จัดการหน้าร้าน, ตั้งค่า.
- Deep links still land: `settings?tab=payment`, `settings?tab=security`, `orders?queue=blocked`, `inventory?low=1`, and the order → inventory handoff with `variant`/`order`/`need`.
- Settings editors not exercised in Phase 06 were driven end to end with synthetic values and restored:
  - Open Graph `headingLine1` saved (200), survived reload, original restored.
  - Trust-badge heading saved (200), survived reload, original restored.
  - FAQ question added (200), stored, then deleted through the editor and cleared.
- **Defect found and fixed:** deleting the last FAQ question sent `items: []`, which `normalizeFaqBody` swallowed as “no usable items”. The page reported success while the question came back on reload. An explicit empty array now clears; a non-empty payload with no usable rows still keeps the stored questions (no accidental wipe). Pinned by `tests/faq-settings.test.ts` (6/6).
- All eight workspaces have no page-level horizontal overflow at 1440 px; the settings save confirmation opens at 1440 and 834 and does not overflow.

## 8. Responsive and visual acceptance

Captured in `docs/admin-3/evidence/phase-07/`: dashboard and settings at 1440, 1280, 834, 390; orders at 834 and 390; the payment confirmation at 1440 and 834.

- 0 px horizontal overflow on every checked screen at every checked width.
- No page errors in any context.
- Visually inspected: settings 1440 (grouped rail: งานประจำวัน / ขั้นสูงและความปลอดภัย), settings 834 (horizontal tab strip, rail collapsed), dashboard 390 (card layout, no clipped controls), payment confirm 1440 (names the section, the effect, cancel first).
- The other eight screenshots were generated but not individually opened; they are available for owner review.
- Compared against the approved V2 references; no design iteration was started and no layout was changed.

## 9. Regression suite

| Run | Result |
| --- | --- |
| `verify-phase03.mjs` | 31/31, three consecutive runs |
| `verify-phase04.mjs` | 35/35 (first attempt hit a 30 s navigation timeout on a cold dev compile; harness timeout raised to 90 s, rerun green) |
| `verify-phase05.mjs` | 51/51 |
| `verify-phase06.mjs` | 45/45 |
| `verify-phase07.mjs` | 50/50 |
| `verify-auth.mjs` | 21/21 |
| `tsc --noEmit` | 0 errors |
| `eslint . --max-warnings=0` | 0 errors, 0 warnings |
| `vitest run` | 173 passed / 4 failed files, 1820 passed / 5 failed tests, 16 skipped |

The five failing tests were re-run on the clean candidate (`git stash` of every Phase 07 source change): **the same five fail**, so they are confirmed baseline failures, not regressions from this phase:

1. `tests/admin-operational-surface.test.tsx` — looks for the old resend button name `ส่งโค้ดอีกครั้ง` (the accepted UI says `ส่งอีเมลยืนยันซ้ำให้ลูกค้า`).
2. `tests/admin-operational-surface.test.tsx` — refund submit expects the old one-click flow; the accepted flow confirms first.
3. `tests/colour-utilities-resolve.test.ts` — two dead utilities in `components/admin3` (`Admin3Sidebar.tsx:186`, `shared.tsx:58`).
4. `tests/order-status-labels.test.ts` — inline order-status labels in `management/tickets/page.tsx` (9) and `management/marketing/page.tsx` (2, Phase 06).
5. `tests/typography-integration.test.ts` — approved hero copy/wrapping differs from the storefront text.

None of these touch authorization, money, inventory or fulfilment. They are stale tests, copy drift, or a consistency gate; they are listed as baseline debt, not silently discarded.

## 10. Independent testing access

Start the environment from the worktree:

```
npx next dev -p 3103            # or: npm run dev:direct
node docs/admin-3/tools/reset-phase07.mjs        # seed fixtures
node docs/admin-3/tools/reset-phase07.mjs --clean # remove them
```

Sign in at `http://127.0.0.1:3103/management/login`:

| Account | Role | Password | TOTP secret |
| --- | --- | --- | --- |
| `owner@test.local` | super_admin | `Admin3-Local-Verify-01` | `QW4RY3MPTWWGOVQKSNKINAY5JKIR2BSU` |
| `viewer@test.local` | finance_viewer | `Admin3-Local-Viewer-01` | `DD6CZTPWOMYIXI27NZQU3YMB24BFMJH5` |

Fixtures created by the reset (all synthetic, all removable):

- **Blocked paid order** `NK-P3-0001` — needs 2 of the sold-out package; handoff to that variant.
- **Ready-to-deliver order** `NK-P3-0002` — paid, one sellable unit.
- **Pending slip order** `NK-QV-0003` — `pending_payment` with a slip image; blocked / ready / completed `NK-QV-0001/0002/0004` and one unread support message (`QV-0001`).
- **Finance classifications** `NK-P5-0001…0005`, wallet ledger rows (verified 500, unverified 120, admin credit 50, refund credit 30, pending 80), and a Phase 05 support ticket.
- **Marketing** — one synthetic automatic promotion “Phase 07 synthetic promotion” and one coupon `NKP7TEST` (10%, ฿100 minimum, active for 7 days).
- **Inventory** — synthetic Phase 03 product plus the existing local catalogue; settings keep their local values (FAQ, trust badges, Open Graph, announcement).

Safety: `NK_PAYMENT_MOCK=true` (no provider call), `NK_OTP_DEV_MODE=1`, no external email is configured for `.test.local` recipients, automatic wallet credit is off, PIX-I05 is off. The tester can change settings freely; restore them with the editors or re-run the reset.

## 11. Remaining defects and limitations

Release blocking: **none found** in authorization, money, inventory or fulfilment.

Acceptable documented limitations:

- Promotion scope stores product IDs; the marketing hub shows a count, not names.
- No settings history/rollback; save is live.
- Confirmation dialogs are a UI safeguard; a direct API call with a valid token still writes.
- No staff 2FA-reset endpoint and no per-account permission overrides.
- No live storefront preview inside the admin.
- Resend history is not stored; a delivered digital code cannot be recalled.
- No paid-at timestamp, delivery SLA, gateway fees, or automatic bank reconciliation.
- Credit adjustment has no idempotency key; a double entry creates two ledger rows.
- True parallel HTTP concurrency (`admin-concurrency.test.ts`) was not run locally; it needs `NK_TEST_BASE_URL`.
- Five pre-existing test failures listed in §9 (stale tests, copy drift, consistency gate).

Future enhancements (out of scope): promotion scope names, settings versioning, per-account permissions, 2FA reset, live storefront preview.

## 12. Recommendation

**GO for owner acceptance**, with the pre-existing test debt in §9 recorded. All operational harnesses pass, the stock-refresh failure is fixed at its demonstrated cause and stable across three repeats, financial classes reconcile to their records, and restricted roles are refused by the server. No release-blocking defect was found.
