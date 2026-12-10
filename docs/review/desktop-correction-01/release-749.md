# Desktop Correction 01 — Build 749 release preparation

Prepared 2026-12-10. Nothing is pushed, migrated or deployed. Production was
only read. This file is the record for tasks 1–4 of the release-preparation
brief; the closure record is [`README.md`](README.md) §10–11.

## 1. Verdict

**GO** for the artifact in §2. **HOLD** for the switch until the owner
authorizes the deployment. Two facts stay open and are named where they belong:
the Build 744 incident has no record to reconcile (§6), and publishing the
bundle is a separate, authorized step.

## 2. Release identity

| Item | Value |
| --- | --- |
| Branch | `fix/2.0-desktop-correction-01` |
| Functional commit | `47892ea` (accepted corrections) |
| Built commit | `6629264c15a03cbc898428c45c113f25988af0b3` |
| Branch head at pack time | `8404f61e7e25997afeec0e29adf0e58d9897e0b1` (documentation only) |
| Build | **749** |
| `BUILD_ID` | `5-vEmhUh3o69JceEGwxFt` |
| `BUILD_NUMBER` | `749` |
| Bundle | `deploy-bundle.tar.gz`, **18,881,081 B** |
| Bundle SHA-256 | `45bbfaa60c846b8ea52d3b3715d9bf8349f3fd1b9620358af4861706955e834d` |
| Bundle entries | **2,302**, no `.env*`, no `node_modules` |
| Stamps read back from the tar | `5-vEmhUh3o69JceEGwxFt` / `6629264c15a03cbc898428c45c113f25988af0b3` / `749` |
| Published? | **No.** `SKIP_BUILD=1 DRY_RUN=1 bash scripts/deploy-artifact.sh` |

The pack reuses the existing Build 749 output on purpose. A rebuild from
`8404f61` would produce a different `BUILD_ID` and different bytes, so it would
stop being the build the reviewer accepted. `scripts/deploy-artifact.sh` warns
that HEAD is ahead of the bundle's SHA; that is expected and correct here,
because the delta is documentation.

## 3. The documentation commits contain no functional change

| Comparison | Files |
| --- | --- |
| `git diff --name-only 6629264..8404f61` (built SHA → head) | `docs/review/desktop-correction-01/README.md` only |
| `git diff --name-only 47892ea..8404f61` (accepted fix → head) | `docs/…/README.md`, closure JPEGs, `closure.json`, `seam-ab.json`, `tools/closure.mjs`, `tools/fixture.cjs`, `tools/seam-ab.mjs` |
| `git diff --name-only 3752bb7..8404f61` (live build 744 → head), source only | `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/storefront-desktop.css`, `src/components/home/FarewellSection.tsx`, `HeroStage.tsx`, `HomeFlow.tsx`, `HomeHelp.tsx`, `src/components/layout/FacebookNavbar.tsx` |

Every source file above is part of the accepted Desktop Correction 01
composition or its two corrections. No file under `src/lib/payment`,
`src/lib/finance`, `src/lib/reports` or any payment route appears in the diff.

## 4. Release constraints, checked

| Constraint | Result | Evidence |
| --- | --- | --- |
| No database migrations | **None added or changed** | `git diff 3752bb7..HEAD -- prisma` is empty; the tar carries the same four migrations as the live base |
| No new environment requirements | **None** | `git diff 3752bb7..HEAD -- src` contains zero `process.env.<NAME>` tokens; `package.json`, `package-lock.json`, `next.config.js` unchanged |
| No financial or payment logic change | **Confirmed** | Source diff is the eight storefront files listed in §3 |
| Synthetic fixtures are not production data | **Confirmed** | `tools/fixture.cjs` writes only to the local `nk_itest_giftcode` database; it refuses any other host; the bundle excludes `docs/` and contains no fixture file |
| PIX-I05 remains disabled | **Confirmed off by default** | `isDeliveryTemplatesEnabled()` reads `NK_DELIVERY_TEMPLATES` through `readBooleanFlag`, which returns `false` when unset; no release step sets it |

Production read-only checks at preparation time:

```text
GET /                                   200
GET /api/v1/products?limit=1            200
GET /.next/BUILD_ID                     403
GET /api/v1/admin/delivery-templates    401   (auth first; the flag is not readable anonymously)
GET /api/v1/version                     qaXHsSH4qe63V066-a_dt / 3752bb7… / 744 / 1.2.6
GET /api/v1/health                      healthy, database ok
```

## 5. HomeFlow stability — 17/17

