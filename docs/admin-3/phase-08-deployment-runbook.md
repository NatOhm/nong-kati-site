# Phase 08 — Controlled deployment runbook (Admin 3.0)

Status: **prepared. Nothing in this document has been executed against production.**
Production access, production migration, publishing and deployment remain unauthorized
until the owner gives separate written authorization.

Candidate: `7f97e30` on `feature/admin-3.0-foundation`.
Production baseline at preparation time: Build 749, commit `6629264`.
Migration: `20261212090000_wallet_adjustment_idempotency` (see
`docs/admin-3/phase-08-production-migration.md`).

Rules that apply to every step below:

- **No Plesk Import Dump** for the database. The supported paths are `prisma migrate deploy`
  and, for recovery only, the nightly `mariadb-dump`.
- **Never disable TLS verification** (`curl -k` is allowed only inside the chroot for the
  artifact download, exactly as the existing runbook specifies).
- **Do not run a stored deployment task without reading its current command first.** Task 250
  is obsolete and must not be used.
- **Never read a secret value in a panel.** Presence and behaviour only.
- Wallet credit adjustments are **suspended** from step 5 until step 8 passes.

---

## Step 1 — Owner authorization and maintenance window

Owner signs off, in writing, on:

1. this candidate (`7f97e30` + the artifact checksum from
   `docs/admin-3/phase-08-release-candidate.md`),
2. the maintenance window, and
3. who makes the rollback call.

Recommended window: **02:00–03:00 ICT**, weeknight, 45 minutes booked. Expected downtime is
one Passenger restart (1–3 minutes). The migration itself needs no downtime.

Before the window, freeze admin activity: no credit adjustments, no product edits, no
settings saves. The storefront stays open.

## Step 2 — Production baseline verification (read-only)

From the workstation:

```bash
curl -s https://nongkatistore.com/api/v1/version
curl -s https://nongkatistore.com/api/v1/health
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/api/v1/products
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/management/login
```

Record, in the release log:

- `buildId`, `gitSha`, `buildNumber` and version from `/api/v1/version`.
  **This is the only place the live `buildId` is recorded** — the repository does not hold
  Build 749's id, so the rollback target is only provable from this reading plus `.next.old`.
- `database: "ok"` and the `uptime` value.
- The baseline is **not** verified until these match Build 749 / `6629264`. Any difference
  means production moved since this runbook was written: stop and re-baseline.

Database baseline, through an SSH forward and the host env file (see
`docs/deploy-hostatom-manual.md` §Step 5b):

```bash
ssh -N -L 3307:localhost:3306 nongka@thsv93.hostatom.com   # keep open
DATABASE_URL='mysql://nongka_nongkati_nongkatistore:<pass>@127.0.0.1:3307/nongka_nongkati_nongkatistore' \
  npx prisma migrate status
```

Expected: 4 migrations applied, none pending, `Database schema is up to date!`. Record the
counts:

```sql
SELECT COUNT(*) AS ledger_rows, SUM(amountThb) AS ledger_total FROM `TopUpLog`;
SELECT COUNT(*) FROM `Customer`;
SELECT COUNT(*) FROM `AuditLog`;
SELECT COUNT(*) FROM `Order` WHERE status IN ('pending_payment','pending_manual_fulfilment');
```

## Step 3 — Secure database and application backups

1. **Database dump, on the host, with the documented script:**

   ```bash
   BACKUP_ENV_FILE=/var/backups/nong-kati/.env /bin/sh /httpdocs/scripts/backup-mariadb.sh
   ```

   It writes `/var/backups/nong-kati/nong_kati-<stamp>.sql.gz` plus a `.sha256` sidecar,
   refuses to publish a dump that fails `gzip -t`, and prunes only after success.

2. **Full account snapshot:** Plesk → Backup Manager → *Back up* for the subscription,
   scope **Files of domains + Database + DNS + SSL**, label it
   `Pre-Admin3.0-<BUILD_ID>`. Wait for Plesk to mark it valid. This is the only artifact
   that contains the database **and** `httpdocs/storage/media` (product images, private
   slips).

3. **Application rollback target.** Preserve the current build's source and bundle:

   ```bash
   git branch -f deploy-rollback 6629264
   git push origin deploy-rollback --force
   ```

   Do this **before** publishing any new artifact branch. The host's `.next.old` is a second
   copy and is created by this deploy's swap, but it is one on-disk copy only. Note that the
   `.next.old` that exists *today* may hold the broken `next dev` tree from the 2026-11-22
   incident — it is not a rollback source until this deploy replaces it.

4. Record in the release log: dump file name, byte size, SHA-256, Plesk backup label and
   time, and the `deploy-rollback` commit.

## Step 4 — Backup integrity verification

```bash
# on the host or a copy of the dump
sha256sum -c /var/backups/nong-kati/nong_kati-<stamp>.sql.gz.sha256
gzip -t /var/backups/nong-kati/nong_kati-<stamp>.sql.gz && echo gzip-ok
```

Then prove the dump actually restores, into a **scratch** schema, never production:

