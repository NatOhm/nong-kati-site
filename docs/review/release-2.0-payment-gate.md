# Nong Kati 2.0 — payment-integrity gate

**Candidate** `redesign/nong-kati-2.0` @ `192fec312890b08caa3f287bf41249222820f81b`
**Supersedes** the candidate values in `release-2.0-final.md`; that report's reasoning, abort
conditions and smoke tests still apply, with the stamps below substituted.
**Verdict** **GO** for the artifact in §1, gated on the owner confirming the mailbox rotation (§6).

Prepared 2026-11-30. Production was only read. Nothing is pushed, migrated or deployed.

---

## 1. The candidate

| Item | Value |
| --- | --- |
| Source commit | `192fec312890b08caa3f287bf41249222820f81b` |
| `buildId` | `yh2mJwkQu8yZc00lkG9hm` |
| `BUILD_NUMBER` | 672 |
| Bundle | `deploy-bundle.tar.gz`, **16,447,992 B** |
| Bundle SHA-256 | `48005aa5952f6f9d2437d85690c27e5d122f25d723166b1d0a9fd5353dcad7a8` |
| Bundle entries | 1,386 files, no `.env*`, no `node_modules` |
| Artifact commit | `235ab8aa9335a08263eab2481449b7f5f0125270` (local; **not pushed**) |
| Stamps inside the artifact | `yh2mJwkQu8yZc00lkG9hm` / `192fec312890b08caa3f287bf41249222820f81b` / `672` |

Two commits on top of the accepted baseline `136f439`:

- `f9de1db` — the payment-integrity fix (§2–§4).
- `192fec3` — the browser walk that now fills the reference field, and the engine test that pins
  legacy rows holding no reference.

No storefront, layout, copy or design file was touched: PI-R02/PI-R03 and the approved admin UI
stand as shipped. `next` stays at **15.5.29**. `NK_DELIVERY_TEMPLATES` stays unset and therefore
off (`readBooleanFlag` returns `false` for a missing value).

## 2. What was wrong

`POST /api/v1/admin/orders/[id]/verify-payment` fulfilled the order and marked the payment attempt
`succeeded` — with `slipVerifiedRef` left NULL. That column carries the unique index that makes
"one bank transfer, one order" a database fact, and it is what the automatic slip path writes. The
manual path therefore skipped the only enforcement there is: the same slip could settle a second
order, and no row anywhere recorded what transfer had been used.

`normalizeAccountDigits` had a related hole: it stripped `\D`, and Thai numerals `๐-๙` are not `\d`,
so an account printed in Thai digits normalised to the empty string. The receiver compare then fell
through as "too short to compare".

## 3. What changed

**One owner for the manual settlement** — new `src/lib/payment/manualConfirmation.ts`:

- `normalizeBankRef` trims, collapses whitespace, applies NFKC and upper-cases. NFKC matters: a
  full-width spelling of the same reference must land on the same index value, or an input method
  bypasses the guard. Nothing beyond presentation is merged — two references differing by one real
  character stay different.
- `settleManualPayment(tx, …)` refuses a missing or too-short reference, refuses one another order
  holds (clear refusal), and writes `status: 'succeeded'`, `slipVerifiedRef`, `slipVerifiedAt`,
  `slipVerifiedBy: 'admin:<id>'` inside the caller's transaction. Same order ⇒ idempotent retry, no
  rewrite. No pending attempt ⇒ it creates the row that carries the reference.

**The route** (`verify-payment`) requires the reference for a NEW settlement (422
`BANK_REF_REQUIRED` / `BANK_REF_TOO_SHORT`), settles through `settleManualPayment` in the same
transaction that claims, counts the coupon and fulfils, and maps the collision to **409
`BANK_REF_ALREADY_USED`** without naming the other order. The insufficient-stock parking transaction
records the reference too — deferred delivery is still settled money. Resuming a parked order does
not ask again: that settlement already happened.

**Concurrency** is decided by the index, not by the pre-check: two confirmations that both read "nobody
holds it" meet `PaymentAttempt_slipVerifiedRef_key`, and the loser's whole transaction rolls back.
That is proved on real MariaDB, not mocked.

