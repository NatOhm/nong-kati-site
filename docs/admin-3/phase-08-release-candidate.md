# Phase 08 — Release candidate freeze (Admin 3.0)

Status: **artifact built and verified locally. Nothing published, migrated or deployed.**
Production access, the production migration and deployment are not authorized.

## 1. Frozen candidate identity

| Item | Value |
| --- | --- |
| Accepted engineering candidate | `7f97e30f84552f8a933af80839224bc7f9525675` (`7f97e30`) — `fix(admin): make wallet credit adjustments idempotent` |
| Test-correction commit | `829db93` — `test(admin): pin the top-up notification to the idempotent credit contract` |
| Release-document commit | this commit — adds the Phase 08 documents; no application or migration change |
| Branch | `feature/admin-3.0-foundation` |
| Production baseline | Build 749 · commit `6629264c15a03cbc898428c45c113f25988af0b3` |
| Commits since baseline | 14 code/test commits + the documentation commit |
| Feature freeze | respected — no new capability was added in this phase |

**What "frozen candidate" means here.** The source commit that the artifact is built from is
named in §7 together with the artifact identity. The commit after it records those numbers and
touches only `docs/admin-3/`; the application tree is byte-identical between the two, so the
artifact stays valid for both. Verify with
`git diff <source>..<record> --stat -- src prisma tests package.json` → empty.

The candidate is on a branch and is not a detached commit.

**Production baseline caveat.** Build 749 / `6629264` is recorded in
`docs/admin-3/phase-01-foundation.md` and `docs/admin-3/foundation-acceptance.md`. Its
`buildId` is not recorded anywhere in this repository, so it must be read from
`/api/v1/version` at the start of the deployment window (runbook step 2). If production
reports a different build then, this freeze is stale and must be repeated.

## 2. Complete change scope

`git diff --shortstat 6629264..7f97e30` → **184 files changed, 18,468 insertions,
2,056 deletions** (147 added, 37 modified).

| Area | Count | What it is |
| --- | --- | --- |
| `src/app` | 26 files | Admin 3.0 workspaces: finance, marketing, storefront, settings, orders, inventory, customers, dashboard; 3 new API routes (`admin/customers/[id]/ledger`, `admin/finance/ledger`, `admin/ops/queues`); the development-only `admin-3-preview` harness |
| `src/components/admin3` | 8 files | Shell, rail, shared table/dialog/metric components |
| `src/api`, `src/lib`, `src/types`, `src/styles` | 11 files | Credit idempotency (`adminCustomers.ts`), FAQ clearing, admin identity, shared helpers |
| `tests` | 9 files | Credit/audit/email, finance classification, authz matrix, workspace, concurrency and DB suites |
| `prisma` | 2 files | `schema.prisma` (+9 lines on `TopUpLog`) and the new migration |
| `docs` | 128 files | Phase reports, evidence screenshots and verification harnesses |

Not included: the Living Hero project, the desktop-correction workstream (already in the
production baseline), the `fix/payment-duplicate-hotfix` branch, and any unrelated change.

The only source change that touches money is `src/api/adminCustomers.ts` and the customer
PATCH route. Everything else in `src` is admin UI, reads, or the previously accepted
corrections already in the baseline.

## 3. Database migration inventory

Five migrations in `prisma/migrations`, four of them already applied in production.

| Migration | SHA-256 of `migration.sql` | Production state |
| --- | --- | --- |
| `20261115000000_baseline` | `411e8d2f04b0703c1e8b4dbdd28c07d99c1aa10968acd8de5aeeedfca9069450` | applied |
| `20261117093000_giftcode_available_requires_variant` | `5d8220583a25db9db1f62a3013a84d028069a015cab7690c7b5b7d751f582bfc` | applied |
| `20261129120000_delivery_templates` | `967cbafa3329b932e0fa538714ab154fcd368960bf5fd27347c35348fd6e8da5` | applied |
| `20261207000000_business_operations_01` | `5f8de3971b6a1447298c3f314ad57edd4f3567faae4f888de3f32f2f83a9aa5c` | applied (shipped by Build 739/749) |
| `20261212090000_wallet_adjustment_idempotency` | `0c32213c3e2c70965e447caa382b248fce46cead0b9331df9d22f03041462ab6` | **pending — this release** |

`migration_lock.toml` SHA-256: `00969ee045a3c3f087a3460235a1a744c1e35bde4441e0c55e163225eb077608`
(provider `mysql`, unchanged).
`prisma/schema.prisma` SHA-256: `23a06edc9366e06779a22f5dbafde0be5de3e3d2017edd7d6bd317dff0e1ae44`.

