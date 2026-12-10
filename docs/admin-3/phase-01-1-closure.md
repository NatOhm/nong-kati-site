# Admin 3.0 — Phase 01.1: Reference Alignment and Foundation Closure

Date: 2026-12-10
Branch: `feature/admin-3.0-foundation`
Base candidate: `0651817` (Phase 01)
Scope: closure only. No workspace body was built, no production system was touched.

---

## 1. Reference package availability

**Not available.** Searched for every named file before making any visual decision:

| Expected file | Found |
| --- | --- |
| `Nong-Kati-Admin-3-V2.html` | no |
| `Nong-Kati-Admin-3.html` | no |
| `Admin-3-Design-and-Inventory.md` | no |
| `Admin-API-and-Permissions.md` | no |
| `Admin-3-V2-Review.md` | no |
| `Admin-3-V2-Employee-Acceptance-TH.md` | no |
| V2 screenshot set | no |

Searched: `docs/admin-3/references/` (does not exist), the whole repository tree
(`**/*Admin-3*`, `**/*Admin*3*`, `*.html` newer than 2026-11-01), `Doc/`, `tmp/`,
`review-delivery-2026-11-25/`, `.cloud-attachments/`, and the other worktrees.
No Admin 3.0 prototype, design document or acceptance report is on this machine.

Consequence, per the phase instruction *"If the reference files remain unavailable,
stop before making additional visual decisions"*:

- **No visual correction pass was made.** Nothing was restyled toward a remembered
  or invented target.
- The one shell change below is a behavioural correction proven by the
  authenticated run, not a visual opinion.
- Sidebar dimensions, surface colours, density and typography stay exactly as
  Phase 01 shipped them until the V2 package is supplied.

To close Task 2, place the reference files in `docs/admin-3/references/` (or give
the local path) and the comparison can run against the existing foundation.

---

## 2. Correction made in this phase

### 2.1 The rail painted from the page's placeholder role

Every existing page still calls `<AdminShell staffRole="super_admin" …>` — that
prop is a placeholder, and the shell normally replaces it with the live role from
`/api/v1/auth/admin/me`. The rail was rendered from the placeholder while that
request was in flight, so a `finance_viewer` saw **all eight workspaces for a
moment** before the menu pruned itself to three.

Proven, then fixed:

- Before: the authenticated run counted 8 workspaces for `finance_viewer`.
- After: 3 workspaces (ภาพรวม, คำสั่งซื้อ, การเงิน).
- Fix: `Admin3Shell` holds the rail until the live role resolves, drawing a
  same-width empty column (`aria-hidden`) so the layout does not shift. If `/me`
  cannot answer, the rail falls back to the page prop after the request settles,
  so a failed call can never leave an admin with no menu.

Files: `src/components/admin3/Admin3Shell.tsx`.

### 2.2 Not changed, recorded instead

- **Breadcrumbs carry no workspace crumb.** Pages pass their own trail
  (`รายงาน / สินค้าค้างสต๊อก`), so `admin3Breadcrumbs()` is used only on pages that
  pass none. Whether V2 shows the workspace above the page is exactly the kind of
  question the missing reference must answer.
- **Page interiors are untouched** (empty states, `INSUFFICIENT_PERMISSIONS`
  rendered as an untranslated code, table density). They are Phase 02 work.

---

## 3. Authenticated local verification

Environment (all local, disposable, no production access):

- MariaDB 10.11 container `nk-mariadb` (loopback port 3307), fresh schema
  `nk_admin3`, existing migrations applied with `prisma migrate deploy` — **no new
  migration**.
- 37 seeded products (local catalogue seed), two synthetic administrators created
  with `scripts/create-admin.ts`:
  - `owner@test.local` — `super_admin`
  - `viewer@test.local` — `finance_viewer`
- `.env.local` (git-ignored) with local-only secrets; dev server `next dev` on
  `127.0.0.1:3103`.

Harness: `docs/admin-3/tools/verify-auth.mjs` drives the **real login form** —
email, password, then a TOTP code computed from the account secret — and asserts
against the running app. Results: `docs/admin-3/evidence/auth/results.json`.

**21 checks, 21 passed, 0 page errors.**

