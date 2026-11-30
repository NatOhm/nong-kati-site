# Nong Kati 2.0 — final release candidate (corrective pass)

> **Superseded for candidate identity** by `release-2.0-payment-gate.md`. The High-severity manual
> confirmation defect described here as inherited was fixed; the release is now `192fec3` /
> `yh2mJwkQu8yZc00lkG9hm` / `#672`. Everything else in this report — abort conditions, restore drill,
> rollback proof, deploy order, smoke tests — still applies.

**Candidate** `redesign/nong-kati-2.0` @ `136f4399f3a95cec6f7a034e8831b85664a169c6`
**Supersedes** `release-2.0-rc.md` and `release-2.0-preflight.md` (both written against `7dfacbf`).
**Verdict** **GO** for the artifact below, with one owner-side action required before the switch
(rotate the exposed supplier mailbox) — see §9.

Prepared 2026-11-30. Nothing here publishes, migrates, deploys or changes hosting. Every check ran
locally on this workstation; production was only read.

---

## 1. The candidate

| Item | Value |
| --- | --- |
| Source commit | `136f4399f3a95cec6f7a034e8831b85664a169c6` |
| Branch | `redesign/nong-kati-2.0` (not pushed) |
| `buildId` | `L2f915B0DNBu85z67qCTT` |
| `BUILD_NUMBER` | 669 |
| Bundle | `deploy-bundle.tar.gz`, **16,538,657 B** |
| Bundle SHA-256 | `637a5a49e5524296deec97ca4e1430244dacfc7bb6fd7d9b5acf51afcbd39d47` |
| Bundle entries | 1,386 files, no `.env*`, no `node_modules` |
| Artifact commit | `342e0135f43444225d9f756462d80774ef9f9ee2` (local; not pushed) |
| Stamps inside the artifact | `L2f915B0DNBu85z67qCTT` / `136f4399f3a95cec6f7a034e8831b85664a169c6` / `669` |

**Do not rebuild before publishing.** The bundle was built from `136f439`; the documentation commit
that follows it changes nothing the build reads. A rebuild would stamp that later commit and
produce different bytes, so publish with the existing artifact — `SKIP_BUILD=1` is not even needed,
because the artifact commit already exists and only the push remains.

The artifact commit was built exactly as `scripts/deploy-artifact.sh` builds its publish commit
(orphan commit, bundle + post-switch gate files, no parent), so pushing it with
`git push origin 342e0135f43444225d9f756462d80774ef9f9ee2:refs/heads/deploy-artifact --force`
publishes precisely these bytes. It exists only locally today: the raw URL in §7 answers 404 until
that push, which is part of the authorised deployment, not of this pass.

`136f439` is `7dfacbf` (the previously frozen candidate) plus one commit — the Next.js bump in §2.
No feature, copy, layout or dependency other than `next`/`@next/*` changed.

## 2. The three advisories, verified and fixed

All three were checked against the official Vercel/GitHub notices published 2026-11-03 and the
Next.js *November 2026 Security Release* post. They affect `15.0.0 … 15.5.28` and are fixed in
**15.5.29** (Maintenance LTS) — the release currently tagged `backport` on npm; `15.5.29` is the
newest 15.5.x, and every 15.x advisory published for this cycle is fixed by it.

| Advisory | CVE | Severity | Affected here | Fixed |
| --- | --- | --- | --- | --- |
| GHSA-7qx7-33qx-rqx2 — SVG rejection bypass in the image optimizer | CVE-2026-119347 | Moderate | yes (`next` 15.5.28) | 15.5.29 |
| GHSA-f3mh-rxg3-f5g2 — HttpOnly cookie exposure via internal response header on Edge routes | CVE-2026-119346 | Moderate | yes (15.5.28) | 15.5.29 |
| GHSA-pc58-hwjq-p385 — cross-client response injection forwarding a fetched response | CVE-2026-119348 | Moderate | yes (15.5.28) | 15.5.29 |

The same release also fixes GHSA-rhh4-g77r-r9qj (binary `use cache` arguments) and the Cache
Components advisories; **both are 16.x-only** and do not apply to this 15.5 line.

