# Admin 3.0 — Phase 01: implementation foundation

Status: **foundation built, not deployed, not merged.** No production
connection, no Plesk operation, no database migration, no payment change.

The shell and the workspace model are new. Every existing page, route, API
method and permission is untouched. The only existing file whose behaviour
changed is `src/components/layout/AdminShell.tsx`, which now forwards to the
Admin 3.0 shell.

## 1. Reference package — what was available

The approved reference files were requested at the start of Phase 01:

| File | Present on this machine |
| --- | --- |
| `Nong-Kati-Admin-3-V2.html` | **no** |
| `Nong-Kati-Admin-3.html` | **no** |
| `Admin-3-Design-and-Inventory.md` | **no** |
| `Admin-API-and-Permissions.md` | **no** |
| `Admin-3-V2-Review.md` | **no** |
| `Admin-3-V2-Employee-Test.md` | **no** |
| `Admin-3-V2-Employee-Acceptance-TH.md` | **no** |
| V2 visual evidence | **no** |

A workspace-wide search for those names returned only this new worktree. The
consequence is recorded honestly: the eight workspace names, their order and
the V2 acceptance corrections come from the Phase 01 brief; the **visual**
treatment reuses the production admin design system
(`[data-admin]` in `src/styles/tokens.css`, warm Professional Soft Clay, the
Anuphan face) rather than reproducing a prototype nobody could open.

Two follow-ups this creates:

1. Add the reference package to the repository (or a shared folder) so Phase 02
   can compare against it.
2. Once it is available, review the shell at 1280 / 1440 / tablet and correct
   the visual delta in one pass. The layout and component contracts below do
   not depend on that pass.

The brief also says "the existing Anuphan typography". Anuphan was not applied
to admin chrome: the body face is Noto Sans Thai Looped and `.nk-type` (where
Anuphan is defined) is a storefront scope. The admin scope now names
`'NK Anuphan'` itself, so admin headings and body use the approved functional
face without touching the storefront.

## 2. Source baseline

| Item | Value |
| --- | --- |
| Production release | Build 749 |
| Deployed git SHA | `6629264c15a03cbc898428c45c113f25988af0b3` |
| Source commit used | `6629264` — "docs(review): record the Build 745 closure corrections and their proofs" |
| Branch containing it | `fix/2.0-desktop-correction-01` (the only branch with that commit) |
| Worktree | `webapp/nong-kati/nong-kati/.worktrees/admin-3-foundation` |
| Branch | `feature/admin-3.0-foundation` |
| Not branched from | `master` (stale: it still declares the Postgres provider and lacks the 2.0 work) |
| Housekeeping checkpoint | `6e4862b` in the desktop-correction-01 worktree, untouched |
| Deployed storefront | untouched — this worktree never builds or uploads an artifact |

`master` was rejected as a base on purpose: `git branch --contains 6629264`
lists only `fix/2.0-desktop-correction-01`, and `master` still carries
`provider = "postgresql"`.

## 3. Reconciled admin inventory (Build 749 source)

Codex reported "approximately 30 routes, 140 API methods and six roles". The
counted reality:

| Claim | Actual (counted) | How |
| --- | --- | --- |
| ~30 administrator routes | **30** `page.tsx` under `src/app/management` | `find src/app/management -name page.tsx \| wc -l`; includes the `/management` door, `login` and `dev-seed` |
| 140 API methods | **175** exported handlers in `src/app/api`; **106** of them under `src/app/api/v1/admin` | `grep -rhoE "export (async )?function (GET\|POST\|PUT\|PATCH\|DELETE)"` |
| six administrator roles | **6** | `AdminRole` in `src/types/auth.ts` |

Why the API number differs: the report almost certainly counted *admin
sections* or *routes in the authz map*, not handler functions. There are **129**
`route.ts` files in total and **109** entries in `ROUTE_PERMISSIONS` (some
entries are `KNOWN_UNBUILT` ratchet rows with no matching handler yet).