| Check | Result |
| --- | --- |
| Administrator authentication (password + TOTP) | pass — super_admin and finance_viewer both reach `/management/dashboard` |
| Shell scope | pass — one `[data-admin]` scope |
| Eight workspaces for super_admin | pass — ภาพรวม, คำสั่งซื้อ, สินค้าและคลัง, การเงิน, ลูกค้า, การตลาด, จัดการหน้าร้าน, ตั้งค่า |
| Existing pages inside the new shell | pass — orders, products, reports, customers, settings all render with the rail and their own content |
| Navigation between workspaces (click) | pass — rail link opens `/management/orders` |
| Deep link | pass — `/management/reports/slow-stock` opens directly with its trail |
| Permission-aware navigation | pass — finance_viewer sees 3 workspaces only |
| Server-side restriction | pass — `/api/v1/admin/staff` → 200 for super_admin, **403** for finance_viewer; `/api/v1/admin/products` → **403** |
| Restricted deep link | pass — `/management/products` renders no product rows for finance_viewer |
| Logout | pass — returns to `/management/login`; a later deep link bounces back to login |
| Support notification | pass — `/api/v1/admin/tickets/unread` → 200, bell shows the count |
| Phone drawer | pass — menu button opens the modal drawer at 390 px |
| Storefront isolation | pass — `GET /` 200, no admin rail, no `[data-admin]` |

Not covered by the harness (stated plainly): session expiry/refresh over time,
2FA enrollment for a brand-new account (both accounts are pre-enrolled), and
support notification *arrival* — only the read endpoint and the badge count were
exercised. No email, SMS or payment provider was contacted.

---

## 4. Screenshot evidence

`docs/admin-3/evidence/auth/` (authenticated, synthetic data only):

| File | Content |
| --- | --- |
| `super-dashboard-1280.png` | dashboard in the new shell, 1280 px |
| `super-dashboard-1440.png` | dashboard, 1440 px |
| `super-dashboard-834.png` | dashboard, 834 px tablet (rail stays visible) |
| `super-dashboard-390.png` | dashboard, 390 px phone |
| `super-orders-1440.png` | existing คำสั่งซื้อ page inside the shell |
| `super-products-1440.png` | existing สินค้า page inside the shell |
| `super-products-390.png` | a real page interior at phone width |
| `super-drawer-390.png` | phone navigation drawer open |
| `viewer-dashboard-1440.png` | finance_viewer dashboard, three workspaces |
| `viewer-products-1440.png` | finance_viewer on a page it may not open |
| `login-1440.png` | the two-step login |

**No side-by-side with V2 exists** — the reference is missing (Section 1).
Shell-level and page-interior differences are separated in Section 2.2 and in the
notes above each file.

---

## 5. Remaining limitations

1. **Visual acceptance is still open.** Nothing has been compared with the
   approved V2 prototype, so the Phase 01 verdict "accepted provisionally" stands.
2. Breadcrumbs omit the workspace level where a page supplies its own trail.
3. Page interiors are unchanged: untranslated API error codes, empty tables, and
   the per-page stat cards belong to Phase 02.
4. The local run used seeded catalogue data and no orders, so order tables are
   empty in the screenshots. That is data, not a defect.
5. `finance_viewer` still reaches `/management/products` by direct URL; the
   server refuses its data (403, no rows) but the page frame renders. Server
   authorization holds; the route-level guard is Phase 02 scope.
6. Session expiry, refresh rotation and 2FA enrollment are not exercised here.

---

## 6. Candidate

Phase 01.1 candidate: the commit that carries this document, the rail fix, the
authenticated harness and its evidence. Not pushed, not deployed.

Checks before committing: `tsc --noEmit`, `eslint src tests`, `vitest run`,
TypeScript/ESLint clean, and the 21/21 authenticated run above.

---

## 7. Readiness for Phase 02

Ready, with one dependency:

- The shell, workspace model, shared components, and now real authentication with
  role-aware navigation are verified locally against the running app.
- Phase 02 (one workspace, likely คำสั่งซื้อ) can start on this branch.
- **Visual acceptance still needs the V2 reference package.** Supplying it first
  is cheaper than building a workspace body that then has to be re-skinned.