Change made: `next` `15.5.28` → `15.5.29` in `package.json` and `package-lock.json`
(commit `136f439`). **No other dependency moved.** The lockfile's semantic diff is 80 lines and
touches only `next` and the `@next/env` / `@next/swc-*` packages that ship inside it; the rest of the
file shows as changed only because npm rewrites it LF and it was stored CRLF, so it was normalised
back to CRLF and the diff is limited to those 80 lines. `eslint-config-next` is pinned at `15.5.26`
and was deliberately left alone — no advisory covers it, and changing it would be an unrelated
dependency change.

## 3. Gates on the rebuilt candidate

| Gate | Command | Result |
| --- | --- | --- |
| Type check | `npm run typecheck` | **pass** (exit 0) |
| Lint | `npm run lint` (`eslint . --max-warnings=0`) | **pass** (exit 0) |
| Unit | `npm test` | **167 files passed / 2 skipped, 1682 tests passed / 5 skipped, 0 failed** |
| Database (real MariaDB) | `npm run test:db` | **6/6 files, 39 tests passed** |
| Production build | `npm run build` | **compiled**, stamps clean, `#669` |
| Artifact security (build output) | gitleaks `dir` on the extracted bundle | **6 findings, all Next build-time keys — unchanged from the previous candidate** (§4) |
| Artifact security (history/index) | `npm run secret:scan` | **no leaks** — 714 commits, 15.14 MB |
| Migration rehearsal | `scripts/release/migration-rehearsal.sh` | **pass** (§6) |
| End-to-end | Playwright, 4 projects, `next start` on 127.0.0.1:4200 against a freshly created `nk_e2e` | see below |

The first `test:db` run failed 19 tests with "the table `deliverytemplate` does not exist" — the
local test schema `nk_itest_giftcode` was still on the two older migrations. Applying the pending
migration to that scratch database made the suite pass; no code was changed for it.

The artifact scan reports the same six `generic-api-key` hits as before, in the same three
Next-generated manifests (`.next/prerender-manifest.json` ×2,
`.next/server/middleware-manifest.json` ×3, `.next/server/server-reference-manifest.json` ×1). They
are the per-build preview-mode signing/encryption keys and the server-action encryption key,
generated by `next build`, never read from the environment, never served (`.next/**` answers 403 on
the live host), and not usable against the database, payments or any third party. No allowlist or
code change was made.

### End-to-end

```
258 passed
 10 skipped
  0 failed          (10.5 min, exit 0)
```

Target: the production build served by `next start` on 127.0.0.1:4200, against a database
(`nk_e2e`) that was dropped and recreated empty immediately before the run, so migrations, seed and
fixtures all came from the candidate itself. Projects: chromium (back office), iphone-safari
(390×844), android-chrome (412×915) and the mobile-only legs.

One state note, because the raw number matters more than the story: an earlier run in this pass
reused the `nk_e2e` left behind by a suite I had interrupted at the tool's time limit. Two admin
tests failed in that run — a refund POST returned **401** because the 2FA step never completed, and
the 2FA field never appeared on `/management/login`. With the database recreated and the server
restarted, both pass, and the run above is the record. The failure was residual fixture/auth state,
not candidate behaviour; the same two specs also passed in the previous candidate's clean run.

## 4. Exposed supplier credentials — scope (no value reproduced)

The example bulk-paste account in the admin UI is a **real mailbox with a real password**. It is
present at the live commit `e6d41cb` in exactly three tracked files:

| File | Ship status |
| --- | --- |
| `src/app/management/products/BulkStockDialog.tsx` | `'use client'` — compiled into a public `/_next/static` JS chunk |
| `docs/admin-restock-howto-th.md` | repository docs |
| `tests/bulk-stock-records.test.ts` | test fixture |

Scope, measured:

- **3 files** in the live tree, each carrying the address and a password literal beside it.
- **6 commits** in the repository history contain the address; the commit that introduced it
  (`a38646c`) is an ancestor of **14 branch refs**, so every branch cut from that line carries it.
- Because the admin dialog is a client component, the string is not merely rendered behind a login:
  it is inside a JavaScript chunk that Next serves from `/_next/static` **without authentication**.
  Treat both the mailbox and its password as public.
