# UAT-01 — Staging Readiness, Environment Proposal and Acceptance Preparation

**Status:** investigation + planning complete. **Nothing deployed, pushed, or changed on production.**
**Author:** Buffy (agent). **Date:** 2026-11-29.
**Baseline commit:** `0b0039e` on `redesign/nong-kati-2.0` (PIX-I05 acceptance corrections), plus this document's commit.

---

## 1. What this document decides

The client approved the PIX-I05 visual direction and asked for hands-on testing. This document:

1. records what is already proven (UAT-01 evidence),
2. proposes one concrete staging architecture on the existing Hostatom/Plesk server,
3. states what staging **cannot** do without a code change or a new credential,
4. lists the blockers that need a human (panel access, DNS, GitHub push),
5. gives the exact deployment, migration and rollback procedure, and
6. gives the UAT-03 fixture procedure so the client can start testing the day the URL exists.

Everything here is executable by one operator in one sitting **once the blockers in §9 are cleared**.

---

## 2. PIX-I05 acceptance — evidence already in hand

| Gate | Command | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | 0 errors |
| Lint | `npm run lint` | 0 problems |
| Unit/integration | `npm test` | 1681 passed / 5 skipped (167 files) |
| DT DB suite (real MariaDB) | `tests/db/delivery-template.test.ts` | 16/16 |
| Quick-add + page + guard | `tests/delivery-template-quick-add.test.tsx`, `-templates-page`, draft guard | 16/16, 4/4, pass |
| Fresh-DB migrations | `prisma migrate deploy` on an empty schema | 3/3 applied |
| Browser regression on a **production build** | `playwright test` (258 specs) | 258 passed / 10 skipped / 0 failed (11.7 min) |
| Secret scan (index tree + all history) | `npm run secret:scan` | **clean** — 706 commits, no leaks (§3) |

14 acceptance screenshots exist in `tmp/captures/ac-*.png` (templates list, editor light/dark + heading warning, archive confirm light/dark, Quick-Add formatted preview desktop/mobile light/dark, draft-guard panel desktop/mobile).

**Findings resolved in this pass:** the secret gate was **red** — `generic-api-key` matched `fld_…` delivery-template field identifiers used in `tests/delivery-template.test.ts` fixtures (21 findings across tree + history). Fixed by a value-scoped allowlist in `.gitleaks.toml` (`fld_[a-z0-9]{12}`), not by a path allowlist, so a real key pasted into any test still fails the gate. Re-run: clean.

**Not run, and must not be reported as passing:** the 22-check post-switch certification (needs `TARGET_DATABASE_URL` + `NK_JWT_SECRET` on the host) and any real-provider verdict (Slip2Go/Opn).

---

## 3. Repository security review (outgoing commit history)

| Check | Result |
| --- | --- |
| `.env*` / key material ever committed (all refs) | **none.** `git log --all --diff-filter=A --name-only` returns only `.env.example`, the scan scripts, and rotation docs |
| Tracked `.env` files today | `.env.example` only |
| Working tree secret scan | clean (`gitleaks` on the index tree) |
| History scan (706 commits) | clean after the `fld_` allowlist fix |
| Known production incidents (prod MySQL URL, Resend key, Slip2Go key) | leaked through **chat and terminal output**, never through git — stated in `.gitleaks.toml`'s own header and consistent with the history scan |
| `prod.env`, `*.env.dump`, `deploy-env-*.txt`, `tmp/`, `/storage/` | gitignored, and explicitly named in `.gitignore` because the repo is **public** |

**Consequence for staging:** because the repository is public, no staging credential may ever be committed — including the staging DB URL, the staging `NK_JWT_SECRET`, and the `htpasswd` file used for client access. All of them live in Plesk Secrets (or the staging Infisical project), never in the repo and never in this document.

---

## 4. Current hosting architecture (as inspected)

```
147.50.254.11 (thsv93.hostatom.com)
└── Plesk  ·  domain id 1036  ·  product 74879  ·  SSH user: nongka
    └── vhost nongkatistore.com
        ├── docroot  /var/www/vhosts/nongkatistore.com/httpdocs
        ├── Node 20.20.2 via Passenger (Plesk Node.js extension)
        │   └── server.js → Infisical bootstrap → next start (PORT from panel)
        ├── .next/  (live build)   .next.old/ (on-disk rollback)
        ├── storage/media/ , storage/private/slips/  (NK_MEDIA_DIR / NK_SLIP_DIR)
        └── MariaDB  nongka_nongkati_nongkatistore  (user @localhost only)

Release flow: local build → deploy-bundle.tar.gz → GitHub branch `deploy-artifact`
              → raw.githubusercontent.com/NatOhm/nong-kati-site/<sha>/deploy-bundle.tar.gz
              → Plesk scheduled task (pinned SHA) → extract-check → swap .next → restart
```