`tools/flow-stability.mjs` (new) exercises the real production build served by
`next start` on 127.0.0.1:3100. It marks the three server-rendered section nodes
before each transition, so a remount would lose the mark, and it counts every
section to catch duplication.

| State | Flow | DOM order | Tab order | Result |
| --- | --- | --- | --- | --- |
| Desktop initial 1440 | desktop | featured → categories → steps | featured → categories | pass |
| Resize 1440 → 390 | mobile | steps → categories → featured | categories → featured | pass |
| Resize 390 → 768 | mobile | steps → categories → featured | categories → featured | pass |
| Resize 768 → 1440 | desktop | featured → categories → steps | featured → categories | pass |
| Resize 1440 → 390 again | mobile | steps → categories → featured | categories → featured | pass |
| 390, theme light → dark | mobile | steps → categories → featured | categories → featured | pass |
| 390, theme dark → light | mobile | steps → categories → featured | categories → featured | pass |
| 1440, theme → dark | desktop | featured → categories → steps | featured → categories | pass |
| Product page, then history back to `/` | mobile | steps → categories → featured | categories → featured | pass |
| Mobile-first (dark), 390 → 1440 | desktop | featured → categories → steps | featured → categories | pass |
| 390 → 1024 | desktop | featured → categories → steps | featured → categories | pass |
| 1024 → 390 | mobile | steps → categories → featured | categories → featured | pass |

- The node marks survived every resize in both directions: `HomeFlow` moves the
  same nodes instead of remounting them.
- Each section exists exactly once after every transition; no focusable content
  is duplicated.
- Each newly reached section is lower on the page than the one before it. The
  purchasing-steps band has no focusable element, so it cannot appear in a Tab
  trace at any width — the same limitation the closure record states.
- Zero console and page errors across the run.
- Evidence: `closure/flow-stability.json`.

## 6. Build 744 incident reconciliation

**No incident record for Build 744 exists in this workspace.** Both the app
repository and the workspace documents were searched for a report, ticket or
reconciliation note naming Build 744; there is none. The only Build 744
references are the desktop review's baseline (commit `3752bb7`) and its
screenshots.

What can be stated from production, read-only:

| Fact | Value |
| --- | --- |
| Live build | `qaXHsSH4qe63V066-a_dt` / `3752bb7f340266ce010fd29fbf93a5dfbb055c31` / **744** / 1.2.6 |
| Health | `healthy`, `database: ok` |
| Homepage / products | 200 / 200 |
| Previous review finding F1 (process respawn) | cannot be re-checked from here: uptime was 6.0 s on the first read, which is consistent with a recent restart |

This is **not** a reconciliation result: no incident description, affected
orders, affected customers or expected end state is recorded anywhere this
workstation can read. Closing it needs one input from the owner: what the Build
744 incident was (symptom, time window, and whether the reconciliation concerns
orders, payments, gift codes, stock or content). Without that, any "result"
would be invented, so this item stays **open**.

## 7. Application-only deployment (not run)

Path: HostAtom clientarea → **Web Hosting Go PL nongkatistore.com (74879)** →
การดำเนินการ → **Login to Plesk Control Panel** → Plesk. No SSH, no Import Dump,
no database step.

### 7.1 Before the switch (owner)

1. Record the live identity: `curl -s https://nongkatistore.com/api/v1/version`
   must read `qaXHsSH4qe63V066-a_dt` / `3752bb7…` / `744`.
2. Plesk → **Backup Manager**: take a full snapshot (files + database). This is
   the only rollback source that also covers uploaded media.
3. Plesk → File Manager, in `httpdocs`: copy `.next` to
   `.next.rollback-744-<YYYYMMDDHHmm>`. This is the byte-accurate rollback of
   the running application.
4. Confirm no migration is pending for the *current* build (optional, read-only):
   `npm explore next -- node --env-file=…/tmp/nk6/gate.env …/node_modules/prisma/build/index.js migrate status --schema=…/prisma/schema.prisma`
   → `Database schema is up to date!`

### 7.2 Publish the artifact (authorized step, local)

```bash
cd webapp/nong-kati/nong-kati/.worktrees/desktop-correction-01
SKIP_BUILD=1 bash scripts/deploy-artifact.sh
```

This publishes the existing Build 749 bytes as an orphan commit on
`deploy-artifact` and prints the Plesk one-liner with the commit pinned. If the
local bundle is gone, rebuild it first (`npm run build`, then
`SKIP_BUILD=1 bash scripts/deploy-artifact.sh`); a rebuild produces a new
`BUILD_ID`, so re-verify the checksum before it is published.