### 3.1 Routes, permissions and workspace destinations

Every route below exists on disk. `P` is the permission the **route** requires
(`ROUTE_PERMISSIONS`, server-enforced); `Nav` is the permission the **menu**
uses to decide whether to render the link. They are the same value except where
the page is a read view over a different resource.

| # | Route | P (server) | Workspace | Existing capability that must stay reachable |
| --- | --- | --- | --- | --- |
| 1 | `/management/dashboard` | `dashboard:read` | ภาพรวม | KPI, operational queues, ops health |
| 2 | `/management/analytics` | `reports:read` | ภาพรวม | Traffic and sales analytics |
| 3 | `/management/orders` | `orders:read` | คำสั่งซื้อ | List, search, detail workspace, verify payment, assign code, resend mail, refund, reveal delivery |
| 4 | `/management/reconciliation` | `orders:read` | คำสั่งซื้อ | Slip ⇄ order reconciliation |
| 5 | `/management/products` | `products:read` | สินค้าและคลัง | CRUD, duplicate, publish, frames preview |
| 6 | `/management/inventory` | `inventory:read` | สินค้าและคลัง | Per-variant codes, upload, void, export, reveal, orphans |
| 7 | `/management/delivery-templates` | `templates:read` | สินค้าและคลัง | PIX-I05 templates + versions (disabled feature, code stays) |
| 8 | `/management/categories` | `categories:read` | สินค้าและคลัง | Category tree |
| 9 | `/management/tags` | `products:read` | สินค้าและคลัง | Tags |
| 10 | `/management/topups` | `topups:read` | การเงิน | Top-up review/approve |
| 11 | `/management/reports` | `reports:read` | การเงิน | Sales summary |
| 12 | `/management/reports/customer-sales` | `reports:read` | การเงิน | Per-customer sales + export |
| 13 | `/management/reports/slow-stock` | `reports:read` | การเงิน | Slow-moving stock |
| 14 | `/management/customers` | `customers:read` | ลูกค้า | List, history, block, tier |
| 15 | `/management/pdpa` | `pdpa:read` | ลูกค้า | PDPA requests |
| 16 | `/management/tickets` | `tickets:read` | ลูกค้า | Support conversations, unread badge |
| 17 | `/management/coupons` | `coupons:read` | การตลาด | Coupons |
| 18 | `/management/promotions` | `promotions:read` | การตลาด | Promotions |
| 19 | `/management/promo-banner` | `settings:read` | การตลาด | Storefront promo ribbon |
| 20 | `/management/product-frames` | `settings:read` | จัดการหน้าร้าน | Frame assets |
| 21 | `/management/og-share` | `settings:read` | จัดการหน้าร้าน | Link preview card |
| 22 | `/management/trust-badges` | `settings:read` | จัดการหน้าร้าน | Trust copy |
| 23 | `/management/faq` | `settings:read` | จัดการหน้าร้าน | FAQ |
| 24 | `/management/patch-notes` | `settings:read` | จัดการหน้าร้าน | Patch notes |
| 25 | `/management/settings` | `settings:read` | ตั้งค่า | Every settings tab (payment, wallet, mail, security) |
| 26 | `/management/staff` | `staff:read` | ตั้งค่า | Staff accounts, 2FA reset |
| 27 | `/management/audit` | `audit:read` | ตั้งค่า | Audit log + export |
| 28 | `/management` | — | — (door) | Redirect to login |
| 29 | `/management/login` | public | — (gate) | Sign-in + 2FA |
| 30 | `/management/dev-seed` | dev only | — | 404s in production by design |

Old-to-new navigation: the classic menu had 7 sections. Admin 3.0 has 8
workspaces. The mapping is a regrouping, not a rename of URLs:

