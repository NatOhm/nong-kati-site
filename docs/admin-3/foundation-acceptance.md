# Admin 3.0 — Foundation acceptance

Date: 2026-12-11
Branch: `feature/admin-3.0-foundation`
Parent: `758a493` (Phase 01.1 closure)
Scope: foundation acceptance only. No production access, no Plesk, no deploy,
no migration, no financial logic change, PIX-I05 stays disabled.

---

## 1. Reference package — still not available

The brief says the V2 package was supplied in `docs/admin-3/references/`.
That folder does not exist in this worktree or in the parent checkout, and no
file from the package is on this machine:

| Expected file | Found |
| --- | --- |
| `Nong-Kati-Admin-3-V2.html` | no |
| `Nong-Kati-Admin-3.html` | no |
| `Admin-3-Design-and-Inventory.md` | no |
| `Admin-API-and-Permissions.md` | no |
| `Admin-3-V2-Review.md` | no |
| `Admin-3-V2-Employee-Acceptance-TH.md` | no |
| V2 screenshot set | no |

Checked 2026-12-11: `docs/admin-3/references/` (absent), the whole worktree
(`*Admin-3*`, `*Admin*3*`, `*.html`), the parent repo, `Doc/`, `tmp/`,
`review-delivery-2026-11-25/`, `collab-repo/`, every other git worktree, and
the user profile (`C:/Users/OHM`, depth 5).

Consequence, per the phase rule *"If the reference files remain unavailable,
stop before making additional visual decisions"*:

- **No visual delta pass was made.** Nothing was restyled from memory.
- **No side-by-side V2 comparison exists**, at desktop or tablet width.
- The shell still looks exactly as Phase 01 shipped it.

To unblock: put the package in `docs/admin-3/references/`, or give the local
path. One comparison pass can then run against this foundation.

---

## 2. `/me` failure behaviour — fixed

Before: `Admin3Shell` used the page's `staffRole` prop whenever
`/api/v1/auth/admin/me` did not answer. Every existing page passes
`super_admin` as a placeholder, so a failed call could paint a `super_admin`
menu for a `finance_viewer`.

Now (`src/components/admin3/Admin3Shell.tsx` + `src/lib/admin3Identity.ts`):

- the rail and menu search render only from a role the server answered;
- a successful `/me` is cached in `sessionStorage` **for this tab only**;
- if `/me` later fails with a network/5xx/429 error, the shell reuses that
  verified role (permissions retained within the session);
- if `/me` answers 401/403, or there is no verified role in this tab, the shell
  shows a recoverable panel: **ตรวจสอบสิทธิ์ไม่สำเร็จ**, with *ลองอีกครั้ง*,
  *ออกจากระบบ* and a link to the login page;
- the placeholder prop is never rendered as a role, and logout clears the
  cached role.

The cache is presentation only. Every route still enforces `checkPermission`
on the server.

Proof (real login form, synthetic local account, dev server on
`127.0.0.1:3103`, `/me` aborted with Playwright routing):
`docs/admin-3/tools/verify-me-failure.mjs` → **7/7 passed**,
`docs/admin-3/evidence/auth/me-failure-results.json`.

| Check | Result |
| --- | --- |
| Sign-in and the normal rail | pass — 8 workspaces |
| Fresh tab, `/me` fails → error panel | pass |
| Fresh tab → no rail and no menu links | pass |
| Fresh tab → no `Super Admin` label | pass |
| Retry after `/me` returns → rail restored | pass — 8 workspaces |
| Verified tab, later `/me` failure → cached role kept | pass — 8 workspaces, no error |

Screenshots: `docs/admin-3/evidence/auth/me-failure-1440.png` (error panel) and
`me-cached-1440.png` (verified role kept). The dark "N" badge in the corner is
the Next.js dev indicator, not app UI.

The 21 authenticated checks from Phase 01.1 were not repeated; only this
changed path was exercised.

---

## 3. The four regression suites — baseline vs candidate

Build 749 is commit `6629264` (`git rev-list --count HEAD` = 749). Baseline was
run in a detached worktree of that commit with the same `node_modules` and the
same Node. Candidate is this branch. Same four files, same command, one vitest
process each.

| Suite | Build 749 `6629264` | Candidate |
| --- | --- | --- |
| `typography-integration` | **fail** (hero copy assertion) | **fail** (same assertion) |
| `admin-authz-matrix` | pass (11 tests) | pass (11 tests) |
| `build-stamp` | pass | pass |
| `deploy-artifact-selftest` | pass | pass |
| Files / tests | 1 failed, 3 passed / 37 passed, 1 failed | 1 failed, 3 passed / 37 passed, 1 failed |

The typography failure is pre-existing at Build 749: `HeroStage.tsx` on this
branch does not contain the exact hero string
`<span className="nk-t-keep">ฟังเพลง</span>` that the suite pins.
`HeroStage.tsx` is untouched by this branch.

The other three suites failed only in the earlier full-suite run, where 173
files run in parallel. Run together in one process at both commits, they pass.
That makes those three load-related, not code regressions.

---

## 4. Authorization regression check

- `admin-authz-matrix` passes at Build 749 and at the candidate, including the
  route-coverage gate, the 401/403 matrix for six roles, and the
  deactivated/epoch-bumped/demoted-token cases.
- This change adds no route, no permission and no server code. The shell uses
  the same `/me` endpoint and still hides nothing from the server's
  `checkPermission`.
- No new authorization regression was found.

---

## 5. Limitations

1. Visual acceptance stays open: the V2 package is missing, so no visual
   correction and no side-by-side comparison could be made.
2. The `/me` check used an aborted request, not a real 401 from an expired
   session. Session expiry over time was not exercised.
3. The typography suite failure is pre-existing and outside this scope.

---

## 6. Candidate

Final foundation candidate: the commit that carries this document, the `/me`
fix, the focused harness and its evidence. Not pushed, not deployed.

Checks before commit: `tsc --noEmit` 0, `eslint src tests --max-warnings=0` 0,
focused `vitest` 45/45, `/me` harness 7/7.

Local preview: `http://127.0.0.1:3103/management/dashboard` (dev server, local
MariaDB, synthetic accounts only).

---

## 7. Phase 02

Not started. Phase 02 waits for the owner to accept this foundation, which in
turn waits for the V2 reference package.