**Receiver policy** — `normalizeAccountDigits` now translates `๐-๙` to `0-9` before stripping, so a
Thai-numeral slip is compared instead of being read as empty. A slip to a *different* account printed
in Thai numerals is a mismatch, and a full account printed in Thai numerals proves the receiver.

**UI** — the order drawer carries a required "หมายเลขอ้างอิงการโอนจากสลิป" field; the confirm button
stays disabled until six characters are entered, and the table's confirm button for a fresh order
opens the drawer instead of posting without a reference. No other layout changed.

## 4. Backward compatibility

- Existing settlements are untouched. Rows written before this change — and every attempt that never
  carries a bank reference (QR, wallet) — hold NULL, and MySQL's UNIQUE permits many NULLs. Pinned by
  an engine test rather than assumed.
- No migration. The column, the index and the schema are unchanged (`prisma migrate status` stays at
  three migrations), so the verified rollback artifact `d13f839` still runs against the database.
- An order already confirmed cannot be re-confirmed: the route's existing status guards answer first.
- The reference is only *required for a new settlement*; nothing reads a legacy row differently.

## 5. Gates on this candidate

| Gate | Command | Result |
| --- | --- | --- |
| Type check | `npm run typecheck` | pass (exit 0) |
| Lint | `npm run lint` | pass (exit 0) |
| Unit | `npm test` | **168 files passed / 2 skipped; 1694 tests passed / 5 skipped; 0 failed** |
| Database (real MariaDB) | `npm run test:db` | **6/6 files, 41 tests passed** (incl. duplicate, concurrent and legacy-NULL cases) |
| Production build | `npm run build` | compiled, stamps clean, `#672` |
| Artifact scan | gitleaks `dir` on the extracted bundle | **6 findings, all Next build-time keys**, same three manifests as before |
| History scan | `npm run secret:scan` | **no leaks**, 717 commits / 15.19 MB |
| Migration rehearsal | `scripts/release/migration-rehearsal.sh` | pass — legacy batch kept, second deploy a no-op, rollback scope template-only |
| End-to-end | Playwright, 4 projects, `next start` on 127.0.0.1:4200, fresh `nk_e2e` | **258 passed / 10 skipped / 0 failed (10.3 min, exit 0)** |

The e2e `purchase-flow` walk is the one that matters here: it buys, uploads a slip, confirms as the
admin **with the reference field**, and asserts the order reached `completed` with codes delivered.
It passes on this build.

Regression tests added, each failing before the fix:

- `tests/manual-confirmation.test.ts` — normalisation (NFKC, case, spacing, real-character
  distinctness), required/short refusals, another order's reference, idempotent retry, pending-attempt
  write, row creation when no attempt exists.
- `tests/db/payment-invariants.test.ts` — a reference recorded by hand refuses a second order;
  two **concurrent** confirmations leave exactly one winner and exactly one `succeeded` row; legacy
  rows without a reference still coexist under the unique index.
- `tests/receiver-policy.test.ts` — Thai-numeral compare, mismatch rejection, full-account proof.
- `tests/payment-recovery.test.ts` — the recovery/parking and audit walks now send the reference and
  assert the settlement path they take.

## 6. Exposed supplier credentials — status

What I can verify: the address and its password are **absent from this artifact** (byte-level search
of the extracted bundle returns nothing), the candidate's admin dialog and docs carry fictional
placeholders, and the string is still present in the live build being served today (`JBpY7G0ckMlV7w0pMDgXV`),
so live browsers can still read it from a public `/_next/static` chunk until this deploy replaces it.

What I cannot verify from this workstation: whether the mailbox's password was actually changed. That
is a fact about an external account, not about this repository, and no local check can prove it.
**Owner confirmation is required before the switch**; treat the address as public either way, and
consider retiring it if it is no longer needed for supplier correspondence.

## 7. Task 250 and the deployment command

Paste this **one line** after the artifact push; **Run Now, without saving**:

