# Nong Kati 2.0 — final production preflight

> **Superseded** by `release-2.0-final.md`. This report describes candidate `7dfacbf`
> (`c8k02DhZuHpJvD822Imcz`, `#665`); the candidate was rebuilt as `136f439`
> (`L2f915B0DNBu85z67qCTT`, `#669`) to pick up the Next.js security patch. The deploy order,
> abort conditions and smoke tests below still apply; the stamps, checksum, artifact commit and
> verdict are the ones in the final report.

**Candidate** `redesign/nong-kati-2.0` @ `7dfacbf` (`c8k02DhZuHpJvD822Imcz`, `#665`)
**Live production today** `master` @ `e6d41cb` (`JBpY7G0ckMlV7w0pMDgXV`, `#576`, v1.2.6)
**Verdict** **CONDITIONAL GO** — see §9. Nothing is published, migrated or switched.

Prepared 2026-11-30 from the panel (`thsv93.hostatom.com:8443`, domain 1036), the live endpoints and
the local repository. Read-only against production: no task was run, nothing was uploaded, no live
file changed, no database write.

---

## 1. Verified rollback artifact

The bundle that production is serving right now is still the current `deploy-artifact` branch, and it
was downloaded and checked byte-for-byte:

| Fact | Value |
| --- | --- |
| Artifact commit | `d13f839fecf92b62cb12b7299ab1b5f047860570` (`deploy-artifact`) |
| Bundle | `deploy-bundle.tar.gz`, **14,351,076 B** |
| SHA-256 | `d70f23875ffa61e267aa105733b395eac629bfc4d7674037d275bf130c9a23cc` |
| `BUILD_ID` inside | `JBpY7G0ckMlV7w0pMDgXV` — equals the live `/api/v1/version` |
| `GIT_SHA` inside | `e6d41cb51489e9a3e48ede805aea8bb202b87da9` — equals the live `gitSha` |
| `BUILD_NUMBER` inside | 576 — equals the live `buildNumber` |
| Archive integrity | 1,863 entries, extracts cleanly (`tar -xzf`, exit 0) |
| Completeness | `.next/`, `public/`, `prisma/` (3 migrations), `package.json`, `package-lock.json`, `next.config.js`, `server.js`, `server-bootstrap.js`, `.htaccess`; **no** `.env*` |
| Identity proof | 5 chunk filenames from the bundle appear in today's live `/` HTML (`1255-60d8dc7c8c9309a1.js`, `2141-cb2714442aa9f714.js`, `2467-b9407994cfbf478e.js`, `2619-04bc32f026a0d946.js`, `4909-8f0f11a7623514d9.js`) |

The same bytes are re-downloadable from
`https://raw.githubusercontent.com/NatOhm/nong-kati-site/d13f839fecf92b62cb12b7299ab1b5f047860570/deploy-bundle.tar.gz`
(HTTP 200, `Content-Length: 14351076`), so a rollback needs no local copy — but because publishing
this release **force-pushes** `deploy-artifact`, a protected copy is also kept outside both repos:

```
security-workstream/artifact-backups/rollback-JBpY7G0ckMlV7w0pMDgXV-d13f839.tar.gz
security-workstream/artifact-backups/rollback-JBpY7G0ckMlV7w0pMDgXV-d13f839.sha256
```