- The candidate removes all three occurrences (`b4a6cd5`, `84df9fd`): the RC tree contains the
  address nowhere. `gitleaks` never flagged it because it has no rule for a human-readable
  email+password example; `scripts/detect-credential-examples.mjs` is the control that does.

**Rotation is the owner's action and is not done here.** The account owner must change that
mailbox's password (and, if the address is still in use for supplier correspondence, consider
retiring it). Deleting the address from the served tree — which this release does — closes the
public exposure; it does not close the history or the mailbox itself.

No password is reproduced in this document, in either of the superseded reports, or in any commit
made by this pass.

## 5. Payment improvements — severity classification

`fix/payment-duplicate-hotfix` (`6ea9586`) is 5 commits that are **not** in this candidate. Each was
read and classified. None is a regression: live `e6d41cb` is an ancestor of this candidate, so every
one of these gaps exists in production today and shipping 2.0 neither introduces nor widens it.

| Commit | What it fixes | Severity | Blocks this deploy? |
| --- | --- | --- | --- |
| `7119ef7` — manual confirmation records its bank reference | The admin manual-confirmation path settles an order **without** storing the transfer reference, so the unique `slipVerifiedRef` index cannot see it and **one bank transfer can release two orders** | **High** (payment integrity; needs a staff action, not attacker-only) | No — pre-existing, and the automatic provider path already enforces the unique reference. **Must be the first fix after the switch.** |
| `40f96ee` — receiver policy reads Thai digits | `\D` strips Thai numerals `๐-๙`, so an account printed in Thai digits normalises to empty and the receiver check falls back to "trust the provider": a slip to a different account **may** auto-confirm if the provider accepts it | Medium-High (wrong-receiver acceptance) | No — pre-existing; provider verification of amount/reference still gates it |
| `2c3b867` — bound the unresolved-payment review window | A duplicate-slip verdict holds the order for a human instead of expiring it as an abandoned checkout; canonical reference precedence; separate queue depth from lifetime frequency | Medium | No — operational/reconciliation quality |
| `6ea9586` — never turn an unnamed unique violation into `duplicate_slip` | A driver that names neither target nor index made the catch tell a customer their slip was spent elsewhere | Medium | No — the candidate already carries the equivalent correction (`16441d5`) |
| `989df8d` | Tests for the bank-reference invariants | — | — |

**Answer to the question asked:** this candidate introduces **no** unresolved payment-integrity
defect, and nothing in it should block production on payment grounds. One **inherited** defect —
the manual-confirmation double-release above — is High severity and is the only one that can cost
the shop money silently; if the owner's bar for production is "no known integrity defect of any
severity", that single item is what would hold the release, and it is fixable in the same window by
merging `fix/payment-duplicate-hotfix` **after** the switch and shipping it as 2.0.1. The remaining
three are hardening and can follow.

## 6. Offline restore drill (isolated scratch database)

Two drills, both against local MariaDB in throwaway schemas, production never written:

**A. Full procedure drill — `scripts/restore-drill.mjs`.** A fresh `mysqldump` of the
production-shaped local database (41 tables, all three migrations) with a SHA-256 sidecar;
restored into `nk_restore_drill_rc`:

```
restore-drill · drill-20261130T031512Z.sql.gz → nk_restore_drill_rc
  production: nk_itest_giftcode (41 tables, read-only)
  imported in 2.8 s
  ✔ 41/41 tables match, row for row
```

The restored schema carries all three migrations (`…_baseline`, `…_giftcode_available_requires_variant`,
`…_delivery_templates`) and the `DeliveryTemplate` table, so **the dump → restore → verify path
produces a database the new application can run against**. Sidecar verified, scratch dropped.

**B. Volume drill — the larger verified dump.** The 33 MB `nong_kati-20261114-*.sql.gz` archive
(SHA-256 verified `OK`) was restored into a second scratch schema. The first attempt failed with
`ERROR 1153: Got a packet bigger than 'max_allowed_packet'` at line 3618, leaving 33 of 39 tables
behind. That is a real restore-procedure finding, not a dump defect: raising
`max_allowed_packet` to 1 GiB (server) and passing `--max-allowed-packet=1073741824` to the client
restored the archive completely — **39 tables, 31 products, 170 gift codes**, exit 0, scratch
dropped. Any documented restore must state that requirement.