```
cd httpdocs && rm -rf .next-stage && curl -fsSLk --max-time 180 -o b.tgz https://raw.githubusercontent.com/NatOhm/nong-kati-site/235ab8aa9335a08263eab2481449b7f5f0125270/deploy-bundle.tar.gz?cb=$$ && mkdir -p .next-stage && tar -xzf b.tgz -C .next-stage && grep -Fxq yh2mJwkQu8yZc00lkG9hm .next-stage/.next/BUILD_ID && grep -Fxq 192fec312890b08caa3f287bf41249222820f81b .next-stage/.next/GIT_SHA && grep -Fxq 672 .next-stage/.next/BUILD_NUMBER && rm -rf .next.old && if test -d .next; then mv .next .next.old; fi && mv .next-stage/.next .next && cp -a .next-stage/. . && rm -rf .next-stage b.tgz && { cat .next/BUILD_ID; echo; cat .next/GIT_SHA; echo; cat .next/BUILD_NUMBER; echo; } > extract-check.txt && touch tmp/restart.txt
```

Steps around it, in order:

```bash
git push origin 235ab8aa9335a08263eab2481449b7f5f0125270:refs/heads/deploy-artifact --force
git push origin preserve/rollback-JBpY7G0ckMlV7w0pMDgXV          # keep the rollback ref
# Plesk → Node.js console: prisma migrate deploy  (additive; schema unchanged in this pass)
# Plesk → Node.js console: npm run postinstall     (prisma generate — bundle has no node_modules)
# Plesk → Scheduled Tasks → task 250: paste the line above → Run Now (do not save)
# Plesk → Node.js → Restart App → curl /api/v1/version (expect yh2mJwkQu8yZc00lkG9hm + 192fec3…)
```

Rollback pin (prepared, not applied): replace the URL commit with
`d13f839fecf92b62cb12b7299ab1b5f047860570` and the literals with `JBpY7G0ckMlV7w0pMDgXV` /
`e6d41cb51489e9a3e48ede805aea8bb202b87da9` / `576`.

Smoke tests after the switch are `release-2.0-preflight.md` §7, plus one admin check this pass adds:
open a `pending_payment` order, confirm that **ยืนยันการชำระเงิน** is disabled until a reference is
typed, and that a reference already used by another order answers the Thai "used for another order"
message rather than confirming.

## 8. Verdict

**GO**, conditionally on the owner confirming the mailbox rotation: the High-severity manual
confirmation defect is closed at the database level, concurrency is decided by the unique index, the
Thai-numeral receiver fallback is fixed, existing payment records are untouched and proven
compatible, and every gate passes on the rebuilt artifact.

No push, migration or deployment was performed. The artifact commit `235ab8aa` exists only locally,
task 250 still holds the foreign `2e46b18e…` pin, and production still serves
`JBpY7G0ckMlV7w0pMDgXV` / `#576`.

## 9. Deployed — 2026-11-30

Live. #672 went out through the Plesk Node.js console (no SSH, no scheduled task); the procedure is
[deploy-nodejs-console.md](../deploy-nodejs-console.md) and the post-release state is
[release-2.0-stabilization.md](release-2.0-stabilization.md).

| Item | Value |
| --- | --- |
| Live build | `yh2mJwkQu8yZc00lkG9hm` / `192fec312890b08caa3f287bf41249222820f81b` / **672** / `1.2.6` |
| Migrations applied | `20261117093000_giftcode_available_requires_variant`, `20261129120000_delivery_templates` (both were pending; live DB held only the baseline) |
| Rollback copy on host | `.next.rollback-20261130050303` — `JBpY7G0ckMlV7w0pMDgXV` / `e6d41cb5…` / 576 |
| `NK_DELIVERY_TEMPLATES` | unset → off; `/api/v1/admin/delivery-templates` answers `404 FEATURE_DISABLED` |
| Task 250 | untouched and **obsolete** — do not run it |

The artifact shipped is the one pinned in §1 (`48005aa5…`, 16,447,992 B), verified again inside the
helper before the swap. The deploy aborted three times on helper checks before it ever moved a live
file; the last two runs (`--apply`) passed and the second was idempotent.