### 7.3 Switch (Plesk → Node.js → Run Node.js commands)

```bash
# 1. migrations — this release declares none; this line must change nothing
npm explore next -- node --env-file=/var/www/vhosts/nongkatistore.com/httpdocs/tmp/nk6/gate.env /var/www/vhosts/nongkatistore.com/httpdocs/node_modules/prisma/build/index.js migrate status --schema=/var/www/vhosts/nongkatistore.com/httpdocs/prisma/schema.prisma
# expect: "Database schema is up to date!"

# 2. fetch + stage + verify both stamps, then swap (needs tmp/deploy-run.mjs on the host)
npm explore next -- node /var/www/vhosts/nongkatistore.com/httpdocs/tmp/deploy-run.mjs
```

If `tmp/deploy-run.mjs` is not on the host, use the one-liner that
`deploy-artifact.sh` prints, in Plesk → Scheduled Tasks → **Run a command → Run
Now (do not save)**. It performs the same staged swap and refuses the bundle
unless `BUILD_ID` and `GIT_SHA` match the pinned literals. Task **250 stays
obsolete** and is not used.

Do **not** run `npm ci` or `npm run postinstall`: `package.json`,
`package-lock.json` and `prisma/schema.prisma` are unchanged, and the bundle
carries no `node_modules`.

### 7.4 Restart and verify

Plesk → Node.js → **Restart App**, then:

```bash
curl -s https://nongkatistore.com/api/v1/version   # 5-vEmhUh3o69JceEGwxFt / 6629264c… / 749
curl -s https://nongkatistore.com/api/v1/health    # healthy, database: ok
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/api/v1/products   # 200
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/                  # 200
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/.next/BUILD_ID    # 403
```

Then, signed in as an administrator: `/management/orders` and
`/management/inventory` render, and `/api/v1/admin/delivery-templates` answers
`404 FEATURE_DISABLED` (PIX-I05 off). Check the homepage at 1440 px: the footer
join continues the painting, and Tab below 1024 px walks steps → categories →
products.

### 7.5 Abort conditions

Abort before the swap if any stamp differs, the bundle is truncated, or the
version endpoint does not read the new stamps after a confirmed restart. Abort
after the swap on any 5xx on `/`, products, checkout or the admin order list, on
`database: error` while the database is reachable, or if admin sign-in breaks.
Cosmetic differences are not rollback triggers.

## 8. Rollback (application only)

No database step: this release adds no migration, and the live schema is
unchanged.

1. Plesk → File Manager, in `httpdocs`: remove the failed `.next`, then rename
   `.next.rollback-744-<stamp>` to `.next`.
2. Plesk → Node.js → **Restart App**.
3. Verify: `/api/v1/version` reads `qaXHsSH4qe63V066-a_dt` / `3752bb7…` / **744**;
   `/api/v1/health` is `healthy` with `database: ok`; `/` and
   `/api/v1/products` answer 200.
4. Signed in as administrator: `/management/orders` still lists the newest
   pre-rollback order — the database was never touched.
5. Remove `httpdocs/extract-check.txt` if present.

Downtime: 1–3 minutes for the swap and restart. Do not restore the database, do
not import a dump and do not recreate the schema for an application-only
rollback.

## 9. Execution status — 2026-12-10 (owner-authorized release)

### 9.1 Artifact published

The accepted bytes are on the deployment branch. The first pack re-gzipped the
tar and produced a different SHA-256, so it was replaced with the accepted file
before publishing:

| Item | Value |
| --- | --- |
| `deploy-artifact` commit | `bdb4e473af7233ddc8982e493720a7f486780df4` |
| Bundle at that commit | `deploy-bundle.tar.gz`, 18,881,081 B |
| SHA-256, downloaded again from the raw URL | `45bbfaa60c846b8ea52d3b3715d9bf8349f3fd1b9620358af4861706955e834d` — **equal to the accepted artifact** |
| Source branch | `fix/2.0-desktop-correction-01` pushed (`82eb63b`), so the built SHA `6629264` now exists on the remote |

The branch push was needed because the post-switch gate checks out the built
SHA; before the push its run failed with `upload-pack: not our ref 6629264…`.

### 9.2 The swap — executed 2026-12-10 17:08 UTC

The owner opened the HostAtom session in the Local browser. Through the
documented SSO hop (`clientarea.php?…&dosinglesignon=1`) the panel and its
scheduled tasks were reachable without SSH and without storing any credential.