| Classic section | Admin 3.0 workspace |
| --- | --- |
| แดชบอร์ด | ภาพรวม (+ Analytics, which the classic menu had in Reports) |
| คำสั่งซื้อและการชำระเงิน | คำสั่งซื้อ (orders, reconciliation) + การเงิน (top-ups) |
| แคตตาล็อกและคลังสินค้า | สินค้าและคลัง |
| ลูกค้าและโปรโมชัน | ลูกค้า (customers, PDPA, tickets) + การตลาด (coupons, promotions, banner) |
| ฝ่ายสนับสนุน | ลูกค้า (tickets) |
| วิเคราะห์และรายงาน | การเงิน (reports) + ภาพรวม (analytics) |
| การดูแลระบบ | ตั้งค่า (settings, staff, audit) + จัดการหน้าร้าน (content tools) |

Structural moves that a bookmark or a habit may notice:

- **Top-ups moved** from "Orders & payments" to การเงิน.
- **Tickets and PDPA moved** out of support/administration into ลูกค้า.
- **Content tools** (frames, OG, trust badges, FAQ, patch notes) moved out of
  "Administration" into จัดการหน้าร้าน.
- **Analytics moved** from reports into ภาพรวม.

No route changed. No redirect was added. Deep links, the `dash-docs` manual and
the capture script keep working.

### 3.2 Genuine missing capabilities (not built, not faked)

| Gap | Evidence | Phase |
| --- | --- | --- |
| Slip-pending order value has no confirmed-revenue policy | `slip-verify` parks an order at `pending_manual_fulfilment`; there is no reporting column that separates it | needs an owner decision, then a report change |
| Refund effect summary (credit / stock / delivery) | `POST /orders/:id/refund` exists; no endpoint explains its effects before the fact | Phase 02, read-only preview endpoint |
| Per-role "who may do this" in the UI | permissions exist in `ROLE_PERMISSIONS`; no page shows them | Phase 01 provides `Admin3PermissionNote`; wiring per action is Phase 02 |
| Delivery-history view (recipient, channel, timestamp, outcome) | `EmailOutbox` records exist; no admin surface reads them | Phase 02 |
| Staff role change / deactivate | `PATCH /staff/:id/role` and `/deactivate` are `KNOWN_UNBUILT` ratchet rows | not in scope |
| Tier picker, gateway verification | `KNOWN_UNBUILT` per `docs/payment-verification-plan.md` | not in scope |

Nothing above was implemented as a stub that pretends to work. A missing
capability stays visible as missing.

## 4. The shell

`src/components/admin3/`:

| File | Responsibility |
| --- | --- |
| `Admin3Shell.tsx` | frame, sidebar + top bar, gutter tokens, skip link, `/me` identity, support badge poll, stored rail preference (`nk_admin3_sidebar_collapsed`) |
| `Admin3Sidebar.tsx` | eight workspaces, contextual "กำลังดู" block, active workspace auto-expanded, icon rail (md+), off-canvas drawer (< md) with focus trap, Escape, scroll lock, focus return |
| `Admin3TopBar.tsx` | breadcrumbs from the workspace model, menu search, release chip, storefront link, theme, support bell, name + role, awaited logout |
| `NavSearch.tsx` | combobox: Thai/English/hint/URL match, ArrowUp/Down, Enter, Escape, `aria-activedescendant`, role-pruned |
| `shared.tsx` | page header, action bar, status, filter bar, date range, data table, empty/loading/error, queue item, metric with provenance, confirmation dialog, form grid/field, permission note/gate |

`src/lib/adminWorkspaces.ts` owns the model: eight workspaces, 27 destinations,
`visibleWorkspaces(role)`, `workspaceForPath`, `activeDestination`,
`workspaceAriaCurrent`, `admin3Breadcrumbs`, `searchAdmin3`.

Accessibility decisions:

- the drawer is a real modal (`aria-modal`, focus trap, Escape, scroll lock);
- the rail's icon-only links carry `aria-label` from the workspace name, never
  a bare `title`;
- `aria-current="page"` only on the exact destination, `"location"` when the
  user is deeper;
- the skip link is the first Tab stop on every admin page;
- the confirmation dialog is `role="alertdialog"`, names the record and lists
  the consequences, with cancel before confirm in the DOM.