```bash
# workstation, through the tunnel, with the dump copied down
node scripts/restore-drill.mjs --dump=<local copy> --url='mysql://root:<scratch-pass>@127.0.0.1:3307/nk_restore_drill_admin3'
```

`restore-drill.mjs` refuses a scratch name equal to production and writes a verification
JSON. Gate: table count and per-table row counts match the source, and the ledger total
matches step 2.

Do not proceed on a checksum mismatch, a failed `gzip -t`, or a restore mismatch. A backup
nobody has restored is not a backup.

## Step 5 — Migration execution and verification

Run it **once**, from the Plesk Node.js console on the host (the only shell there with
Node 20 on PATH), using the host env file that holds both URLs:

```bash
explore next -- node --env-file=/var/www/vhosts/nongkatistore.com/httpdocs/tmp/nk6/gate.env /var/www/vhosts/nongkatistore.com/httpdocs/node_modules/prisma/build/index.js migrate deploy --schema=/var/www/vhosts/nongkatistore.com/httpdocs/prisma/schema.prisma
```

(`scripts/make-gate-env.sh` creates that file for the workstation; copy it to
`httpdocs/tmp/nk6/gate.env` with mode 0600 as in `docs/deploy-hostatom-manual.md`, rewriting
the host to `localhost:3306`.)

Gate, immediately after:

- output names exactly one migration, `20261212090000_wallet_adjustment_idempotency`;
- `migrate status` says up to date;
- the five verification queries in
  `docs/admin-3/phase-08-production-migration.md` §6 return the expected values;
- ledger row count and total equal step 2, and `keyed_rows = 0`.

If it fails, **do not deploy the application**. Follow §8 of the migration document.

## Step 6 — Application deployment

The artifact is already built and checksummed (Task 3). Publish it unchanged:

```bash
SKIP_BUILD=1 bash scripts/deploy-artifact.sh
```

This packs and force-pushes `deploy-artifact`, then prints the pinned one-liner containing
the artifact commit, the `BUILD_ID` and the `GIT_SHA`. Then, in Plesk:

1. Websites & Domains → Scheduled Tasks → the deploy task → **Run Now**, do not save.
2. The command must name the **artifact commit** printed in the previous step. If the stored
   command names a different commit or build id, stop and write the new one — do not run it.
3. Read `httpdocs/extract-check.txt`: line 1 must equal the `BUILD_ID`, line 2 the
   `GIT_SHA`. No file means the task refused before the swap and the old build is still
   live.

If `package-lock.json` changed (it does not for this candidate), run `npm ci --omit=dev`
from the Node.js panel first.

## Step 7 — Runtime restart

1. Node.js panel: confirm the `INFISICAL_CLIENT_ID` prefix still matches
   `docs/hostatom-live.md` §3. A difference means the panel env changed; stop and reconcile.
2. **prisma generate** — required, because `prisma/schema.prisma` changed:
   Node.js → Run Node.js commands → `npm run postinstall`.
3. Node.js → **Restart App**.
4. If the build does not change, use the console kill fallback from
   `docs/deploy-hostatom-manual.md` §Step 4.

## Step 8 — Post-deployment health checks

```bash
curl -s https://nongkatistore.com/api/v1/version    # must report this artifact's buildId + gitSha
curl -s https://nongkatistore.com/api/v1/health     # healthy, database ok, uptime a few seconds
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/api/v1/products   # 200
curl -s https://nongkatistore.com/ | grep -c turbopack                              # 0
```

Then the 22-check gate against the live site and the database:

```bash
bash scripts/make-gate-env.sh        # hidden prompt → tmp/nk6/gate.env
TARGET_DATABASE_URL=... SITE_URL=https://nongkatistore.com \
  node scripts/postswitch-check.mjs --base=https://nongkatistore.com --max-uptime=600
```

Gate: `RESULT: 22/22 checks passed`. A failing check names itself; treat the release as
**live but not certified** until it passes.

## Step 9 — Authenticated administrator smoke tests

With a real owner account on the live site (`/management/login`, password + TOTP):

1. The shell paints only after the role is verified; the rail shows all eight workspaces.
2. Each workspace opens: ภาพรวม, คำสั่งซื้อ, สินค้าและคลัง, การเงิน, ลูกค้า, การตลาด,
   จัดการหน้าร้าน, ตั้งค่า.
3. Deep links work: `settings?tab=payment`, `orders?queue=blocked`,
   `inventory?low=1`.
4. Open one customer drawer: ledger, balance and history load.
5. Edit one product title, save, reload — the value persists. Restore it.
6. Confirm a restricted account (for example the finance-viewer role) is refused on a
   credit adjustment with `403`.

## Step 10 — Financial and fulfilment safety checks

1. **Credit adjustment idempotency, live.** On a named internal test customer, make one
   small credit (for example ฿1) with a reason, and confirm. Then press confirm again
   without changing anything, or reload and retry the same submission.
   - Expected: one ledger row, one audit row, one balance change, second answer says
     already recorded.
   - Record: key, amount, balance before/after, ledger id, audit id.
   - Then reverse it with a negative adjustment so the customer's balance returns to its
     recorded starting value.
