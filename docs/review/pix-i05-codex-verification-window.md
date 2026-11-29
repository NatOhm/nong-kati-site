# PIX-I05 — isolated verification window for checkpoint `0b0039e`

**Owner of this window:** Codex (independent verification). **Prepared by:** Buffy, 2026-11-29.
**Checkpoint under test:** `0b0039e049818e181a79b8241b5abd0110a0bc91` — *fix(admin): atomic template moves, protected drafts and a real preview (PIX-I05 AC)*, 2026-11-29 21:02 +0700.
**Status:** environment reserved, nothing running, no push / deploy / DNS / production write in this window.

---

## 1. The isolation contract

| Resource | Reserved for this window | Rule |
| --- | --- | --- |
| Worktree | `.worktrees/codex-i05-0b0039e` (detached at `0b0039e`) | yours alone; nobody else builds in it |
| Port | **4310** (`E2E_PORT` / `next start -p`) | 3000, 3111 and 4200 were free at reservation; do not reuse another agent's port |
| Database | **`nk_e2e_codex`** on `127.0.0.1:3306` — created and empty | the only database you may write to |
| Build dir | the worktree's own `.next` and `node_modules` | never point `NODE_PATH`, `.next` or `node_modules` at another checkout |
| Playwright | base URL `http://127.0.0.1:4310` | do not run against 4200 or a dev server started elsewhere |

Do not touch: `nk_e2e` (holds browser-fixture state from earlier runs), any other `.worktrees/*`, the production database, the Plesk panel, DNS, or the `deploy-artifact` branch. No `git push`, no deploy, no migration against anything but `nk_e2e_codex`.

The database name is not free-form: `e2e/test-db-url.ts` accepts only `^nk_e2e(_[a-z0-9]{1,24})?$` on loopback, refuses `NODE_ENV=production`, and refuses slugs like `prod`/`live`/`backup`/`staging`/`copy`. (`nk_codex_i05` would have been rejected; that is why this one is `nk_e2e_codex`.)

## 2. Bring-up

```bash
cd webapp/nong-kati/nong-kati/.worktrees/codex-i05-0b0039e

npm ci                       # postinstall runs `prisma generate`
export NEXT_PUBLIC_SITE_URL=http://127.0.0.1:4310

# Signing secrets: take the DEV values from the main checkout's .env.local into
# THIS shell only. Do not copy the file into the worktree, do not commit it.
# (NK_JWT_SECRET, NK_ORDER_SECRET, NK_TICKET_SECRET, NK_SLIP_TOKEN_SECRET,
#  NK_INTERNAL_TOKEN, NK_GIFT_CODE_ENCRYPTION_KEY + ACTIVE_KEY_VERSION as needed.)

npm run build

# The app must read the ISOLATED database: the fixtures and the server agree.
DATABASE_URL='mysql://root:@127.0.0.1:3306/nk_e2e_codex' \
DATABASE_DIRECT_URL='mysql://root:@127.0.0.1:3306/nk_e2e_codex' \
NK_DELIVERY_TEMPLATES=1 \
  node_modules/.bin/next start -H 127.0.0.1 -p 4310
```

Then, in a second shell (never with `NODE_ENV=production` — the guard refuses that):

```bash
E2E_BASE_URL=http://127.0.0.1:4310 \
E2E_DATABASE_URL='mysql://root:@127.0.0.1:3306/nk_e2e_codex' \
  npx playwright test --reporter=line
```

`E2E_BASE_URL` set means Playwright will **not** start its own server, so the `DATABASE_URL` override above is mandatory on the `next start` command — `.env.local`'s value points elsewhere. Global setup will run `prisma migrate deploy` on `nk_e2e_codex` and seed fixtures.

### Two things that are red here and are not findings

1. **`npm run secret:scan` will report 21 `generic-api-key` hits** in `tests/delivery-template.test.ts`. The `fld_…` fixtures trip the rule; the allowlist that fixes it is `5cca184`, which is *after* this checkpoint by design. Do not file it as a blocker and do not edit `.gitleaks.toml` in this window.
2. **PI-R02 (hero cloud alignment) is absent.** It is `f748ebd`, also later. Any hero position you see here is the pre-PI-R02 layout; it is frozen, approved and queued for the UAT candidate (§5).