**Residual gap, stated plainly:** the 730 MB Plesk backup ("Pre-release full snapshot — 2.0 RC
7dfacbf", 29 Nov 23:04, Plesk-verified valid) is still **not** drilled offline. Plesk's archive is a
multi-volume dump that needs Plesk's own tooling to unpack; it cannot be verified from this
workstation without downloading 730 MB through the panel and installing Plesk's extractor. What is
proven above is that the shop's dump → scratch → row-count path works, including at 33 MB and against
the migrated schema. The Plesk archive is the fallback of last resort (§8), not the release rollback.

## 7. Rollback artifact — preserved and compatible with the migration

| Fact | Value |
| --- | --- |
| Artifact commit | `d13f839fecf92b62cb12b7299ab1b5f047860570` (`deploy-artifact`) |
| Bundle | `deploy-bundle.tar.gz`, **14,351,076 B** |
| SHA-256 | `d70f23875ffa61e267aa105733b395eac629bfc4d7674037d275bf130c9a23cc` |
| Preserved copy | `security-workstream/artifact-backups/rollback-JBpY7G0ckMlV7w0pMDgXV-d13f839.tar.gz` + `.sha256` |
| Live build it restores | `JBpY7G0ckMlV7w0pMDgXV`, `#576`, `e6d41cb`, v1.2.6 |
| Presence today | `/api/v1/version` still reports exactly those stamps |

Both the `d13f839` branch ref and the local copy are kept: publishing this release force-pushes
`deploy-artifact`, which is the only way the old artifact could be lost.

One correction to the earlier assumption: the branch named `deploy-rollback` in this clone does
**not** hold the live build — it points at `cecb003`, a 32,419,454 B bundle from `dbe8acd`, i.e. an
older artifact from another line. It must not be treated as a rollback source. A local ref was
therefore created to pin the real one:

```
preserve/rollback-JBpY7G0ckMlV7w0pMDgXV → d13f839fecf92b62cb12b7299ab1b5f047860570
```

Push it with the release (`git push origin preserve/rollback-JBpY7G0ckMlV7w0pMDgXV`) so the artifact
survives on the remote and in the file backup at once.

**Compatibility with the additive migration — proven, not assumed.** The migration
`20261129120000_delivery_templates` contains no `DROP`, `DELETE`, `UPDATE`, `TRUNCATE` or column
modification: two `CREATE TABLE`s, one nullable `ALTER TABLE … ADD COLUMN`, two indexes and four
foreign keys. The rollback bundle's own `prisma/schema.prisma` was extracted from the preserved tar
and searched for the new objects — **zero** references to `DeliveryTemplate` or
`deliveryTemplateVersionId`. The 1.2.6 client therefore cannot name the new table or column, so it
runs unchanged on a migrated database. Rolling back keeps the schema; restoring the 29 Nov backup is
the last resort and loses everything written after it.

## 8. Task 250 — exact configuration for this artifact

Current stored pin (verified in `/smb/scheduler`) is still the foreign build
`2e46b18e…` / `fp2n-Pah6NM3H2H4p2fPW` / `62a9395…` and **must be replaced**; running it unchanged
installs a `db/mariadb-port` build.

Paste this **one line** after the artifact push, and run it with **Run Now, without saving**:

```
cd httpdocs && rm -rf .next-stage && curl -fsSLk --max-time 180 -o b.tgz https://raw.githubusercontent.com/NatOhm/nong-kati-site/342e0135f43444225d9f756462d80774ef9f9ee2/deploy-bundle.tar.gz?cb=$$ && mkdir -p .next-stage && tar -xzf b.tgz -C .next-stage && grep -Fxq L2f915B0DNBu85z67qCTT .next-stage/.next/BUILD_ID && grep -Fxq 136f4399f3a95cec6f7a034e8831b85664a169c6 .next-stage/.next/GIT_SHA && grep -Fxq 669 .next-stage/.next/BUILD_NUMBER && rm -rf .next.old && if test -d .next; then mv .next .next.old; fi && mv .next-stage/.next .next && cp -a .next-stage/. . && rm -rf .next-stage b.tgz && { cat .next/BUILD_ID; echo; cat .next/GIT_SHA; echo; cat .next/BUILD_NUMBER; echo; } > extract-check.txt && touch tmp/restart.txt
```

Rules that still apply (all measured on this host): zero double-quote characters; `$$` stays; there
is no `tr` in the chroot; Run Now does **not** save; a refused bundle leaves `.next-stage` and `b.tgz`
for inspection and the next run clears them. `extract-check.txt` must read three lines —
`L2f915B0DNBu85z67qCTT`, `136f4399…`, `669` — before anything is declared deployed.

Deployment order is the one in `release-2.0-preflight.md` §6, unchanged:
`prisma migrate deploy` → `npm run postinstall` (`prisma generate`) → task 250 → Restart App → smoke.
Never swap `.next` before the migration: the bundle carries no `node_modules`, so the host client is
the old-schema one until `prisma generate` runs.

Rollback pin, prepared and not applied: replace the URL commit with
`d13f839fecf92b62cb12b7299ab1b5f047860570` and the three literals with `JBpY7G0ckMlV7w0pMDgXV` /
`e6d41cb51489e9a3e48ede805aea8bb202b87da9` / `576`.

## 9. Delivery templates stay off

`isDeliveryTemplatesEnabled()` reads `NK_DELIVERY_TEMPLATES` through `readBooleanFlag`, which returns
`false` for an unset or empty value (`src/lib/featureFlags.ts`). Verified in this build. The panel
environment must contain **no** `NK_DELIVERY_TEMPLATES` row; then `/management/delivery-templates`
shows no control and the template routes answer `404 FEATURE_DISABLED`. Nothing in this release
enables it, and nothing in the deploy sequence sets it.

## 10. Restricting the staging subdomain (instructions only — not applied)

`staging.nongkatistore.com` (Plesk subdomain id **1333**, docroot `staging`, same system user
`nongka`) is still publicly reachable today: `GET /` → **200** (Plesk default page),
`GET /api/v1/version` → **404**, `http://` → 301 to https. It is not deleted and will not be.

Two reversible ways to make it unreachable, in order of preference. Neither touches the shop.

**A. Deny at the web server (keeps files, DNS and SSL intact).**
Plesk → Websites & Domains → `staging.nongkatistore.com` → **Apache & nginx Settings** → in
*Additional directives for HTTPS* (and the HTTP block, so the redirect leaks nothing), add:

```
Require all denied
```

and in the nginx directives block, add:

```
deny all;
```

Apply. Expected result: every path answers **403**; nothing is deleted.

**B. Stop it resolving (keeps the vhost).**
Plesk → Websites & Domains → DNS Settings for the zone → delete (or point at `127.0.0.1`) the
`staging` A/AAAA record. Expected result: the name stops resolving publicly. Reversible by restoring
the record; only correct if Plesk is authoritative for the zone.

Do **not** use *Suspend* on the subscription: the subdomain shares the shop's subscription, so
suspending it would take `nongkatistore.com` down with it.

Verify from an external network afterwards:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://staging.nongkatistore.com/   # 403 for A
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/           # must stay 200
curl -s https://nongkatistore.com/api/v1/version                              # unchanged live build
```

## 11. Verdict

**GO** for `136f439` / `L2f915B0DNBu85z67qCTT` / `#669`, bundle sha256
`637a5a49e5524296deec97ca4e1430244dacfc7bb6fd7d9b5acf51afcbd39d47`.

- The three moderate Next.js advisories are closed by 15.5.29, verified against the official notices,
  with no other dependency moved.
- Every gate passes on the rebuilt artifact, including the full browser suite against a production
  server on a freshly created database.
- The rollback artifact is byte-verified, preserved twice, and provably compatible with the additive
  migration.
- The restore path is drilled to row-count parity; the one procedure gap found (`max_allowed_packet`)
  is documented with its fix.
- Delivery templates remain off by default and by configuration.

**One owner action before the switch:** rotate the exposed supplier mailbox password (and treat the
address as public). This release stops serving it but cannot un-publish history.

**One post-switch obligation:** ship `fix/payment-duplicate-hotfix` as 2.0.1 — the manual-confirmation
double-release is the only high-severity payment defect outstanding, and it is inherited, not
introduced.

No publication, migration, deployment or hosting change was performed by this pass. The artifact
commit `342e013` exists only locally, and task 250 has not been run.