Two facts drive the whole staging design:

1. **The artifact branch is a production channel.** `deploy-artifact` is read by the production scheduled task **and** by the nightly drift check (`cmp` against `.next/GIT_SHA`), and `.github/workflows/postswitch-gate.yml` watches it by name. Staging must therefore publish to a **different branch** (`deploy-staging`) with its **own** Plesk task. Reusing `deploy-artifact` would make production's nightly check report `MISMATCH` and would put a staging build one mistaken task-run away from the production docroot.
2. **`NEXT_PUBLIC_SITE_URL` is baked at build time** and production *throws* without it. Staging cannot reuse the production bundle: links in order emails, canonicals and `sitemap.xml` would point at `nongkatistore.com`. Staging needs its own build with `NEXT_PUBLIC_SITE_URL=https://staging.nongkatistore.com`.

---

## 5. Proposed staging architecture

**One new subdomain vhost on the same server**, not a subdirectory of the production vhost and not a second machine.

Why a separate vhost: Plesk gives each vhost its own docroot, its own system user, its own Node app + env, its own TLS certificate and its own nginx directives. A subdirectory would share all of them — one `.env`, one `storage/`, one `.next`, and a media path that can be mis-set in a single place.

```
staging.nongkatistore.com  (A → 147.50.254.11, own Plesk vhost, own Let's Encrypt cert)
├── docroot  /var/www/vhosts/staging.nongkatistore.com/httpdocs   (own system user)
├── Node 20 app, server.js, PORT assigned by Plesk (must differ from production's)
├── .next/ + .next.old/        independent build channel (deploy-staging)
├── storage/                   NK_MEDIA_DIR default → per-vhost by construction
├── MariaDB  nongka_staging  +  user nongka_stg@localhost (own password, no prod grants)
├── Plesk Secrets: staging-only values (production identity never copied)
└── nginx directives: X-Robots-Tag: noindex + HTTP Basic auth for client access
```

### Isolation matrix

| Resource | Production | Staging | Isolated by |
| --- | --- | --- | --- |
| Domain/vhost | `nongkatistore.com` | `staging.nongkatistore.com` | separate Plesk vhost |
| Docroot + OS user | `…/nongkatistore.com/httpdocs` | `…/staging.nongkatistore.com/httpdocs` | Plesk |
| Node process | Passenger app #1 | Passenger app #2, own `PORT` | Plesk |
| Build | `deploy-artifact` + task 250 | `deploy-staging` + new task | branch + task pinning |
| Database | `nongka_nongkati_nongkatistore` | `nongka_staging` | separate schema + user |
| Media | `httpdocs/storage` | `httpdocs/storage` of *its own* docroot | `NK_MEDIA_DIR` default is `<cwd>/storage/media` |
| Secrets | prod Infisical project | staging Infisical project **or** plain Plesk Secrets | separate identity |
| TLS | LE cert for apex/www | LE cert for the subdomain | Plesk |
| Indexing | allowed | `X-Robots-Tag: noindex` + Basic auth | nginx directives |

**Not isolated:** CPU, RAM, disk, the MariaDB *server* and the Plesk control panel are shared. That is acceptable for UAT (one client, a handful of testers) but must be measured, not assumed — see §9.

---

## 6. Staging configuration matrix

Environment is the only switch the code has; there are no staging code paths. Values below are what the staging app must see.