2. **Suspension is lifted only after this check passes.** Until then, no other credit
   adjustment is allowed.
3. **No double money rows:** `SELECT COUNT(*) FROM TopUpLog WHERE idempotencyKey IS NOT NULL`
   equals the number of confirmed submissions made in this step.
4. **Automatic wallet credit stays OFF:** the money settings read `autoTopupEnabled` false;
   the manual-transfer top-up button is not offered to customers.
5. **PIX-I05 stays OFF:** no delivery-template control appears in the stock add dialog.
6. **One real low-value order end to end** (established procedure, ฿9): pay by manual
   transfer to the recorded account, upload the real slip, expect verified → order
   completed → codes delivered. A `500 FULFILMENT_FAILED` must park the order as
   `pending_manual_fulfilment`, never lose it.
7. Spot-check one wallet debit and one refund against the order total; satang-exact.
8. Finance page: incoming cash, wallet-funded sales, admin-granted credit and refund credit
   are listed separately and reconcile to the ledger.

## Step 11 — Customer storefront regression checks

- `/`, `/search`, one category, one product page: 200 and rendered.
- `/api/v1/products` count equals the active catalogue count.
- One product image serves `200 image/…` from disk.
- Cart → checkout → order confirmation renders; an order lookup by number works.
- Admin deep link from an order to inventory still carries `variant`, `order` and `need`.
- Phone width spot check: no horizontal overflow on the homepage and one admin page.
- No `turbopack` string in any served HTML.

## Step 12 — Rollback decision criteria

Roll back if, after a confirmed restart:

1. `/api/v1/version` does not report the deployed artifact, or keeps reporting the previous
   build.
2. `/api/v1/health` is not `healthy` with `database: ok`, or `uptime` keeps resetting.
3. Any 5xx on `/`, `/api/v1/products`, checkout, payment confirmation or the admin order
   list.
4. Order creation or payment confirmation fails, or a duplicate settlement is observed.
5. Admin sign-in or role enforcement breaks.
6. A credit adjustment applies twice, or a replay moves money.
7. The rendered HTML contains `turbopack`.
8. The gate fails on `database`, `migration`, `catalogue` or `admin login` and the cause is
   not found within 15 minutes.

Cosmetic defects, copy changes and a single tile are **not** rollback triggers; fix forward.

---

## Rollback

**Target:** the production application as it was before this release — Build 749 /
`6629264` — preserved in step 3 as the `deploy-rollback` branch, plus the `.next.old`
created by the swap, plus the Plesk snapshot.

### Rules

1. **Do not drop `TopUpLog.idempotencyKey`, `idempotencyFingerprint` or
   `TopUpLog_idempotencyKey_key`.** They are additive and nullable; the previous build
   ignores them and keeps inserting `NULL`. Dropping them destroys the only record of which
   adjustment was a retry, and is a separate destructive decision that needs its own
   authorization.
2. **Suspend administrator credit adjustments for the whole rollback window.** The previous
   build has no idempotency protection: a duplicate submission or a lost-response retry can
   credit twice. This is mandatory.
3. **Do not restore an older database snapshot as a routine application rollback.** The
   application and the schema are independent here. A snapshot restore loses every order,
   payment and delivery recorded since it was taken.
4. Keep the new columns populated. Do not blank keys to "tidy up".

### Application rollback (5–10 minutes)

1. Freeze admin writes and suspend credit adjustments.
2. Publish the preserved bundle (or re-point the deploy task at the `deploy-rollback`
   artifact commit) and run it with **its own** `BUILD_ID` and `GIT_SHA` literals.
3. `npm run postinstall` is **not** needed for the old build against the migrated schema;
   run it only if that build's schema differs.
4. Restart App.
5. Verify: `/api/v1/version` reports the restored build, `/api/v1/health` is healthy with a
   fresh uptime, `/api/v1/products` 200, admin login works, the newest order is still
   present.

### Database recovery (only for data loss or corruption)

Needs the owner's explicit approval and a longer window. Restore the pre-deploy dump from
step 3 into the live schema, or the Plesk snapshot for files + database together. Expect
15–40 minutes for the dump, 30–90 minutes for a full snapshot. Enumerate and reconcile
everything written after the dump first:

```sql
SELECT id, orderNumber, createdAt FROM `Order` WHERE createdAt > '<dump time>';
SELECT id, amountThb, createdAt FROM `TopUpLog` WHERE createdAt > '<dump time>';
SELECT id, createdAt FROM `PaymentAttempt` WHERE createdAt > '<dump time>';
SELECT id, createdAt FROM `Refund` WHERE createdAt > '<dump time>';
```

A rollback that silently drops a paid order is the failure this step exists to prevent.

### After any rollback

- Keep credit adjustments suspended until an idempotent build is live again, or until the
  owner accepts the risk in writing.
- Do not delete `TopUpLog` key rows.
- Record the incident, the timeline and the writes made during the failed window.