**One migration is pending, not two.** `20261207000000_business_operations_01` predates the
production baseline `6629264` (2026-12-10) and is already live. The frozen candidate adds
only the idempotency migration. Confirm this with `prisma migrate status` in step 2 of the
runbook: if production reports `business_operations_01` as pending, production is not on the
baseline this freeze assumes, and the release must stop.

## 4. Runtime and environment requirements

| Item | Required |
| --- | --- |
| Node.js | `>=20.19 <21` (`package.json`), `.nvmrc` = **20.20.2**; production runs 20.20.2 |
| Next.js | 15.5.29 |
| React | 18.3.1 |
| Prisma | 5.22.0 (`@prisma/client` and CLI) |
| Database | MariaDB 10.11, InnoDB, `utf8mb4` |
| Build-time variable | `NEXT_PUBLIC_SITE_URL=https://nongkatistore.com` (baked in; fulfilment fails closed without a real value) |
| OS / libs | Linux x64 with OpenSSL matching the generated Prisma engine; the server regenerates the client with `prisma generate` after extract |

Runtime secrets are unchanged by this release. They must already exist and must survive the
restart: `DATABASE_URL`, `DATABASE_DIRECT_URL` (Plesk Secrets), `NK_JWT_SECRET`,
`NK_GIFT_CODE_ENCRYPTION_KEY` (+ optional `_V2`), `NK_RESEND_*`, `NK_SLIP2GO_*`,
`NK_MEDIA_DIR`, `NK_SLIP_DIR`, the five `INFISICAL_*` rows and
`VERCEL_GIT_COMMIT_REF=master`. Do not read their values in the panel.

## 5. Known limitations carried into the release

From the accepted Phase 07 acceptance, still true:

- The idempotency key lives in a React ref. A **full page reload** during an unresolved
  submission loses it; the in-page retry is protected and proven.
- Concurrency was proven with one Next.js process. The row lock and unique index are the
  same guard a second process meets, but a multi-process race was not executed live.
- Credit-adjustment idempotency only covers `action:'credit'`. Debits and refund credit are
  unchanged.
- Promotion scope stores product ids (count only in the hub); no settings history/rollback;
  confirmation dialogs are a UI safeguard, not an API control; no staff 2FA reset; no live
  storefront preview; no paid-at timestamp or gateway fees.
- Only two administrator roles were exercised live (`super_admin`, `finance_viewer`); the
  other four are proven at the route-guard level by the authz matrix.
- Five pre-existing test failures are baseline debt (stale resend/refund copy, two dead
  colour utilities, inline order-status labels, hero copy drift). They do not touch money,
  authorization, inventory or fulfilment.
- `src/app/admin-3-preview` is compiled into the build. It is a design harness: it returns
  **404** in a production build (verified below), has no menu entry and reads no data.

### Defect found and corrected in this phase

`tests/topup-notify.test.ts` at `7f97e30` still used the pre-idempotency request shape, so it
failed 3/3 (`IDEMPOTENCY_KEY_REQUIRED`). The candidate's own report
(`docs/admin-3/phase-07-credit-idempotency.md` §6) claims 4/4 for that file, which was true
only with an uncommitted working-tree change.

Corrected in `829db93`, test-only, no application or migration change:

| Change | Why it follows the implemented contract |
| --- | --- |
| `patchCredit` sends `idempotencyKey` | the route now requires a key for `action:'credit'`; without one it answers `IDEMPOTENCY_KEY_REQUIRED` |
| Mocks `$queryRaw` (locked balance read), `customer.update`, `topUpLog.findUnique` | the transaction locks the customer row, re-reads the key and writes the computed balance; the old `updateMany` stub no longer exists in the code path |
| Balance assertion `620.50` → `1120.50` | the route returns the value it wrote (`before + amount`). The old number pinned a stale pre-lock read, so the new assertion is stricter, not looser |
| "rejected credit" → overdraft `-700` | the old test simulated a write-predicate rejection that no longer exists; the real refusal path is `after < 0` under the lock, which still answers `400 INSUFFICIENT_BALANCE` and still must stay silent |
| New case: replay sends no notification | a replay is an answer, not new money; the route returns early with `replayed: true` before any notify call |

No assertion was removed or relaxed. The file passes **4/4** (re-run 2026-12-12).

