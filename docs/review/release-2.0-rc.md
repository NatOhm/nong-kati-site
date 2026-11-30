# Nong Kati 2.0 — release candidate report

> **Superseded** by `release-2.0-final.md`. This report describes the candidate frozen at
> `7dfacbf` (`c8k02DhZuHpJvD822Imcz`, `#665`). That build was rebuilt once, to pick up the
> Next.js security patch, as `136f439` (`L2f915B0DNBu85z67qCTT`, `#669`). The gate set, migration
> analysis and rollback reasoning below still describe the release; substitute the final report's
> stamps, checksum and artifact commit where values appear.

**Branch** `redesign/nong-kati-2.0` · **tip** `7dfacbf` (PI-R03) · **not pushed**, **not deployed**
**Status** Release candidate complete and verified locally. Production deployment is **blocked on the
owner's explicit authorisation** — nothing in this report changes production.

Prepared 2026-11-30. Every check below ran on the production build of `7dfacbf`, not on a dev server.

---

## 1. What ships

| Item | Value |
| --- | --- |
| Commit | `7dfacbfa62cfcdc3fc56b1e0719b5f40b704f38b` |
| `buildId` | `c8k02DhZuHpJvD822Imcz` |
| `BUILD_NUMBER` | 665 |
| Bundle | `deploy-bundle.tar.gz`, 16,446,951 B |
| Bundle SHA-256 | `af428242af2272b1d652e2ce458453b9eed3636303266558a938a53be4aab53b` |
| Stamps on disk | `.next/BUILD_ID`, `.next/GIT_SHA`, `.next/BUILD_NUMBER` all verified clean (`-dirty` absent) |

