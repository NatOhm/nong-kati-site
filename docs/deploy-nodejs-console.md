# Deploying through the Plesk Node.js console

The path that shipped **#672** (2026-11-30) and **#674** (2026-12-02). It replaces the scheduled-task
route for normal releases: task **250** is obsolete (its guard is pinned to a foreign build, it has no
migration or `prisma generate` step, and it rejects every current release). Nothing here needs SSH.

> Referenced by `deploy-hostatom-manual.md` and `review/release-2.0-payment-gate.md`. The manual's
> Step 0–5 remain the explanation of what a deploy *is*; this file is the console-only, copy-paste
> sequence.

## What the console is, and is not

Plesk → **Node.js** → **Run Node.js commands** runs `npm <your input>` with the working directory at
`/var/www/vhosts/nongkatistore.com/httpdocs`.

- The input is **not a shell**. Every quote is stripped, so `node -e '…'` and `node -p '…'` die as
  `sh: 1: Syntax error: "(" unexpected`. Quoteless commands work.
- It **does not inherit the panel environment**. `DATABASE_URL` and every `NK_*` secret must arrive
  through `--env-file` (the console also has no `env` prefix, because it prepends `npm`).
- It runs as the vhost user inside `httpdocs`; `tmp/`, `.next/` and `prisma/` are writable.
- The only shell with **Node 20** on PATH is `npm explore next -- <cmd>` (its cwd lands in
  `node_modules/next`). Use it for anything that is not a package script.
- `npm run …` echoes the whole command line back into the console log — click **Clear** afterwards if
  the line carried a path that hints at a secret.

## Prerequisites (fail closed, check before you start)

1. The artifact is published and its stamps are known: `BUILD_ID`, `GIT_SHA`, `BUILD_NUMBER`.
   Never deploy "the latest": the URL names a commit and the guards compare by value.
2. `node_modules` on the server already matches the release (Prisma engine + SWC are Linux-native and
   are **not** in the bundle). Only `prisma generate` is run per deploy.
3. Migrations: `prisma migrate status` must report **no pending** migrations, or the release notes must
   name exactly the migrations it adds. A release that adds none must leave the state untouched.
4. `INFISICAL_*` (5 rows) and `VERCEL_GIT_COMMIT_REF=master` are present in the panel environment.
   **There is no `.env` on the server** — a deploy that drops those rows cannot boot.
5. A Plesk Backup Manager snapshot (files + database) exists and is younger than the last content
   change, and the previous build's `.next` has been copied aside (see "Rollback" in
   `deploy-hostatom-manual.md`).

## Sequence

```bash
# 1 — migrations first, but only the ones the release declares (usually: none)
npm explore next -- node --env-file=/var/www/vhosts/nongkatistore.com/httpdocs/tmp/nk6/gate.env \
  /var/www/vhosts/nongkatistore.com/httpdocs/node_modules/prisma/build/index.js migrate status \
  --schema=/var/www/vhosts/nongkatistore.com/httpdocs/prisma/schema.prisma
# expect: "Database schema is up to date!"

# 2 — regenerate the client for the schema (bundle excludes node_modules)
npm run postinstall

# 3 — fetch + stage the bundle into .next-stage, verify both stamps by value, then swap
npm explore next -- node /var/www/vhosts/nongkatistore.com/httpdocs/tmp/deploy-run.mjs
```

`deploy-run.mjs` is the same staged swap the scheduled task performs (see
`deploy-hostatom-manual.md` §"The nightly task"): download with a timeout → `grep -Fxq` on
`BUILD_ID` and `GIT_SHA` → `rm -rf .next.old` → `mv .next .next.old` → `mv .next-stage .next` →
copy the non-`.next` files → write `extract-check.txt` → `touch tmp/restart.txt`. It deliberately does
**not** run `next build` on the server.

## Smoke, immediately

```bash
# from any workstation
curl -s https://nongkatistore.com/api/v1/version
# {"buildId":"<the one you published>","version":"…","buildNumber":<n>,"gitSha":"<the 40-hex>"}

curl -s https://nongkatistore.com/api/v1/health     # status healthy, database ok, uptime a few seconds
curl -s https://nongkatistore.com/api/v1/products | head -c 200   # 200, JSON
curl -s -o /dev/null -w '%{http_code}\n' https://nongkatistore.com/.next/BUILD_ID   # 403
```

Then click through the back office once: log in (2FA), open `/management/orders` and
`/management/inventory`, and confirm any release-specific screen named in the notes.

## Failure handling

- Stamps do not match, download truncated, or `BUILD_ID` still the previous one after the restart →
  the swap did not happen; `.next` is untouched. Re-run step 3, do not hand-edit `.next`.
- Health says `database: error` while the migration ran clean → the process is holding an old secret:
  re-save the panel environment (which re-execs Passenger) or `touch tmp/restart.txt`. Do not touch the
  database.
- Migration failed halfway → restore the pre-deploy database dump (`docs/db-backup-restore.md`) and put
  the previous `.next` back. A migration is the one step a `.next` rollback cannot undo.