**Before publishing the RC**, preserve the branch too:
`git push origin d13f839:refs/heads/deploy-rollback --force` (the runbook's Step 0 rollback rule).

`httpdocs` currently holds `.next` (Nov 24 15:53, the live build), `.next.old` (Nov 23 20:37) and
`.next-prev-bundle` (Oct 18). The panel will not descend into `.next.old` (dot-directories are not
listed), so its content **cannot be verified from here** — per the 2026-11-22 incident it holds the
`next dev` tree, and it must not be treated as a rollback source. Task 250 itself deletes `.next.old`
and recreates it from the build it displaces, so after this release `.next.old` becomes the live
1.2.6 build and the documented swap-back becomes valid again.

## 2. Plesk backup — completeness, integrity, restoration

Checked in Backup Manager for domain 1036 (Backup Manager → `/smb/backup/list/domainId/1036`):

- The pre-release backup exists: **“Pre-release full snapshot — 2.0 RC 7dfacbf”**, **Nov 29 2026
  11:04 PM**, **730 MB**.
- Plesk marks it **valid**: the list row carries *“This is a valid backup. Data can be restored from
  this backup.”* (Plesk verifies the dump while writing it; an incomplete backup shows as invalid.)
- Scope, from its Restore page (*“Backup contains: Domain configuration and content”*): **Database**,
  **SSL/TLS certificates**, **Sites**, **DNS zone**, **Files of domains**, and the database
  `nongka_nongkati_nongkatistore (localhost:3306)` — i.e. code, media, mail, DNS and data together,
  which is what a single-artifact recovery needs.
- The list now holds **27** backups (3.93 GB): a daily scheduled full/incremental chain
  (Nov 30 12:52 AM `+22.6 MB`) plus the Nov 29 full snapshot.

**Restoration procedure** (Plesk → Backup Manager → click the backup date → Restore):

1. Choose objects: `Files of domains`, `Database`, `DNS zone`, `SSL/TLS certificates`, `Sites` —
   or *All objects* for a full revert.
2. Choose *Configuration and contents* (not configuration-only) and start.
3. Plesk restores into place; **`httpdocs` and the database both revert to 2026-11-29 23:04**, so
   every order, code delivery and payment recorded after that moment is lost.

Therefore this backup is a **disaster-recovery artifact, not the release rollback**: a release
rollback must use §1's build (schema stays migrated; old code ignores the new tables). Two
sub-artifacts are better for a data-only incident: the nightly `mariadb-dump` under
`/var/backups/nong-kati` (verified by `scripts/restore-drill.mjs` into a scratch schema, exact row
counts, refuses to adopt production) and the media directory under `httpdocs/storage/media`, which is
**not** in a DB dump.

Not verified here, and the reason it stays a pre-deploy item: a **restore drill of the Plesk backup
itself**. Doing one in place is destructive, and this panel has no spare domain. The offline variant
is available without touching production — Backup Manager → *Download* the 730 MB file, unpack it
locally, and confirm the archive contains a dump of `nongka_nongkati_nongkatistore` that loads into a
scratch MariaDB with matching table counts. That download is the one open check in this section.

## 3. Task 250 — corrected configuration (prepared, not applied)

Current stored command (verified in `/smb/scheduler`, 6 tasks, no staging task) is pinned to a build
that is **not** this release and **not** live:

```
…/2e46b18e637da42adabf8729ee2336cdfff22417/deploy-bundle.tar.gz
grep -Fxq fp2n-Pah6NM3H2H4p2fPW …/.next/BUILD_ID
grep -Fxq 62a939562eaf57733f9d11fc6fa7a9d6f43e521e …/.next/GIT_SHA
```

(`2e46b18e`/`62a9395` is a `db/mariadb-port` commit — running this task unchanged would install a
foreign build. The `Zcy3-lY3msugy8heVcZNZ` pin recorded in AGENTS.md is stale and must be replaced.)

Corrected command for this release. Three values are literal and all three must be filled from the
publish output — the artifact commit only exists after `deploy-artifact` is force-pushed, and
publishing is not authorised yet:

```
cd httpdocs && rm -rf .next-stage && curl -fsSLk --max-time 180 -o b.tgz https://raw.githubusercontent.com/NatOhm/nong-kati-site/__ARTIFACT_COMMIT__/deploy-bundle.tar.gz?cb=$$ && mkdir -p .next-stage && tar -xzf b.tgz -C .next-stage && grep -Fxq c8k02DhZuHpJvD822Imcz .next-stage/.next/BUILD_ID && grep -Fxq 7dfacbfa62cfcdc3fc56b1e0719b5f40b704f38b .next-stage/.next/GIT_SHA && grep -Fxq 665 .next-stage/.next/BUILD_NUMBER && rm -rf .next.old && if test -d .next; then mv .next .next.old; fi && mv .next-stage/.next .next && cp -a .next-stage/. . && rm -rf .next-stage b.tgz && { cat .next/BUILD_ID; echo; cat .next/GIT_SHA; echo; cat .next/BUILD_NUMBER; echo; } > extract-check.txt && touch tmp/restart.txt
```

Rules that still apply verbatim (all learned the hard way, all in `deploy-hostatom-manual.md` §2):
**zero double-quote characters** in the command; `$$` stays as the cache-buster; `tr` does not exist
in the chroot; Run Now executes the field **without saving**; a refused bundle leaves `.next-stage`
and `b.tgz` for inspection and the next run clears them.

Filling the placeholders is mechanical and must be done in this order: publish → the script prints
the artifact commit → paste that commit into the URL → confirm the stamps it prints are
`c8k02DhZuHpJvD822Imcz` / `7dfacbfa6…` / `665` (they are fixed for this build) → Run Now.

**Publish with `SKIP_BUILD=1`.** This candidate is frozen: the documentation and the rehearsal script
were committed *after* it was built, so `HEAD` is now two commits past the build. A rebuild would
stamp a different `GIT_SHA` and produce a different artifact; `SKIP_BUILD=1 bash scripts/deploy-artifact.sh`
reuses `.next` and prints the **bundle's** stamps (the script warns when HEAD differs — that warning
is expected here and is the reason the Step-2 literals come from the tar, never from `HEAD`).
`/api/v1/version` will report `7dfacbfa6…`, not the documentation commit.