| Variable | Staging value | Why |
| --- | --- | --- |
| `DATABASE_URL` / `DATABASE_DIRECT_URL` | `mysql://nongka_stg:…@localhost:3306/nongka_staging` | own DB, `@localhost`-only user |
| `NK_JWT_SECRET` | fresh random (≠ prod) | sessions must not cross environments |
| `NK_ORDER_SECRET`, `NK_TICKET_SECRET`, `NK_INTERNAL_TOKEN`, `NK_SLIP_TOKEN_SECRET` | fresh random | same reason; no prod token may authenticate on staging |
| `NK_GIFT_CODE_ENCRYPTION_KEY`, `NK_GIFT_CODE_ACTIVE_KEY_VERSION` | staging key, version 1 | **required for seeding** — demo gift codes are encrypted with it; a different key decrypts to garbage at delivery |
| `NEXT_PUBLIC_SITE_URL` | `https://staging.nongkatistore.com` | **build-time**; customer links + canonicals |
| `VERCEL_GIT_COMMIT_REF` | build stamp (set by deploy script) | `/api/v1/version` shape |
| `NK_DELIVERY_TEMPLATES` | **unset until the client accepts** | flag off = 404 `FEATURE_DISABLED`, no template UI; the migration is additive so the schema can exist beforehand |
| `NK_MEDIA_DIR` / `NK_SLIP_DIR` | unset (defaults `./storage/media`, `./storage/media/private/slips`) or explicit | per-vhost docroot already isolates; set explicitly only if the docroot layout differs |
| `NK_RESEND_API_KEY`, `NK_RESEND_FROM_EMAIL` | **absent** | email is fail-closed: unconfigured = "no mail", never a fake success |
| `NK_DISCORD_WEBHOOK_URL` | **absent** | no ops notifications; the settings page simply reports `discordConfigured: false` |
| `NK_OMISE_API_BASE`, `NK_OMISE_SECRET_KEY`, `NK_OMISE_WEBHOOK_SECRET` | **absent** | no live gateway, no charge, no webhook acceptance |
| `NK_SLIP2GO_SECRET`, `NK_SLIP2GO_BASE`, `NK_SLIP_OK_*` | **absent** | slip auto-verification off → slips park for manual admin review instead of calling a paid provider |
| `NK_TWILIO_*` | **absent**; `NK_OTP_DEV_MODE=1` | no SMS spend; OTP codes go to the server console |
| `NK_GOOGLE_CLIENT_ID/SECRET`, `NK_FB_APP_ID/SECRET` | **absent** | no social sign-in on staging (its redirect URIs are not registered anyway) |
| `NK_PAYMENT_MOCK` | **ineffective** — see §7 | guarded by `NODE_ENV !== 'production'` |
| `NK_CSP_REPORT_ONLY`, `NK_CSP_UNSAFE_INLINE`, `NK_RATE_LIMIT_STRICT` | leave unset | match production behaviour |
| `INFISICAL_*` | staging project/env only | `server.js` injects Infisical secrets; a production identity here would inject production secrets |

Panel-provided variables win over Infisical (`server.js` step 1), so the **absence** list above is only true if the staging Infisical environment is also clean. Do not point staging at the production Infisical project or `INFISICAL_ENV=prod` with the production project id.

---

## 7. What staging can and cannot do without a code change

### Payments — the one real constraint

`src/lib/payment/omise.ts:57` and `:77` enable the simulator only when **`NODE_ENV !== 'production'`** *and* `NK_PAYMENT_MOCK === 'true'`. A staging vhost runs `next start` on a production build (`NODE_ENV=production`), so `NK_PAYMENT_MOCK` has no effect there — by design ("the production build fails closed on NK_PAYMENT_MOCK", `scripts/seed-smoke.mjs`).

Therefore, with **zero code changes**, staging supports exactly the manual-transfer flow:

1. checkout creates an order in `pending_payment`;
2. the payment page shows the `manual-transfer` SiteSetting, which the seed fills with `บัญชีทดสอบ UAT — ห้ามโอนเงินจริง` / `0000000000`;
3. the customer "uploads" a slip; with no `NK_SLIP2GO_SECRET` there is no provider call, so it parks for admin review;
4. the admin confirms (or rejects) manually in `/management/orders`, then delivers from stock.

Real money cannot move because (a) no gateway key exists, (b) no webhook secret exists, (c) the displayed account is a placeholder. **Testers must be told explicitly not to transfer money to any account shown on staging.**

*If the client needs the instant-QR simulation flow tested*, that is a small, staging-gated change (allow mock when an explicit `NK_PAYMENT_MOCK_STAGING=1` is set **and** the host is not the production hostname). It touches a payment guard, so it is deliberately **not** in this pass; it needs separate approval. Default recommendation: manual transfer is enough for UAT — it is the flow the client's staff actually operate.

### Everything else works unchanged