## 6. Completed acceptance evidence

| Evidence | Result |
| --- | --- |
| Credit idempotency, real HTTP + MariaDB (`tests/db/financial-concurrency.test.ts`) | **12/12**, all ten required acceptance points observed |
| Real-HTTP auth concurrency (`tests/admin-concurrency.test.ts`) | 4/4 |
| Full DB suite | 9 files, 63 tests, 63 passed |
| Browser lost-response retry (`docs/admin-3/tools/verify-credit-browser.mjs`) | **15/15**, one key reused, one ledger row, one audit row |
| Credit email/audit unit suite | 7/7 |
| Authz matrix + audit atomicity | 19/19 |
| Phase 03 / 04 / 05 / 06 / 07 operational harnesses | 31/31 (×3) · 35/35 · 51/51 · 45/45 · 50/50 |
| Auth harness (`verify-auth.mjs`) | 21/21 |
| `tsc --noEmit` | 0 errors |
| `eslint . --max-warnings=0` | 0 errors, 0 warnings |
| Migration rehearsal (isolated MariaDB) | applied in 4 s; data identical; unique index enforced |

## 7. Release artifact

| Item | Value |
| --- | --- |
| File | `E:/งานนะจ๊ะ/2569/Nong-kati/security-workstream/artifact-backups/nk-admin3-7f97e30.tar.gz` |
| SHA-256 | `a4cd6690ab8e4ee5f0dda06e85b0ebd7c96f54dd9798bc9230e3ca977ffe61e2` |
| Size | 19,067,446 bytes (18.2 MiB) |
| `BUILD_ID` | `6sN7RvRLepSfsT1LEdl6f` |
| `GIT_SHA` | `7f97e30f84552f8a933af80839224bc7f9525675` (no `-dirty`) |
| `BUILD_NUMBER` | 762 |
| `VERSION` | 1.2.6 |
| Built from | a clean clone of `7f97e30`, `NEXT_PUBLIC_SITE_URL=https://nongkatistore.com` |
| Node used for the build | 20.20.2 (Linux container) |
| Contents | `.next` (without `cache`), `public`, `prisma`, `package.json`, `package-lock.json`, `next.config.js`, `server.js`, `server-bootstrap.js`, `.htaccess` |
| Not published | no push to `deploy-artifact`, no Plesk task, no deployment |

Artifact checks performed:

| Check | Result |
| --- | --- |
| `sha256sum -c` | OK |
| Stamps inside the tar equal the build | yes (`BUILD_ID`, `GIT_SHA`, `BUILD_NUMBER`, `VERSION`) |
| `node_modules`, `tests`, `e2e`, `docs`, `tmp`, `.git`, `backups` present | **0 each** |
| `.env*` files anywhere | **0** |
| `NK_JWT_SECRET`, `NK_GIFT_CODE_ENCRYPTION_KEY` literal values | **0 files** |
| Full local `DATABASE_URL` value / `@127.0.0.1:3307` | **0 files** |
| Local test accounts, TOTP secrets, `127.0.0.1:3103`, `NK_TEST_BASE_URL` | **0 files** |
| `re_…`, `sk_live`, `BEGIN PRIVATE KEY` patterns | **0 files** |
| `nk_admin3` string | 4 hits, all the browser storage key `nk_admin3_*` — not a credential |

The local database password is two characters, so a literal substring search for it is
meaningless (it matches ordinary text). The full URL and the host string were searched
instead, with zero hits, and no dotenv file ships.

**Boot test (Linux container, artifact extracted with no source tree around it):**

```
GET /api/v1/version   → buildId 6sN7RvRLepSfsT1LEdl6f, version 1.2.6, buildNumber 762,
                        gitSha 7f97e30…, gitRef unknown
GET /api/v1/health    → healthy, database ok, uptime 14 s
GET /api/v1/products  → 200
GET /                 → 200
GET /management/login → 200
GET /admin-3-preview  → 404 (production build refuses the harness)
```

`next start` from the artifact needed `prisma generate` on the target first — the bundle ships
no `node_modules`, exactly as the runbook says. This is the documented server step, not an
artifact defect.

## 8. What this phase did not do

- No production access, no production database read, no migration, no Plesk operation.
- No push to `deploy-artifact`, no deployment, no DNS or TLS change.
- No merge of the candidate into `master`; `master` still declares the Postgres provider.
- No change to `docs/admin-3/database-architecture.md`.
- Automatic wallet credit and PIX-I05 remain OFF.