## 4. Checksum and the generated build-key findings

- **RC bundle:** `deploy-bundle.tar.gz`, 16,446,951 B, SHA-256
  `af428242af2272b1d652e2ce458453b9eed3636303266558a938a53be4aab53b`, stamps verified clean
  (`c8k02DhZuHpJvD822Imcz` / `7dfacbfa6…` / `665`). Re-verified after the gates, byte-identical.
- **Build-key scan:** a gitleaks `dir` scan of the extracted RC bundle reports exactly **6**
  `generic-api-key` findings. All six are Next.js's own build-time material, in three generated
  manifests:

| # | File | JSON key | Use |
| --- | --- | --- | --- |
| 1–2 | `.next/prerender-manifest.json` | `preview.previewModeSigningKey`, `preview.previewModeEncryptionKey` (64 hex) | draft/preview-mode cookie signing |
| 3–5 | `.next/server/middleware-manifest.json` | `middleware./.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `…__NEXT_PREVIEW_MODE_SIGNING_KEY`, `…__NEXT_PREVIEW_MODE_ENCRYPTION_KEY` | same values, inlined for the middleware bundle |
| 6 | `.next/server/server-reference-manifest.json` | `encryptionKey` | server-action payload encryption |

Resolution: these are **not credentials**. They are generated by Next during `next build`, are
unique per build, are never read from the environment for secrets, and cannot be used to reach the
database, payments, the admin API or any third party. They never ship to a browser: the two
preview-mode values are only consumed by the server's draft-mode handler, the encryption key only by
the server action layer. Empirically confirmed on the live host — `/.next/server/server-reference-manifest.json`
and `/.next/BUILD_ID` both answer **403**, `/server-reference-manifest.json` **404**; nothing under
`.next/` is served. Consequence to accept: rotating them means a rebuild, which is why they are
stamped into the build rather than configured. No allowlist or code change is needed, and none was
made (the repo's `secret:scan` scans the git index and history, not build output, so it is
unaffected).

## 5. RP-01…RP-04 disposition and outgoing history security

**RP-01 — physical handsets: OPEN (not closed by this release).** All 2.0 evidence is Chromium
(390×844, 412×915, 768×1024) plus Playwright WebKit emulation; no real iPhone/Android run exists in
this candidate's record. Nothing in 2.0 changes device plumbing, but phone acceptance must stay
labelled "emulated" until someone runs the checklist on hardware.

**RP-02 — media-storage isolation: POLICY PRESENT, ENFORCEMENT PARTIAL.** No upload path is exercised
by this release's tests (the e2e suite seeds through the database, and the 2026-11-28 fixture-pruning
incident came from an upload verification). `NK_MEDIA_DIR` is honoured and asserted in unit tests
(`tests/image-file-store.test.ts`, `tests/slip-file-store.test.ts`, `tests/media-orphan-sweep.test.ts`),
but there is no harness check that pins a per-run throwaway directory before an upload. Disposition:
acceptable for this deploy because no upload verification is part of it; the rule stays a
prerequisite for the next upload test, not a code change now.

**RP-03 — repository security review: SUBSTANTIALLY MET, three findings.** Secret scan of the full
history is clean (710 commits, 15.10 MB, gitleaks 8.30.1, exit 0). Dependencies: 1 moderate advisory
group on `next` 15.5.28 — three GHSA entries (SVG rejection bypass in image optimisation; HttpOnly
cookie exposure on Edge-runtime routes; cross-client response injection when forwarding fetched
responses), all fixed in **15.5.29** (non-major). Upgrading means a new build, i.e. a new candidate.
Findings:
1. **Exposed supplier account example** — live `master` (`e6d41cb`) and all history contain
   the supplier mailbox and its password literal as the bulk-paste example, in the admin UI placeholder
   (`BulkStockDialog.tsx`), `docs/admin-restock-howto-th.md` and `tests/bulk-stock-records.test.ts`.
   The RC replaces all three with fictional values (`b4a6cd5`, `84df9fd`) — but the string stays in
   **git history** on every branch, and stays on the live site until the switch. gitleaks has no rule
   for a generic `email + pass` block, which is why the scans did not flag it.
   *Action: rotate or retire that mailbox; treat its password as compromised.* The 2.0 deploy itself
   removes it from the served tree.
2. **Local MariaDB `root` is passwordless** (carried from PIX-01B). Local development only; not a
   production exposure, still open.
3. **Moderate Next.js advisories** above — accept in writing, or rebuild at 15.5.29.

**RP-04 — collaboration reconciliation: MET for app content, with deliberate exceptions.**
`feature/claymorphism`, `feature/hero-redesign` and `feature/navbar-buttons` are all ancestors of
`7dfacbf`; the only registered worktree that was prunable (`hero-redesign`, directory already gone)
was pruned, and six registrations remain. Not reconciled, on purpose:
- **`fix/payment-duplicate-hotfix` (`6ea9586`, 5 commits, Nov 25–26)** — unmerged, and **not
  contained in the RC**. It adds Thai-numeral account normalisation (`๐-๙` currently vanish under
  `\D`, which silently switches the slip receiver check off for an account printed in Thai
  numerals), one canonical `normalizeBankRef` for both the provider and admin paths, a
  `manualConfirmation.ts` that records a manual confirmation's bank reference, and a bounded
  unresolved-payment review window. The RC has an equivalent of the "unnamed unique violation" fix
  (`16441d5`) but the other three are absent. These are **gaps shared with live**, not regressions
  introduced by 2.0 — decided below.
- **`monitor-housekeeping-master` (`13a7dd5`)** — ops/monitoring line, not app code.
- **`stash@{0}`** — certification work on `release/1.2.6-slip-recheck` (quality-gates doc,
  `make-gate-env.sh`, `postswitch-check.mjs`, patch notes). Preserved untouched.
- **`corrective-commit` worktree** — 2 uncommitted files, exactly the fictional-placeholder fix
  listed under RP-03; `capture.mjs` in the main worktree keeps its intentional fail-closed DB guard.

## 6. Payment compatibility, migration ordering, maintenance, abort conditions

**Payment compatibility.** The live commit `e6d41cb` **is** an ancestor of `7dfacbf`
(`merge-base --is-ancestor` → yes; 0 commits missing, 89 on top). Payment code in the RC is the live
code plus four commits that make the slip verdicts say only what the system can prove
(`16441d5`, `80196b1`, `a0a330f`, `872b3b7`): the provider's "duplicate" answer no longer becomes
"this slip paid another order" unless our own unique `slipVerifiedRef` proves it, an unrecognised or
unnamed unique violation parks the order and opens a reconciliation row instead of inventing a
verdict, and an unparseable provider success becomes `UPSTREAM_ERROR` rather than `INVALID_SLIP`.
Receiver matching, Bangkok-Bank mask matching, the delayed-slip re-check route and the 30 s
confirmation transaction are present in both live and RC and unchanged by this release. Fulfilment,
stock movement, gift-code encryption and the email outbox are untouched by 2.0. The unmerged hotfix
branch's four extra hardening changes are **not** in the RC (see RP-04); shipping 2.0 does not reduce
today's payment safety, it simply does not include that pending work.

**Migration ordering — the one thing that must not be done in the wrong order.** The RC adds one
migration, `20261129120000_delivery_templates` (ordered last; the two applied migrations are
unchanged). It is additive: two new tables, a nullable `CodeUploadBatch.deliveryTemplateVersionId`,
an index and a FK. Nothing is dropped, narrowed or renamed. The RC's Prisma Client is generated from
the new schema, and the bundle deliberately carries **no `node_modules`**, so the host keeps the
client built from the old schema. Correct sequence:

1. `prisma migrate deploy` (Run Node.js console, `--env-file` with both URLs). Old app keeps serving;
   the new tables and column are simply unused. **Do this before touching `.next`.**
2. Place the new `prisma/schema.prisma` (it arrives with the bundle) and run `npm run postinstall`
   (`prisma generate`) so the host client matches the migrated schema.
3. Run task 250 (swap + `tmp/restart.txt`).
4. Immediately re-run `npm run postinstall` if step 2 preceded the swap's file copy, then
   **Restart App**, then smoke test.

Rolling back to 1.2.6 afterwards is safe with the schema still migrated: the old client ignores the
new tables and the nullable column. **Never** deploy the RC before the migration — any query that
Prisma expands to `CodeUploadBatch.*` would name a column the database does not have.

**Maintenance required.** One short window: `mv .next .next.old` + `cp -a` + Passenger restart.
Expect a few seconds of 5xx or slow first requests while Passenger re-execs; the swap itself is not
atomic, so the cleanest time is the quietest hour of the shop's day. No DNS change, no panel env
change, no dependency install (only `prisma generate`), no `npm ci`.

**Deployment abort conditions — stop before the swap if any of these is true:**

- task 250 does **not** print `c8k02DhZuHpJvD822Imcz` / `7dfacbfa6…` / `665` in `extract-check.txt`,
  or a stamp guard fails (stale CDN copy, truncated tarball, wrong commit);
- `prisma migrate deploy` errors, or `prisma migrate status` is not clean after it;
- `npm run postinstall` fails, or `npx tsc`-style boot errors appear in `nodejs_error_docs`;
- the health endpoint is not `healthy` + `database: ok` **before** the deploy (do not deploy onto an
  already-degraded app);
- anyone has changed the panel environment (`INFISICAL_CLIENT_ID` identity check) or the live
  `DATABASE_URL` since this preflight;
- the pre-release backup from Nov 29 23:04 is no longer listed as valid.

## 7. Post-deploy smoke tests (run in this order, ~2 minutes)

```bash
# 1. the build actually landed
curl -s https://nongkatistore.com/api/v1/version
#    expect: buildId c8k02DhZuHpJvD822Imcz · gitSha 7dfacbfa6… · gitRef master · buildNumber 665