## 3. What is under test — the four blockers

All four are recorded in `docs/review/pix-i05-release-risk-register.md` §"Acceptance corrections (2026-11-29) — AC-01…AC-06". Verify each independently, from the running app and the database, not from the commit message.

| ID | Finding | What to attempt | Evidence to return |
| --- | --- | --- | --- |
| AC-01 | A reassignment could land without the version that justified it (editor sent `PATCH`, then `POST /versions`) | Rename a template **and** move its package in one save; then force the failure paths: version-name collision `409`, validation `400`, archived target `409`, and two concurrent saves | The moved row, `currentVersion` and the version row agree after success; on every refusal the row's name / package / `currentVersion` are byte-identical to before **and** no orphan version exists; in the race exactly one write wins |
| AC-02 | Changing package or template, or a `TEMPLATE_SCOPE_MISMATCH` preview, silently discarded typed values | Type a full account, then switch package, switch template, and hit a scope mismatch | Every draft-losing action asks first; a scope mismatch keeps the template **and** every value; nothing is written to `localStorage`/`sessionStorage` (spy on `Storage.prototype.setItem`) |
| AC-03 | Save & add another kept the one-account template override | Set a one-account (variant-scoped) template, save, continue to the next account | Next account shows the **package default**, values are cleared, the override is gone; an ambiguous or missing default is reported, never guessed |
| AC-04 | Preview was a masked blob, not the approved layout | Open Quick Add at desktop width and at 390×844 in both themes; tab into the phone preview toggle | Desktop split panel with headings, labels and instructions; the phone preview is 44 px and expands via keyboard (`aria-expanded`); sensitive values masked in the browser, never sent masked |

## 4. Refinements

The repository records the refinement cluster as **AC-05** plus the architecture-review refinements **R-1…R-3**. Codex's handoff names *six* refinements; I could not find that list in this repo, so map your six onto the IDs below and tell me which of yours is not represented here — do not silently drop one.

| ID | Refinement | Check |
| --- | --- | --- |
| AC-05a | Internal `fld_` keys never rendered | `grep` the management UI and the rendered DOM for `fld_` → none |
| AC-05b | Heading example comes from the selected scope | Selecting another package changes the example; a heading naming another package of the same product warns |
| AC-05c | Copy dialog reminds about the heading | Copy a template → reminder visible, copy still succeeds |
| AC-05d | Archiving asks first | Archive → confirmation → no `PATCH` before confirm, exactly one after |
| AC-05e | Field rows compacted | The composer fits without the previous scroll at desktop and 390 px |
| R-1 | Pinned apply — apply trusts the previewed version, not the current binding | Reassign the template between preview and apply; the previewed version must be the one applied |
| R-2 | Copy-to-packages copies, never shares identity | A copy is independent: editing the copy leaves the source untouched |
| R-3 | Normalised layout in the composer | The ONED example renders in the composer's normal form, not the supplier's blank-line/indent layout |

## 5. Queue after this window (not part of the checkpoint)

**PI-R02 — hero Cloud Bank alignment: approved, frozen, implemented, queued for the UAT candidate.**
Commit `f748ebd` (after this checkpoint): `.stage-bank` is centred on the hero's mascot column instead of the stage's right edge, width derived from the height clamp, no transform, hidden under 768 px exactly as before. Runtime verification already recorded: 390 / 768 / 820 / 1024 / 1280 / 1440 / 1920 px × Cozy Day and Movie Night, bank centre == mascot centre at every width (574/574 … 1277/1277), no clipping, no horizontal overflow, no headline overlap, mascot animation and reduced-motion unchanged. It must **not** appear in the `0b0039e` window; it enters the candidate build after this verification closes.

## 6. Report back

Return, per ID: **pass / fail / blocked**, the evidence (command, observed output, DB row or screenshot name), and the environment (commit SHA, Node version, database name, browser). A fail needs the exact reproduction steps. Write findings as text or a file inside the window worktree — do not commit to a branch, and do not fix anything in this window.

**Blocked is a valid result:** if a check needs a production credential, the Plesk panel, DNS or a deploy, stop there and say so. I run teardown afterwards: `git worktree remove .worktrees/codex-i05-0b0039e --force` and `DROP DATABASE nk_e2e_codex`.