Integration: `AdminShell.tsx` keeps its prop shape and renders `Admin3Shell`.
All existing pages therefore get the new chrome with **no page edits**, and
`AdminSidebar.tsx` / `AdminTopBar.tsx` stay in the tree as the rollback path.

## 5. Verification

| Check | Result |
| --- | --- |
| `tsc --noEmit` | see §5.1 |
| `eslint .` | see §5.1 |
| `vitest tests/admin-3-workspaces.test.ts` | see §5.1 |
| `vitest tests/admin-shell-geometry.test.ts` | updated to scan the Admin 3.0 files too |
| Existing admin suites | unchanged; the classic sidebar/top bar are still the tested modules |
| Storefront | no file under `src/app/(storefront)`, `src/components/home` or `src/components/layout/Facebook*` was touched |
| Desktop + tablet screenshots | `docs/admin-3/evidence/` |

### 5.1 Results (run locally, 2026-12-11)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| `npx eslint src tests --max-warnings=0` | exit 0 |
| `vitest run` on `admin-3-workspaces`, `admin-shell-geometry`, `admin-drawer-a11y`, `admin-nav-sections`, `quality-gates-coverage` | **5 files, 99 tests passed** |
| `GET /admin-3-preview` at 1280 / 1440 / 834 | 200, **0 page errors** at each width |
| `GET /` (storefront) | 200, mobile taskbar still in the HTML |
| `GET /management/dashboard` | 200 |

What this does **not** prove: I did not sign in, so no authenticated page
was opened end to end, and no button on a real workspace was exercised.
The four screenshots are the synthetic harness. Treat “existing pages still
work” as *unchanged code + route coverage proven by test*, not as a click-through.

### 5.2 Evidence

| File | Width | Shows |
| --- | --- | --- |
| `docs/admin-3/evidence/desktop-1280.png` | 1280 × 900 | eight workspaces, breadcrumbs, search, KPI row, table, queue, permission note |
| `docs/admin-3/evidence/desktop-1440.png` | 1440 × 1000 | same view, wider gutters |
| `docs/admin-3/evidence/tablet-834.png` | 834 × 1112 | tablet rail + two-column reflow |
| `docs/admin-3/evidence/tablet-834-collapsed.png` | 834 | collapsed 64 px rail (measured) |
| `docs/admin-3/evidence/confirm-dialog-1440.png` | 1440 | confirmation: target record, consequences, cancel first |

Regenerate with the dev server on `127.0.0.1:3103`:
`node docs/admin-3/tools/capture.mjs`.

### 5.3 Two pre-existing defects the harness exposed (fixed here)

Both were visible on a real admin screen at tablet width, so they blocked the
verification rather than being cosmetic polish:

1. **Storefront phone taskbar over admin.** `MobileBottomNav` is `lg:hidden`
   and fixed to the bottom edge, so between 768–1023 px it painted over the
   admin layout and swallowed clicks — the capture could not press a button.
   Fixed in `globals.css` with `body:has([data-admin]) nav[data-mobile-taskbar]
   { display: none }`. The storefront keeps its taskbar.
2. **`info` status badge was dark-on-dark.** The light-theme admin rule
   `.text-sapphire-200 → --sapphire-700` also matched inside a sapphire-900
   badge, so a "รอส่งมอบ" pill read as near-black on navy. Fixed with a scoped
   override in `globals.css`; the badge keeps light text on its own dark fill.

## 6. Constraints honoured

- No production connection, no Plesk, no deploy, no artifact.
- No database migration; no schema file touched.
- No payment or wallet logic touched. Wallet auto-credit stays OFF; PIX-I05
  stays disabled.
- No new dependency, no new paid infrastructure.
- No real customer data anywhere in the screenshots (synthetic fixtures).
- Unrelated worktrees preserved; `6e4862b` untouched.
- The 2026-12-08 and 2026-12-11 reconciliation limits and the deployment
  prerequisites from the previous phase are unchanged.