The bundle contains no `.env` and no `node_modules`. A gitleaks `dir` scan of the extracted bundle
reports six hits, all Next-generated build keys (`previewModeSigningKey`,
`NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `previewModeEncryptionKey`, server-reference `encryptionKey`)
inside `.next/*.json` — no application secret.

Contents of the release: the 2.0 homepage and design system, PI-R02 (Cloud Bank centred on the mascot
column) and PI-R03 (compact stats row, one organic footer edge, larger Celebrate art, two unbreakable
farewell phrases), on top of the live `master` line.

## 2. Gates

| Gate | Command | Result |
| --- | --- | --- |
| Unit | `npm test` | **167 files passed, 2 skipped; 0 failed** (exit 0) |
| Database | `DATABASE_URL=…/nk_e2e npm run test:db` | **6/6 files passed** (exit 0) |
| Production build | `npm run build` | **compiled successfully**, stamps clean (exit 0) |
| Secret scan | `npm run secret:scan` (gitleaks 8.30.1) | **no leaks**, 710 commits / 15.10 MB (exit 0) |
| End-to-end | Playwright, full suite, 4 projects, against `next start` on 127.0.0.1:4200 + `nk_e2e` | see §3 |
| Migration rehearsal | `scripts/release/migration-rehearsal.sh` | **pass** — see §5 |

The e2e run uses a real production server (`next start`) rather than `next dev`, matching CI's shape.

## 3. End-to-end result

Full suite, all four projects (chromium, iphone-safari, android-chrome plus the mobile-only legs):

```
258 passed
 10 skipped
  0 failed          (11.1 min, exit 0)
```

One caveat worth recording. An earlier run of the same suite, on the same build, was interrupted by
hand and had **one** failure at the time it stopped: `contrast dark › /account/register has no text
below 4.5:1`. It did not reproduce — the spec passes alone (1 passed, exit 0) and passes in the full
rerun above. Nothing in PI-R02/PI-R03 touches that page's colours; the plausible cause is the scan
running against the page mid-theme-swap. It is recorded here rather than dismissed: if the dark-mode
register contrast ever fails again, treat it as real and investigate `src/app/account/register/page.tsx`
labels (`text-fg-muted` on `bg-surface`).

## 4. Staging leftovers

Staging-specific infrastructure work was cancelled on the owner's instruction. What exists:

- **`staging.nongkatistore.com`** — Plesk subdomain, domain id **1333**, docroot `staging`, shared
  system user `nongka`, SSL/TLS enabled with no certificate issued, DNS zone created by Plesk.
  **Not deleted** (deletion is destructive and was not authorised).
- No staging database, no staging Node.js application, no `deploy-staging` artifact branch, no staging
  scheduled task. Verified against the task list (six tasks, none staging) and the Plesk file manager.

It is **not parked yet**: `https://staging.nongkatistore.com/` answers **200** with the Plesk default
page (`/api/v1/version` 404), so it is publicly reachable. Parking is a live hosting change and needs
the owner's go-ahead for the specific action (disable the subdomain in Plesk, files kept).

## 5. Compatibility with production data, payments and fulfilment

- The RC **contains** live production `master` (`e6d41cb`) as an ancestor — 0 commits missing, 89 on top.
- Bangkok Bank mask matching (`maskMatches` in `src/lib/payment/receiverPolicy.ts`) and
  `src/lib/slipRecheck.ts` are both present, so the live receiver rule and slip re-check behaviour
  carry over unchanged.
- `prisma/schema.prisma` uses `provider = "mysql"`, matching the live MariaDB/MySQL datasource.
- Exactly one migration is pending: `20261129120000_delivery_templates`. It is **additive only** —
  creates `DeliveryTemplate` and `DeliveryTemplateVersion`, adds a nullable
  `CodeUploadBatch.deliveryTemplateVersionId` plus its FK/index. No existing column is altered,
  narrowed or dropped; no catalog, order, gift-code or stock table is touched.
- The feature behind it (PIX-I05) is **off**: every route checks `isDeliveryTemplatesEnabled()` →
  `NK_DELIVERY_TEMPLATES`, which defaults to `false`. Flag-off means template routes answer
  `404 FEATURE_DISABLED`, `mode: "template"` is refused with 400, and no admin control renders.
  Raw/structured/bulk inventory behaves exactly as it does live today.
- Payment paths are the live code plus four commits that make the slip verdicts state only what the
  system can prove (`16441d5`, `80196b1`, `a0a330f`, `872b3b7`): the provider's duplicate answer no
  longer becomes "this slip paid another order" unless our own unique `slipVerifiedRef` proves it, an
  unnamed unique violation parks the order and opens a reconciliation row, and an unusable provider
  success becomes `UPSTREAM_ERROR` instead of `INVALID_SLIP`. Receiver matching (including Bangkok
  Bank mask matching), the delayed-slip re-check route and the 30 s confirmation transaction are
  identical to live. Fulfilment, stock movement, gift-code encryption and the email outbox are
  untouched.
- The four hardening commits on `fix/payment-duplicate-hotfix` (Thai-numeral accounts, one canonical
  bank reference, manual-confirmation reference, bounded review window) are **not** in this release —
  a pre-existing gap shared with live, not a regression. See `release-2.0-preflight.md` §5.

**Rehearsal (local MariaDB, scratch database `nk_release_upgrade`)** — a schema shaped like production
today (the two applied migrations) with a legacy `CodeUploadBatch` row, then the pending migration:

```
legacy batch kept: true | status: completed | provenance NULL: true
template rows: 0 | versions: 0
No pending migrations to apply.            ← second deploy is a no-op
statements: 4 | all template/bookkeeping: true | touches gift codes/orders/stock: false
```

The upgrade path works over existing rows, and the declared rollback scope touches only the template
objects and the migration ledger.

## 6. Backup taken before any deployment

Plesk → Backup Manager (domain **1036**) → full backup: configuration + mail + files + database.

- Name: “Pre-release full snapshot — 2.0 RC 7dfacbf”
- Size **730 MB**, taken 29 Nov 2026 23:04 (Asia/Bangkok), domain backup list now holds 26 backups.

## 7. Deployment and rollback procedure

Deployment reuses the existing architecture: the artifact is published to the `deploy-artifact` branch,
Plesk scheduled task 250 pulls and unpacks it into `httpdocs`, and `/api/v1/version` verifies the result.
**Task 250 must be re-pinned before it is run** (see §8).

Re-pin values for this release:

```
BUILD_ID   c8k02DhZuHpJvD822Imcz
GIT_SHA    7dfacbfa62cfcdc3fc56b1e0719b5f40b704f38b
BUNDLE     16,446,951 B, sha256 af428242af2272b1d652e2ce458453b9eed3636303266558a938a53be4aab53b
```

The exact command to paste, with the three guards and the artifact-commit placeholder, is in
`release-2.0-preflight.md` §3. The verified rollback artifact (live build `JBpY7G0ckMlV7w0pMDgXV`,
artifact commit `d13f839`, sha256 `d70f2387…`) and its preserved copies are in §1 of the same file.

Verification after the switch (read-only): `/api/v1/version` must report the build id **and** the SHA
above; `/api/v1/health` must read `healthy` + `database: ok`; `/api/v1/products` 200; `/` 200 with zero
`turbopack` matches.

Rollback levers, in order of preference:

1. **Flag off** — nothing to do for this release; `NK_DELIVERY_TEMPLATES` stays unset. No data loss.
2. **Redeploy the previous build** — `master` `e6d41cb` / `buildId JBpY7G0ckMlV7w0pMDgXV` / `#576`.
   The schema may stay migrated; the old code ignores the new tables and nullable column.
3. **Reverse the migration** (`rollback.sql`) — destructive to template data only, requires separate
   authorisation, a verified backup and the application stopped or the flag off. Not part of normal
   recovery.

**Rollback caveat:** `httpdocs/.next.old` (Nov 23 20:37) predates the live build and, per the
2026-11-22 incident, holds a broken `next dev` tree; the panel refuses to list a dot-directory, so it
cannot be verified from here. Do **not** rely on swapping `.next.old` back before this deploy — use
the verified rollback artifact (`JBpY7G0ckMlV7w0pMDgXV`, artifact commit `d13f839`) through task 250.
The deploy itself rewrites `.next.old` from the build it displaces, so the swap-back step becomes
valid again afterwards.

## 8. Blockers before a production deploy

1. **No authorisation.** Deployment is the owner's explicit decision; nothing has been pushed or run.
2. **Task 250 is pinned to a foreign build** — bundle `2e46b18e…`, `BUILD_ID fp2n-Pah6NM3H2H4p2fPW`,
   `GIT_SHA 62a9395…`, which is a `db/mariadb-port` commit and **not** an ancestor of live production.
   Running it unmodified would deploy the wrong artifact. Re-pin to the values in §7 first.
3. **`.next.old` is worthless as a rollback target** until the next deploy replaces it (§7).
4. **Staging subdomain** `staging.nongkatistore.com` still exists and needs a delete-or-park decision.
5. **PIX-I05 stays disabled.** Codex's independent preflight against `0b0039e` lists open acceptance
   items (old/new-scope confirmation on Save, draft preservation on a newer revision, 30-day vs 60-day
   retention, preview/print detail, history restore, 390×844 evidence). None of them blocks this
   release, because the flag defaults off and the routes 404 — but the feature must not be enabled in
   production until those items are closed.

## 9. What this pass deliberately did not do

No production application, database, DNS, payment configuration or secret change. No push to any
remote. No run of task 250. No client access issued. No staging application, database or task created.
No `npm ci` (it would remove the pinned `gitleaks.exe` from `node_modules/.bin`).
