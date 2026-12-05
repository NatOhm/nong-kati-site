# Rollback to the live build 674 (`4f3a64d`) — verified procedure

Prepared 2026-12-05. **No restore was executed.** Nothing here changes production; it is the
procedure to follow if a release has to be undone, and the evidence that the pieces exist.

`.next.old` is **not** the plan. It is a single on-disk copy that lives on the same disk as the
release being rolled back: it is lost to a failed swap, a disk problem, or a second deploy, and it
carries no integrity record. The plan below starts from an artifact with a SHA-256.

## 0. What production is right now (verified read-only, 2026-12-05)

| Fact | Value |
| --- | --- |
| `buildNumber` | **674** |
| `gitSha` | `4f3a64ddda3a4977f53fa8cf8eeb3b388300b53f` |
| `buildId` | `STc27Tyvs1JrgGJMN1RGN` |
| Version | 1.2.6 |
| Health | `healthy`, `database: ok` |
| Migrations applied | 3 (none pending) |

`gitRef` reports `master` because Plesk sets `VERCEL_GIT_COMMIT_REF=master`; it is not provenance.

---

## 1. Application artifact recovery

### 1a. Verified recovery artifact (built and booted for this report)

| Item | Value |
| --- | --- |
| File | `security-workstream/artifact-backups/nk674-recovery.tar.gz` |
| Size | 16,380,581 bytes |
| SHA-256 | `59ae8f297dc162b0d5adaae856e7cddc5e8b510282f170a61a8427a102d1de2c` (sidecar `.sha256`) |
| Built from | `4f3a64d` (the live commit), `NEXT_PUBLIC_SITE_URL=https://nongkatistore.com` |
| Stamps inside | `BUILD_ID` `i-OKUIq0DSiPYR9toxZ8S` · `GIT_SHA` `4f3a64d…` · `BUILD_NUMBER` `674` |
| Contents | `.next` (without `cache`), `public`, `prisma`, `package.json`, `package-lock.json`, `next.config.js`, `server.js`, `server-bootstrap.js`, `.htaccess` — no `.env*`, no `node_modules` |

Verified by extracting the tar, booting it with **no** source tree around and the preview database:

```
GET /api/v1/version  → {"buildId":"i-OKUIq0DSiPYR9toxZ8S","version":"1.2.6","buildNumber":674,
                        "gitSha":"4f3a64ddda3a4977f53fa8cf8eeb3b388300b53f"}
GET /api/v1/health   → {"status":"healthy","checks":{"database":"ok", …}}
GET /                  → 200
GET /api/v1/products   → 200
GET /.next/BUILD_ID    → 404
```

**Read this before relying on it:** `BUILD_ID` is generated per build, so this artifact's id
(`i-OKU…`) is **not** the deployed one (`STc27…`). The *code* is identical (`GIT_SHA`, build
number, dependency tree), but it is a rebuild, not a byte copy of what the host serves. That is
the honest limit of what can be reproduced from this workstation: the published artifact URL is
per-release (`raw.githubusercontent.com/NatOhm/nong-kati-site/<ref>/deploy-bundle.tar.gz`) and the
ref for 674 is not recorded anywhere in the repository — `master` returns 404.

To deploy it: publish the tar under its own ref, point the console step at it, and let the guard
compare **its** stamps (`i-OKUIq0DSiPYR9toxZ8S` / `4f3a64d…`). Never edit the stamps to match the
old ones.

### 1b. Older preserved artifact — fallback only