Email capture to the outbox (`configured: false` → nothing sent), order status transitions, slip review, stock/gift-code delivery, delivery templates (once the flag is on), management dashboard, customers, coupons, promotions, audit log.

---

## 8. Access restriction and no-indexing

Two layers, both nginx-level, so no product file mentions staging:

```nginx
# Plesk → Domains → staging.nongkatistore.com → Apache & nginx Settings →
# "Additional nginx directives"
add_header X-Robots-Tag "noindex, nofollow, noarchive" always;

auth_basic "Nong Kati UAT";
auth_basic_user_file /var/www/vhosts/staging.nongkatistore.com/.htpasswd-uat;
```

- `X-Robots-Tag` on every response is the reliable signal (robots.txt alone does **not** prevent indexing, and `src/app/robots.ts` deliberately keeps production semantics).
- Basic auth satisfies "restricted client access": one shared credential for the client's testers, rotated after acceptance. It also blocks automated crawlers outright.
- Generate the htpasswd with `openssl passwd -apr1` (Plesk's directory protection does not cover a Passenger-proxied app). Keep the file outside the docroot, `chmod 640`, owner = vhost system user.
- Verify after deploy: `curl -sI https://staging.nongkatistore.com/` shows `401` without credentials and `X-Robots-Tag: noindex…` with them; `curl -s https://staging.nongkatistore.com/robots.txt` returns the production rules but **that is not what stops indexing** — the header is.
- Optional hardening: an IP allowlist for the client's office range, added as `allow`/`deny` in the same block. Only if the client asks; Basic auth is enough for a private UAT.

---

## 9. Blockers and hosting requirements (need a human / panel)

| # | Requirement | Status | How to clear |
| --- | --- | --- | --- |
| B1 | Plesk panel access for: create subdomain, Node app, DB/user, LE cert, nginx directives, scheduled task | **available** — clientarea SSO → Plesk works (§9.1); every write still needs authorization | no human needed to *reach* the panel |
| B2 | `staging.nongkatistore.com` A record → 147.50.254.11 in the existing zone | **not done** (DNS change needs separate authorization) | Plesk DNS (created with the subdomain) or registrar, then LE issuance |
| B3 | Subdomain slot available on product 74879 | **likely yes** — `Add Subdomain` renders with no quota warning (§9.1); the plan's limit is only proven at submit | confirm at creation (the form refuses over-limit, it does not charge) |
| B4 | Resource headroom: ≥ 1.5 GB free RAM, ≥ 5 GB free disk, MariaDB max_connections ≥ 40, CPU load < 60 % at the time of testing | **disk confirmed** (8.4 GB free); RAM/CPU/max_connections **not exposed** by this panel | disk ✔; RAM is only observable during the first staging build |
| B5 | MariaDB: `nongka_staging` DB + `nongka_stg@localhost` user, no privileges on the production schema | **not created** | Plesk → Databases |
| B6 | Push access to publish the `deploy-staging` artifact branch on `NatOhm/nong-kati-site` | **not authorized** (push is out of scope) | explicit push authorization — or skip it entirely with the push-free host build in §9.1 (Plesk Git + NPM install + Run script) |
| B7 | Staging secret set (all values fresh, none copied from production) | **not created** | fill Plesk Secrets for the staging vhost per §6 |
| B8 | Client test account + credentials delivery channel (never in chat or repo) | **not created** | `npx tsx scripts/create-admin.ts` (§11), then hand over out-of-band |
| B9 | Sign-off that the accepted build is `0b0039e` (+ this commit) and that staging is built from it | pending | product owner confirms the branch/tag |

Notes:

- **`scripts/create-admin.ts` reads `.env.local` unconditionally** (`readFileSync('.env.local')`). On the server that file does not exist → `ENOENT`, so `touch .env.local` in the staging docroot first (it is gitignored and empty, harmless). Note the earlier "run it through the tunnel" plan is dead: SSH is disabled on the subscription (§9.1), and the DB user is `@localhost`.
- **Do not read secret values out of the Plesk Node.js panel.** Two credentials were burned that way earlier. Check presence/prefix only.

### 9.1 Access actually available (verified 2026-11-29, read-only)

**SSH: not available, and not a missing credential.** `~/.ssh/id_ed25519` exists (comment `natnithichai.s@gmail.com`) and its host key is already in `known_hosts` for both `thsv93.hostatom.com` and `147.50.254.11`, but `ssh nongka@thsv93.hostatom.com` answers `Permission denied (publickey,password)`: Plesk SSH access is not enabled for this subscription (the same note sits in `docs/secret-rotation-checklist.md`: *"SSH shell is disabled anyway"*). There is no `~/.ssh/plesk_ci`, so `scripts/lib/plesk-tunnel.mjs` and CI's post-switch gate key have nothing to use. No shell, no tunnel, no `free`/`df`/`mysql` probes from this workstation.

**Plesk panel: available through the documented SSO hop, no password needed.** `support.hostatom.com/clientarea.php` is signed in as `kanoknat`; `clientarea.php?action=productdetails&id=74879&dosinglesignon=1&success_redirect_url=%2Fsmb%2Fweb%2Fview` lands on `https://thsv93.hostatom.com:8443/smb/web/view` with a live session (minutes long — re-SSO rather than reloading).

| Fact | Value | Source in the panel |
| --- | --- | --- |
| Disk | 10 GB quota, **1.6 GB used, 8.4 GB free** (web 1.54 GB, DB 54.3 MB) | Statistics |
| Traffic | Unlimited, 7 GB/month used | Statistics |
| Database | one DB `nongka_nongkati_nongkatistore`, MariaDB `localhost:3306`, 39 tables, 49.6 MB, user `nongka_nongkati_nongkatistore`; **Add Database** offered | Databases |
| Node.js | extension present, **20.20.2**, npm, app type *Server-side (Next.js)*, docroot `/httpdocs`, app root `/httpdocs`, startup `server.js`, mode `production`, running; **NPM install** and **Run script** buttons available | Node.js extension (dom 1036) |
| TLS | SSL It! cert `Lets Encrypt nongkatistore.com` for apex + `www`, valid to **2026-12-29**, auto-renew; **no wildcard** (webmail listed separately as not secured) → the staging subdomain needs its own issuance | SSL/TLS |
| Scheduled tasks | 6 exist, task 250 among them, **Add Task** available; the deploy task is currently pinned to bundle `2e46b18e…` / BUILD_ID `fp2n-Pah6NM3H2H4p2fPW` / GIT_SHA `62a93956…`, i.e. **armed for a future release** — production is still serving `JBpY7G0ckMlV7w0pMDgXV` / `e6d41cb…` (1.2.6 #576), so that Run Now has not been used | Scheduled Tasks |
| Subdomains | **Add Subdomain** renders with hosting settings (document root) and no quota warning | Websites & Domains |
| Files | File Manager available on the subscription | Websites & Domains |
| Git | Plesk Git repo `nong-kati-site.git`, branch `master`, last commit **2026-10-10** (stale) | Git extension |

The panel exposes **no RAM or CPU figure**, so B4's memory half cannot be answered before the first build.

**What this changes:** every *panel write* in §10 is reachable now — subdomain, Node app, database, secrets, nginx directives, scheduled task, LE issuance — so the remaining human-only items are the **authorization** for those writes (DNS record, new vhost, staging DB), the **push** for a `deploy-staging` bundle (§10 step 2), and the **client credentials** handover. Two deployment shapes follow from the access:

1. **Artifact (documented, preferred).** Local build → GitHub `deploy-staging` branch → pinned task on the staging vhost. Needs push authorization only.
2. **Push-free fallback.** Plesk Git pulls the public repo (branch is fetchable read-only) into the staging docroot, then **NPM install** + **Run script** `build` in the Node.js panel produce `.next` on the host. No GitHub push, but the build spends host CPU/RAM, needs `NEXT_PUBLIC_SITE_URL` in a `.env.production` placed via File Manager (public value, no secret), and skips the `.verify-bundle.ps1` stamp checks — acceptable for UAT, not for production.

**Not available through this access:** any read-only server metric beyond disk/traffic (RAM, load, `max_connections`), MySQL CLI, and a shell for `prisma migrate deploy` — migrations must run from this workstation against the staging DB through the panel's **Connection Info** host/port (or via Plesk's phpMyAdmin import for a dump).

---

## 10. Deployment procedure (staging)

Precondition: B1–B9 cleared. Production is not touched at any step.

### Step 1 — create the vhost (Plesk)
1. Add subdomain `staging.nongkatistore.com` (same subscription/hosting plan as the main domain).
2. Node.js extension: enable, Node **20** (match production's 20.20.2), document root = `httpdocs`, application root = `httpdocs`, startup file `server.js`, application mode `production`.
3. Note the assigned `PORT` and confirm it differs from production's.
4. Create the DB + user (B5) and grant only on `nongka_staging`.

### Step 2 — build the staging bundle locally
```bash
cd webapp/nong-kati/nong-kati
git status --porcelain          # must be clean: a dirty tree stamps "<sha>-dirty"
                                # and .verify-bundle.ps1 refuses to pack
NEXT_PUBLIC_SITE_URL=https://staging.nongkatistore.com \
ARTIFACT_BRANCH=deploy-staging \
  bash scripts/deploy-artifact.sh
```
This builds, stamps `.next/BUILD_ID` + `.next/GIT_SHA`, packs `deploy-bundle.tar.gz`, and prints the pinned SHA + handoff block. It force-pushes the `deploy-staging` branch only (the script warns that CI's postswitch gate watches `deploy-artifact`, so staging is *not* certified in CI — expected).

`DRY_RUN=1` builds and stages without pushing — use it for a first look.

### Step 3 — deploy on the server (staging vhost only)
Plesk → staging vhost → Scheduled Tasks → new task, run as `root` in the staging docroot (chroot task has no `node`/`tr`/`date`, no `"` and no `$(…)` allowed). Same shape as production's, with the staging branch and **pinned SHA**:

```
cd httpdocs && rm -rf .next-stage && curl -fsSLk --max-time 180 -o deploy-bundle.tar.gz https://raw.githubusercontent.com/NatOhm/nong-kati-site/<STAGING_SHA>/deploy-bundle.tar.gz && mkdir -p .next-stage && tar -xzf deploy-bundle.tar.gz -C .next-stage && grep -Fxq <STAGING_BUILD_ID> .next-stage/.next/BUILD_ID && rm -rf .next.old && if test -d .next; then mv .next .next.old; fi && mv .next-stage/.next .next && cp -a .next-stage/. . && rm -rf .next-stage deploy-bundle.tar.gz && { cat .next/BUILD_ID; echo; cat .next/GIT_SHA; echo; } > extract-check.txt && touch tmp/restart.txt
```

Pin the SHA: a `deploy-staging` branch URL would always fetch the newest bundle, which defeats the reviewable "this exact build" property.

### Step 4 — secrets, before or with the first deploy
Plesk → staging vhost → Node.js → custom environment variables (only Infisical identity, if used) plus, if not using Infisical, the §6 list. Ensure `storage/` exists and is writable by the vhost user:
```bash
mkdir -p storage/media/private/slips && chown -R <vhost-user>:psacln storage
```

### Step 5 — migrate and seed (staging DB only)

No SSH means no tunnel, and the staging DB user is `@localhost` — so this runs **on the host**, through the Node.js extension's *Run Node.js commands* console, with the connection string in a file rather than on the command line (the console echoes its whole command and strips quotes):

```
# 1. write the two URLs into the staging docroot over File Manager
#    /httpdocs/tmp/stg.env   (DATABASE_URL + DATABASE_DIRECT_URL, mode 600)
# 2. Run Node.js commands:
npm explore next -- node --env-file=/var/www/vhosts/<staging-vhost>/httpdocs/tmp/stg.env /var/www/vhosts/<staging-vhost>/httpdocs/node_modules/prisma/build/index.js migrate deploy --schema=/var/www/vhosts/<staging-vhost>/httpdocs/prisma/schema.prisma
```

This is the documented cutover recipe (`docs/hostatom-live.md`, AGENTS.md), and `migrate status` must then print *Database schema is up to date!*. Expect 3 migrations (`20261115000000_baseline`, `20261117093000_giftcode_available_requires_variant`, `20261129120000_delivery_templates`).

The seed needs `tsx` and the gift-code key, which the console cannot pass cleanly, so upload `tmp/stg-seed.env` (the two DB URLs + `NK_GIFT_CODE_ENCRYPTION_KEY` + `NK_STAGING_SEED=1`) and run:

```
npm explore next -- npx tsx --env-file=/var/www/vhosts/<staging-vhost>/httpdocs/tmp/stg-seed.env /var/www/vhosts/<staging-vhost>/httpdocs/scripts/seed-staging.mjs
```

`phpMyAdmin` on the staging DB is the fallback for migrations (generate the SQL with `prisma migrate diff --from-empty --to-schema-datamodel` locally and **Import** it), and it is the only read path for row checks. Delete `tmp/stg*.env` in the same sitting — `NK_GIFT_CODE_ENCRYPTION_KEY` is the key that decrypts every deliverable code.

### Step 6 — verify
| Check | Expected |
| --- | --- |
| `curl -sI https://staging.nongkatistore.com/` | `401` (Basic auth) — proves restricted access |
| `curl -sI -u uat:… https://staging.nongkatistore.com/` | `200` + `X-Robots-Tag: noindex, nofollow, noarchive` |
| `/api/v1/health` | `healthy`, `checks.database: ok` |
| `/api/v1/version` | the pinned `BUILD_ID` · `GIT_SHA` · `ref: deploy-staging` |
| `/api/v1/products` | 200, demo products present |
| Template API with the flag **off** | `404 FEATURE_DISABLED` |
| Template API with the flag **on** | template list for a demo product |
| `POST /api/v1/payments/initiate` | `503 SERVICE_UNAVAILABLE` (no gateway) — proves no charge can be created |
| Mail | outbox rows stay unsent; no Resend call (no key) |
| DB isolation | the staging user is refused on `nongka_nongkati_nongkatistore` |

---

## 11. UAT-03 — acceptance fixtures

`scripts/seed-staging.mjs` (new) writes a self-contained, removable demo set:

| What | Detail |
| --- | --- |
| Category | `uat-demo` — "สินค้าทดสอบ (UAT)" |
| Products | 5, ids `stg-uat-*`, **not featured** (never on a storefront screenshot), one with a sold-out variant and one with stock 2 |
| Variants/codes | prices ฿159–฿1,890, encrypted `UAT-…` gift codes (min(10, stock) per variant) so `stock` is genuinely sellable |
| Templates | 3 shapes: email+password, invite URL, shared account — product-scoped and variant-scoped |
| Orders | 5, `UAT-2026-000x`: `pending_payment`, `payment_confirmed`, `code_delivered`, `completed`, `cancelled`, itemised with reconciled totals |
| Site setting | `manual-transfer` with `บัญชีทดสอบ UAT — ห้ามโอนเงินจริง` / `0000000000` |

Safety: requires `NK_STAGING_SEED=1` **and** refuses any `DATABASE_URL` containing `nongka_nongkati_nongkatistore`. Every write is an upsert on a stable key; orders are skipped when their number exists; gift codes are only topped up. Verified locally against a scratch MariaDB: first run created everything, second run was a no-op with identical counts. Both guards were negative-tested (production URL → exit 2; missing flag → exit 2).

Client test account (B8) — same console, same env file (`touch .env.local` first, see §9):
```
npm explore next -- npx tsx --env-file=/var/www/vhosts/<staging-vhost>/httpdocs/tmp/stg-seed.env /var/www/vhosts/<staging-vhost>/httpdocs/scripts/create-admin.ts uat.client@nongkatistore.com "UAT Client" super_admin "<12+ chars>"
```
The app has **no admin-management UI or API**, so this script is the only way to create the account.
`create-admin.ts` generates a fresh TOTP secret and prints it once — hand the password and the TOTP secret to the client out of band, and note that staging login is password → TOTP (two steps).

### Suggested client UAT script (one sitting, ~40 min)
1. Log in, change the password, enrol the authenticator.
2. Catalogue: edit a demo product's price and stock; add a variant; confirm the sold-out variant reads "สินค้าหมด".
3. Stock: upload a few gift codes, watch available stock change, void one.
4. Orders: open each of the five demo orders; confirm the `pending_payment` one manually; deliver it; check the customer's delivered record.
5. Templates (after the flag is enabled): create a template, Quick-Add a formatted record, try the draft guard by leaving mid-edit, archive and restore, switch light/dark.
6. Checkout: place a test order end-to-end with manual transfer; upload a slip; observe it park for review — **do not transfer money**.
7. Report findings against the demo order numbers so they are traceable.

---

## 12. Migration and rollback

**Migration** is only ever `prisma migrate deploy` against `nongka_staging`. It is never run against production in this plan; production's own migration window is a separate, separately-authorized release activity. All three migrations are additive (new tables/nullable columns + a `DeliveryTemplate` guard constraint), so a staging schema at baseline can be migrated forward at any time.

**Rollback, staging only:**
| Situation | Action |
| --- | --- |
| Bad build | `cd httpdocs && rm -rf .next && mv .next.old .next && touch tmp/restart.txt` |
| Bad seed / bad data | re-run `scripts/seed-staging.mjs` (idempotent); for a full reset, drop and recreate `nongka_staging`, `migrate deploy`, seed |
| Bad migration | restore the pre-migration staging dump (`mysqldump nongka_staging > staging-YYYYMMDD.sql` **before** every migrate) and re-deploy the previous SHA |
| Client wants a clean slate | same as "full reset" |
| Staging must go dark | stop the Node app; or delete the subdomain. Production is unaffected either way |

Take a staging dump before each `migrate deploy`; it is seconds of work and is the only real rollback for schema changes.

---

## 13. Worktree and release reconciliation

Eight worktrees exist; only one is a candidate base for staging.

| Worktree / branch | Relation to 2.0 staging |
| --- | --- |
| `redesign/nong-kati-2.0` @ `0b0039e` | **the base** — PIX-I05 acceptance commit, all gates green |
| `main` | pre-2.0; do not build staging from it |
| `.worktree-hk` | unrelated working copy |
| `feature/claymorphism`, `hero-redesign`, `navbar-buttons` | visual experiments, not in the accepted scope |
| `payment-hotfix` | hotfix line on the old release — staging gets the 2.0 payment code, not this |
| `corrective-commit`, `feedback-ci-fix` | detached/scratch; nothing to carry |
| `deploy-artifact`, `deploy-rollback`, `db/mariadb-port`, `release/*` | production release plumbing/history — untouched by this plan |

Only uncommitted file in the repo: `docs/review/sprint-01-integrated/capture.mjs` (pre-existing, unrelated). It does not dirty the staging build because builds are packed from a clean tree only.

Before the staging build, confirm: `git status --porcelain` is empty on the branch that will be built, and the owner has named the accepted SHA (B9).

---

## 14. Remaining risks

1. **Shared MariaDB instance** — a heavy staging query can slow production. Mitigation: staging traffic is one client; no bulk imports during business hours.
2. **Shared CPU/RAM** — same mitigation, plus the §9 measurement (B4) before the URL is handed over.
3. **`deploy-staging` branch is force-pushed** (bundle-as-branch by design). It is not a history; never point anything but the staging task at it.
4. **Basic auth + Next Auth/API tokens** — the browser will re-send Basic credentials on every request; fine, but a client testing with `curl` must pass `-u`.
5. **TOTP clock skew on the client's phone** — if login fails at step 2, that is the first thing to check, not the account.
6. **`NK_DELIVERY_TEMPLATES` left on after acceptance would carry into later staging builds** — it is an env value, so flip it deliberately and record the flip.

---

## 15. Immediate next actions

1. Product owner names the accepted SHA (B9) and authorizes the DNS + push steps (B2, B6).
2. Operator creates the vhost, DB, secrets and task (§10 steps 1–4).
3. Build (`ARTIFACT_BRANCH=deploy-staging`), deploy, `migrate deploy`, seed, verify (§10 steps 5–6).
4. Create the client account, hand credentials over out of band.
5. Client runs the UAT script; findings come back against demo order numbers.
6. Enable `NK_DELIVERY_TEMPLATES` **after** acceptance, restart, re-verify the template API.

---

## 16. Candidate queue (what the staging build will contain)

| Item | Commit | State | Enters the candidate |
| --- | --- | --- | --- |
| PIX-I05 acceptance corrections | `0b0039e` | checkpoint under independent verification (`docs/review/pix-i05-codex-verification-window.md`) | yes — verified on its own worktree, DB and port first |
| Secret-gate allowlist for `fld_` fixtures | `5cca184` | done, `secret:scan` green over tree + 706 commits | yes |
| PI-R02 hero Cloud Bank alignment | `f748ebd` | visually approved, frozen, runtime-verified at 7 widths × 2 themes | yes — queued behind the `0b0039e` window, not inside it |
| PI-R03 footer composition | this commit | visually approved, frozen; 320–1920 px × light/dark verified, 44 px link targets, no overflow | yes — same window boundary as PI-R02 |
| This plan + staging seed | `5cca184`, `4f77509` | docs and fixtures only | yes (docs/fixtures; no runtime effect) |

The candidate is built from `redesign/nong-kati-2.0` once the `0b0039e` verification closes. Until then no staging write happens: the window is the safe checkpoint, not a deploy step.