| Step | Result |
| --- | --- |
| Rollback copy | `.next.rollback-744-20261210` created; its `BUILD_ID` read back as `qaXHsSH4qe63V066-a_dt` (Build 744) |
| Artifact download and stamp guard | both literals matched inside `.next-stage` before the swap |
| Swap | `.next` replaced; `extract-check.txt` written; `tmp/restart.txt` touched |
| Task 250 | Run Now used with an unsaved command; the task stays **inactive**, and its stored command still names the old build, so a stray run would be refused by the guard |
| Cleanup | `extract-check.txt`, `.next-stage` and `b.tgz` removed |
| Live identity | `5-vEmhUh3o69JceEGwxFt` / `6629264c…` / **749** on every read after the restart |

### 9.2a Post-deployment smoke

| Check | Result |
| --- | --- |
| Runtime identity | 749 / `5-vEmhUh3o69JceEGwxFt` / `6629264c…`, stable over repeated reads |
| Health | `healthy`, `database: ok`, uptime 32 s after the restart |
| Homepage, products, categories, search | 200 / 200 / 200 / 200 |
| `/.next/BUILD_ID` | 403 |
| Desktop 1440, light | recommended 668 → categories 1050 → steps 1270; no horizontal overflow |
| Desktop 1440, dark | same geometry; farewell band 365 px, help card 110 px above the wave base; footer `rgb(75, 42, 32)` |
| Mobile 390, dark | flow `mobile`; DOM and paint steps 535 → categories 810 → featured 1109; focus order categories → featured; no overflow; menu button present |
| Product availability | `/product/kati-test-booc`: เหลือ 3, 8 variants, buy control enabled |
| Cart | drawer opens with a quantified total and a `/checkout` link |
| Checkout | `/checkout` renders `ชำระเงิน`, stepper 1 ข้อมูล / 2 ชำระเงิน / 3 ยืนยัน, total `฿2.00`; **nothing submitted** |
| Admin routes | `/management/login`, `/dashboard`, `/orders`, `/products`, `/inventory`, `/reconciliation` all 200; `/api/v1/admin/orders` 401 |

One limit: the Local browser panel changed the viewport width without delivering
a media-query change event (`events: []`), so the mobile layout was checked
after a reload. Live resizing on this same build was verified by
`tools/flow-stability.mjs` (17/17).

### 9.3 The exact swap line used (kept for the next release)

Copy `.next` to `.next.rollback-<build>-<stamp>` in File Manager **before** the
run, then paste this single line:

```
cd httpdocs && rm -rf .next-stage && curl -fsSLk --max-time 180 -o b.tgz https://raw.githubusercontent.com/NatOhm/nong-kati-site/bdb4e473af7233ddc8982e493720a7f486780df4/deploy-bundle.tar.gz?cb=$$ && mkdir -p .next-stage && tar -xzf b.tgz -C .next-stage && grep -Fxq 5-vEmhUh3o69JceEGwxFt .next-stage/.next/BUILD_ID && grep -Fxq 6629264c15a03cbc898428c45c113f25988af0b3 .next-stage/.next/GIT_SHA && rm -rf .next.old && if test -d .next; then mv .next .next.old; fi && mv .next-stage/.next .next && cp -a .next-stage/. . && rm -rf .next-stage b.tgz && { cat .next/BUILD_ID; echo; cat .next/GIT_SHA; echo; } > extract-check.txt && touch tmp/restart.txt
```

Then: delete `extract-check.txt` after reading it, deactivate task 250, and run
the smoke curls in §7.4.

### 9.4 Incident

While preparing the release the 01:56 export was found on the host at
`httpdocs/nongka_nongkati_nongkatistore_prebuild744_20261208.sql.zip`
(7.1 MB, 2026-12-08 01:56). It was not read or downloaded.

The 2026-12-08 Import Dump incident is recorded in
[`../../incident-2026-12-08-import-dump.md`](../../incident-2026-12-08-import-dump.md).
Its write window is **not reconciled**: the order-number check and the provider
and email logs for 01:56–02:33 ICT were not reachable from this workstation.
No discrepancy was observed, and no claim of zero loss is made.

## 10. Not done

- No push of the artifact, no deploy, no Plesk change, no database read beyond
  what is in §3–4, no production record written.
- No rebuild after the documentation commits; the artifact is the accepted
  Build 749 bytes.
- The Build 744 incident stays open (§6).
- No general visual acceptance was repeated.