`rollback-JBpY7G0ckMlV7w0pMDgXV-d13f839.tar.gz` (14,351,076 B, SHA-256
`d70f23875ffa61e267aa105733b395eac629bfc4d7674037d275bf130c9a23cc`, BUILD_ID `JBpY7G0ckMlV7w0pMDgXV`,
`e6d41cb`, **#576**, 2026-11-24). It **predates** the manual-payment bank-reference fix, so using it
re-opens the duplicate-settlement hole. Use only if 674 cannot be restored.

### 1c. If the host still holds the previous build

`httpdocs/.next.old` (created by the swap) plus `httpdocs/extract-check.txt` (which records the
stamps that were installed). Treat it as a *third* copy, verify it first:

```bash
# from the Plesk Node.js console
cat /var/www/vhosts/nongkatistore.com/httpdocs/.next.old/BUILD_ID
cat /var/www/vhosts/nongkatistore.com/httpdocs/.next.old/GIT_SHA
```

If they read `STc27Tyvs1JrgGJMN1RGN` / `4f3a64d…`, that copy is the closest thing to a byte copy
of production.

---

## 2. Database backup and restore

- **Backups:** nightly `scripts/backup-mariadb.sh` via a Plesk scheduled task writes
  `mariadb-dump --single-transaction --hex-blob --routines --triggers` → `gzip` + `.sha256`, with
  count/age pruning; Plesk Backup Manager takes a full snapshot (files + database).
- **Restore target:** an **empty** schema, or the live one only after a fresh pre-restore dump.
  `gunzip -c <dump>.sql.gz | mariadb -h 127.0.0.1 -u <user> -p <db>`.
- **Verify with counts, not trust:** `node scripts/db-report.mjs --url=mysql://…` (39 tables with
  exact counts). Rehearse with `node scripts/restore-drill.mjs --dump=… --url=…`, which refuses a
  scratch name equal to production and writes `db-backups/restore-drill-<stamp>.verify.json`.
- **Rollback of this release needs no database step:** the candidate adds no migration and 674 is
  a strict ancestor of it, so the schema 674 expects is the schema it left behind.
- The dump holds `GiftCode.codeEncrypted` ciphertext, nonce, key version and hash as stored —
  nothing decrypted. **Losing `NK_GIFT_CODE_ENCRYPTION_KEY` makes every stored code unreadable**;
  it lives in Infisical, not in the dump.

## 3. Uploaded assets and persistent storage

- Product images, customer slip images and any admin upload live on disk under `NK_MEDIA_DIR`
  (`/httpdocs/storage/media`), **not** in the database. A database-only restore brings back rows
  whose images 404.
- Slips live under `NK_SLIP_DIR` (`<NK_MEDIA_DIR>/private/slips`) and are never web-served.
- The database dump does **not** contain them. **Plesk Backup Manager (files + database) is the
  only artifact that covers both.** Restoring media from a filesystem copy without the database
  is equally wrong — take them from the same snapshot.
- Before any restore, note which of the two sources (Plesk snapshot vs. nightly dump) is being
  used; never mix a files-level media restore with an older database dump.

## 4. Environment configuration recovery (without exposing secrets)

Nothing about a rollback changes the environment. If the panel was edited:

- Plain rows (Plesk → Node.js → **Environment**): 5 × `INFISICAL_*` and
  `VERCEL_GIT_COMMIT_REF=master`. Read the **key names** only. A bulk paste replaces the whole
  table — append, never replace.
- Secrets (Plesk → Node.js → **Secrets**): `DATABASE_URL`, `DATABASE_DIRECT_URL`. Use each row's
  **Replace**; a row-level edit in the Environment table changes nothing at runtime.
- `server.js` pulls the rest from Infisical at boot through identity `hostatom-prod`, caches the
  last good set in `tmp/infisical-cache.json` (0600, ≤ 24 h) and **refuses to boot** without
  `DATABASE_URL` and `NK_JWT_SECRET`. Recovery is therefore "restore the rows that were there",
  not "paste the values again" — and no value should ever be read out to verify it.
- The only proof of a correct environment is behaviour: `/api/v1/health` → `healthy` +
  `database: ok`, and `/api/v1/products` → 200.

## 5. Restart and health check

```bash
# console or File Manager: touch the Passenger restart marker
cd /var/www/vhosts/nongkatistore.com/httpdocs && touch tmp/restart.txt
```

or Plesk → Node.js → **Restart App**. Then, from any machine:

```bash
curl -s https://nongkatistore.com/api/v1/version   # 674 / 4f3a64d… / STc27… (or the artifact you deployed)
curl -s https://nongkatistore.com/api/v1/health    # healthy, database ok, uptime a few seconds
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/api/v1/products   # 200
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/.next/BUILD_ID   # 403/404
curl -s https://nongkatistore.com/ | grep -c turbopack                              # 0
```

A restart that does not move `uptime` did not restart the process; a health that says
`database: error` while the database itself is fine means the process is holding a stale secret
(replace the secret, do not touch the database).

## 6. Rollback triggers

Roll back if any of these is true after a release:

1. `/api/v1/version` does not report the build you just published (or keeps reporting the previous
   one) after a confirmed restart.
2. `/api/v1/health` is not `healthy` / `database: ok`, or `uptime` keeps resetting in a loop.
3. A 5xx appears on `/`, `/api/v1/products`, checkout, or the admin order list.
4. Order creation or payment confirmation fails (the money path is the only truly irreversible one).
5. Admin sign-in or role scoping breaks — the shop cannot be operated.
6. The rendered HTML contains `turbopack` (a dev build reached production).
7. Anything the release notes call a regression.

Cosmetic issues, a single category tile, or a copy change are **not** rollback triggers; fix forward.

## 7. Estimated operational downtime

| Step | Downtime | Notes |
| --- | --- | --- |
| App artifact swap (`.next` replace + restart) | **1–3 min** | Passenger re-execs; the site 502s only while the tree is being replaced |
| Artifact re-download + stamp verification | +1–2 min | `curl --max-time 180`; a refused bundle leaves the live tree untouched |
| Database restore from the nightly dump | **15–40 min** | Depends on dump size and disk; the shop should stay in maintenance mode |
| Plesk full snapshot restore (files + DB) | **30–90 min** | Owner/Plesk operation, not a console step; host-level, may need support |
| Media (images/slips) from the same snapshot | included above | Never restored separately from the database |

Plan for a **maintenance window of at least 30 min** for any rollback that touches the database;
the app-only rollback fits in a 5 min window.

## 8. Verification after rollback

1. `version` = the restored build, `health` healthy with a low uptime.
2. `/`, `/search`, one category, one product page: 200 and rendered (not an error boundary).
3. Admin sign-in with 2FA works; `/management/orders` lists orders; the newest pre-rollback order
   is still there (**the database is not rolled back with the app** — confirm no order was lost).
4. One pre-existing order's confirmation link still resolves.
5. If the database was restored: `scripts/db-report.mjs` counts match the snapshot, and the newest
   order number matches what the shop had before the incident.
6. Remove `httpdocs/extract-check.txt` when done (it names the build, not secrets).

## 9. Steps that need the owner (production access)

Everything below requires the Plesk panel, the host filesystem or Infisical — none of it can be
done from a workstation:

- Reading `.next.old` / `extract-check.txt` on the host (section 1c).
- Publishing the recovery tar under a ref the host can fetch (section 1a).
- Any database restore, dump listing or restore drill against the host.
- Plesk Backup Manager snapshot/restore and the media directory.
- Plesk Environment/Secrets rows and the Infisical project.
- The `tmp/restart.txt` touch and the Node.js console commands.

## 10. What this report did not do

- No bundle was uploaded, no file on the host was read, no database was restored, no restart was
  requested.
- The recovery artifact is a **rebuild of the live commit**, verified to boot and serve. It is not
  proven byte-identical to what the host is running, and no Plesk snapshot was listed or
  downloaded.