# 2. process really restarted, database reachable
curl -s https://nongkatistore.com/api/v1/health
#    expect: "status":"healthy" · "database":"ok" · uptime < 120

# 3. data + storefront
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/api/v1/products        # 200
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/                      # 200
curl -s https://nongkatistore.com/ | grep -c turbopack                                   # 0
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/product/hbo-max-7-4k-4   # 200
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/search                # 200
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/account/login         # 200

# 4. nothing internal leaked, and the old build's internals stay closed
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/.next/BUILD_ID        # 403
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/.next/server/server-reference-manifest.json  # 403
```

Then, by hand in the admin UI (the part curl cannot prove): sign in, open `/management/orders` (list
renders, one order opens), `/management/inventory` (a CodeUploadBatch-backed page renders — this is
the query that would fail if `prisma generate` was skipped), `/management/products` (bulk paste
dialog shows the fictional example, no real account). Place no test order.

Confirm PIX-I05 is off without enabling it: the panel environment must contain **no**
`NK_DELIVERY_TEMPLATES` row, and `/management/delivery-templates` must show no template control.

## 8. Rollback triggers and procedure

Roll back (re-pin task 250 to the §1 artifact, Run Now, Restart App, re-run §7) if **any** of:

- `/api/v1/version` does not report `c8k02DhZuHpJvD822Imcz` within 5 minutes of the run;
- `/api/v1/health` is not `healthy` + `database: ok` on three consecutive checks a minute apart;
- `/api/v1/products` is not 200, or the homepage contains `turbopack`, or a product page does not
  render;
- any Prisma error appears in the app log (`Unknown column`, `does not exist in the current
  database`, `P2021`/`P2022`) — this is the signature of a skipped migration or `prisma generate`;
- 5xx responses persist above 1% for five minutes;
- the admin inventory page or a checkout payment fails in a way the old build did not.

The rollback command (same task, rollback pins — prepared, not applied):

```
…/d13f839fecf92b62cb12b7299ab1b5f047860570/deploy-bundle.tar.gz?cb=$$   →  BUILD_ID JBpY7G0ckMlV7w0pMDgXV · GIT_SHA e6d41cb…
```

Leave the schema migrated. A database restore from the Nov 29 23:04 backup is the **last** resort
(data loss after that point) and is a separate, authorised decision.

## 9. Verdict

**CONDITIONAL GO** for the artifact as built (`c8k02DhZuHpJvD822Imcz` / `7dfacbf`). The candidate is
gated, the rollback artifact is verified, the migration is additive and rehearsed, and the deploy
procedure is fully specified above. Four conditions must be settled by the owner — none of them needs
a code change to this build:

1. **Accept or fix the three moderate Next.js advisories** (fixed in 15.5.29). Accepting keeps this
   exact artifact; fixing means rebuilding and re-running the gates, which re-opens the freeze.
2. **Rotate the supplier mailbox** exposed in live `master`, docs, tests and history (the address
   and its password). The 2.0 build stops serving it; history still holds it. Scope is measured in
   `release-2.0-final.md` §4; no value is reproduced in either report.
3. **Accept the four unshipped payment-hardening commits** on `fix/payment-duplicate-hotfix` as
   post-2.0 work (Thai-numeral accounts, canonical bank ref, manual-confirmation reference,
   review-window bound) — pre-existing gaps, scheduled immediately after this release.
4. **Run the deploy in the §6 order** — migrate → `prisma generate` → swap → restart → §7 smoke — with
   task 250 re-pinned to the published artifact and `deploy-rollback` preserved first.

Open, non-blocking: a restore drill of the Plesk backup itself (§2), physical-handset verification
(RP-01), and the panel-level parking of `staging.nongkatistore.com`, which currently answers HTTPS
200 with the Plesk default page (`/api/v1/version` 404) — reachable, therefore not yet parked.

**The staging subdomain is not parked by this pass** because it is a live hosting change; it needs the
owner's go-ahead for the specific action (disable the subdomain in Plesk, which keeps its files).
No blocking technical defect was found in the artifact itself.
