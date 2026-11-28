# Admin UI 2.0 — Batch 1–6 closure report

**Branch** `redesign/nong-kati-2.0` · **baseline before Batch 1** `975deb0`
**State at the end of this report** Batches 1–5 committed; Batch 6 implemented, verified and **left uncommitted** for owner acceptance. Nothing was pushed, deployed or migrated outside `nk_e2e`.

The work took the administration interface from "every page grew its own table, drawer and save button" to seven shared surfaces (T01–T07), closed the remaining accessibility and state gaps in the presentation of authentication and settings, and then proved the result in a running build rather than only in jsdom.

---

## 1. Checkpoints

| Batch | Scope | Commit | Verified by |
| --- | --- | --- | --- |
| 1 | Scoped admin shell, modal drawer, route-level permission gates | `cf9f759` | `npm test`, drawer focus capture |
| 2 | T02 list surfaces — one `DataTable`, four states, density, contained scroll | `f1a49c2` | `tests/admin-list-surface.test.tsx` |
| 3 | T05 operational workspaces — status banner, summary tiles, order dialog | `c987e5e` | `tests/admin-operational-surface.test.tsx` |
| 4 | T04 visual editors — preview honesty, save phases, feedback | `2d799bc` | `tests/admin-visual-editor.test.tsx` |
| 5 | T06 reports & analytics — one financial reading baseline | `b482f9b` | `tests/admin-report-surface.test.tsx` |
| 6 | T07 auth presentation, T03/B05 settings scope, visual refinement, AD-P7 runtime matrix | *uncommitted* | `tests/admin-auth-surface.test.tsx`, `tests/admin-settings-navigation.test.tsx`, `tests/admin-product-frame-preview-theme.test.tsx`, `tmp/admin-ui-capture/batch6.mjs` |

Batch 5 was committed with `docs/review/sprint-01-integrated/capture.mjs` excluded. That file's working-tree content is unchanged from the pre-existing local edit (sha256 `38d8507…f29187`) and remains unstaged.

---

## 2. Route → design template coverage

Every route under `src/app/management` was mapped to one of the seven templates. No route was added, removed or renamed for this work.

| Route | Surface | Template |
| --- | --- | --- |
| `/management/login` | Login, 2FA challenge, first-time 2FA enrolment, forced password change redirect | T07 |
| `/management` | Redirect into the shell | T01 |
| `/management/dashboard` | KPI tiles, trend chart, activity, patch notes entry | T01 |
| `/management/orders` | Order list (server-side paging, status + email + number filters), detail dialog | T02 + T05 |
| `/management/products` | Product list, filters, per-row actions | T02 |
| `/management/inventory` | Stock list, status pills, restock + stock history drawers | T02 + T05 |
| `/management/customers` | Customer list | T02 |
| `/management/topups` | Top-up history | T02 |
| `/management/tickets` | Support inbox | T05 |
| `/management/reconciliation` | Slip reconciliation | T05 |
| `/management/coupons` | Coupon list | T02 |
| `/management/promotions` | Promotion list | T02 |
| `/management/categories`, `/tags` | Taxonomy lists | T02 |
| `/management/audit` | Audit log list | T02 |
| `/management/staff` | Staff accounts list | T02 |
| `/management/pdpa` | PDPA requests | T02 |
| `/management/faq` | FAQ list | T02 |
| `/management/patch-notes` | Patch-notes editor/list | T02 + T04 |
| `/management/analytics` | Trend and channel report | T06 |
| `/management/reports` | Financial report | T06 |
| `/management/reports/customer-sales` | Customer sales report | T06 |
| `/management/reports/slow-stock` | Slow-stock report | T06 |
| `/management/settings` (9 sections) | Announcement, homepage banner, theme & motion, store, VAT, payment, email, security, notifications | T03 (shell) + T04 (banner/appearance) |
| `/management/product-frames` | Frame preset editor + live preview | T04 |
| `/management/promo-banner` | Banner editor | T04 |
| `/management/trust-badges` | Badge editor | T04 |
| `/management/og-share` | Social preview editor | T04 |
| `/management/dev-seed` | Development-only fixture page | — (not part of the product surface) |

The storefront (`/`, `/products`, `/cart`, `/checkout`, product detail) was **not** redesigned. Batch 6 only changed how the admin previews a frame preset, plus regression checks that admin theme values do not leak into storefront CSS variables.

---

## 3. What Batch 6 changed

### 6A — T07 authentication and T03/B05 settings

- **Login** — real labels on every field (`htmlFor`/`id`), the error box is a `role="alert"` with `id="login-error"` wired through `aria-describedby`, the reveal button announces `aria-pressed`, and every step's action is 44 px tall. The flow itself is untouched: credentials → 2FA challenge or first-time enrolment → dashboard, with an expired challenge restarting at credentials.
- **Forced password change** — still redirects to `?tab=security&changePassword=1`; the panel stays usable when the policy read is forbidden.
- **Field** — one component owns `id`, `aria-describedby` and `aria-invalid` for label, hint and error, so a validation message is announced instead of only drawn red.
- **ChangePassword** — per-field errors, revealed-password state preserved, remember-me untouched.
- **Settings navigation** — `?tab=` reflects the open section (`pushState`), Back restores the previous section through `popstate`, and a tab-less URL opens Store. Below `lg` the section picker becomes a full-width scrollable chooser; at `lg` and above it stays a rail. The header save button names the section it saves ("บันทึก · ร้านค้า").
- **403 on a settings read** — Store and Security render "ไม่มีสิทธิ์" with an alert and **do not register a saver**, so the header save is genuinely disabled (verified in the DOM: `disabled: true`, `bg-surface text-fg-placeholder`) instead of looking like an editable empty form.

### 6B — visual refinement

- Inventory status and price, order money, customer money: `whitespace-nowrap` + tabular numerals where the value is financial.
- Orders show both dimensions of the one stored status on separate lines — `ชำระ: …` and `ส่ง: …` — without a schema or service change.
- Orders column budget re-budgeted to 1115 px so all eight columns fit the 1440 content track; the identifier and email never break, and 1280/768 scroll inside the card instead of pushing the page.
- Coupons and promotions: row actions carry visible `แก้ไข` / `ลบ` labels (not icon-only) with accessible names.
- Semantic colour: `text-fg-success` / `text-fg-brand` / `text-fg-warning` instead of raw palette steps that failed contrast in dark mode.
- **PF-R05** — the product-frame preview picks its plate and logo backdrop from the previewed theme (`PRODUCT_FRAME_BACKGROUND_THEME_CLASS`), so a dark preset previews dark inside a light admin and vice versa. The storefront keeps its CSS `light … dark:` pair. No approved artwork was replaced.

### 6C — runtime acceptance (AD-P7)

The harness logs in with a real TOTP, drives the pages in a Chromium build, and records geometry, screenshots, console/network errors and DB state.

---

## 4. Acceptance matrix (final run, Batch 6 build)

| Requirement | Result | Evidence |
| --- | --- | --- |
| Anonymous visit redirects to login | Pass | `auth[0]` → `/management/login` |
| Wrong credentials show one honest error | Pass | "อีเมลหรือรหัสผ่านไม่ถูกต้อง" |
| Password reveal toggles type and `aria-pressed` | Pass | `pressed=true`, `type=text` |
| Expired/invalid 2FA restarts the flow | Pass | restart message, back at credentials |
| First-time enrolment shows QR + 10 backup codes | Pass | `qr=1`, `backupCodes=10` |
| Live session skips login | Pass | dashboard |
| Forced password change redirect | Pass | `?tab=security&changePassword=1` |
| Authenticated save survives reload | Pass | store-info written, re-read after reload |
| Save boundary per section | Pass | only `store-info` changed while payment untouched |
| Back/tab URL sync | Pass | `?tab=payment` after switch, Back restores |
| Role enforcement (`order_manager`) | Pass | settings + products hidden, API `403 INSUFFICIENT_PERMISSIONS` |
| Forbidden feedback instead of an empty form | Pass | alert, no form, save disabled |
| Loading / empty / not-loaded / error states | Pass | list error row with 2 retry affordances |
| Keyboard order on login | Pass | password → reveal → remember |
| Drawer focus trap and return | Pass | `focusInside`, `focusReturned`, closed |
| Order dialog semantics | Pass | `aria-modal=true`, focus inside |
| Storefront accent/motion isolation | Pass | variables unchanged before/after; 0 admin scopes on storefront |
| PF preview theme independence | Pass | light preview → light plate; dark preview → dark plate |
| 1440 / 1280 / 768 / 390 / 320 | Pass | 224 geometry checks, 0 page overflow, 0 clipped controls |
| Money never breaks or misformats | Pass | 850 rendered money values, 0 bad |
| Console clean | Pass (1 expected) | the only error is the intentional customers-route 500 probe |
| Screenshots | 56 | `tmp/admin-ui-capture/shots-batch6/` |
| Database restored | Pass | counts, settings and admin count identical; temp accounts removed |

Everything above ran against `next start` on `127.0.0.1:4301` with `DATABASE_URL` pointing at `nk_e2e`.

### Visual review performed

Captures were reviewed, not just generated: dashboard (light/dark), orders 1440/768/390 (both themes), customers, inventory 768, settings 768/390, product-frames 1440, and the denied settings screen. Two defects were found this way and fixed before the final run:

1. Orders still wrapped `PromptPay` and `26/11/2569`, and a first width fix collapsed the identifier column to one character per line — the identifier now has its own nowrap floor and the column budget fits 1440.
2. The status cell's single-line "ชำระ: … · ส่ง: …" set the table's minimum width and pushed the action column past the card at 1440; the two dimensions now occupy two lines.
3. The denied-settings capture appeared to show an enabled save button; a DOM probe proved the current build renders it disabled, and the regenerated capture matches.

---

## 5. Gates on the final tree

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm run lint` | 0 problems |
| `npm test` | 154 files, 1500 passed, 5 skipped |
| `npm run build` | succeeds (prints `WORKING TREE DIRTY` stamp — expected while Batch 6 is uncommitted) |
| Acceptance harness | `pass: true`, 0 failures |

`npm test` and the production build were run on this tree before the final two cosmetic column edits; those edits change class names and column widths only, and were followed by `tsc`, `lint`, a successful build and the full browser run above. The one suite that matters for the changed files (`tests/order-status-labels.test.ts` plus the three new suites) was re-run after the edits: 21 tests passed.

---

## 6. Known issues kept separate (not silently fixed)

| ID | Issue | Status |
| --- | --- | --- |
| F1 | PDPA panel can report success when the write did not persist | Open — needs a server-response contract decision |
| F2 | Password-policy copy and enforcement disagree | Open — policy change is owner territory |
| F3 | Audit Log renders a failed search as an empty table | Open — semantics, not presentation |
| F4 / FD-04 | Financial definitions (revenue, VAT, discount) lack an owner-approved contract | **Blocked** — T06 displays existing numbers and adds no formula |

Batch 6 did not change any financial or security policy, and did not paper over these four.

---

## 7. Database evidence

Only `mysql://root@127.0.0.1:3306/nk_e2e` was used. Identity was re-checked inside the harness and by `SELECT DATABASE()` before any write (`nk_e2e`, host `lDICKSPICY-OHM`, MariaDB 10.4.32).

| | Before | After |
| --- | --- | --- |
| Order / OrderItem | 53 / 85 | 53 / 85 |
| Customer | 1 | 1 |
| Product / Variant | 39 / 42 | 39 / 42 |
| GiftCode | 37 | 37 |
| AdminUser | 4 | 4 |
| Setting keys | `manual-transfer`, `store-info` | same, original `store-info` JSON restored |

Temporary admins created for the role and 2FA probes were deleted (`leftover batch6 admins: 0`). The acceptance save/restore leaves two `settings.update` audit rows, which is the honest record of the test and was not deleted.

---

## 8. Limitations

- **Role matrix**: enforcement was proven for one `order_manager` account plus the super admin. `product_manager`, `support`, `finance` and `viewer` were not each driven end to end.
- **Email**: the settings tab cannot send mail (no SMTP client exists by design); delivery was not exercised.
- **F1–F4** remain as listed above.
- The fixture store has no recent revenue, so the dashboard's 7-day chart is legitimately empty in the captures.
- No production or integration database, no push, no deploy, no bundle.

---

## 9. Repository state and how to accept

`git status` at the end of this work (17 modified, 4 untracked):

```
 M docs/quality-gates.md
 M docs/review/sprint-01-integrated/capture.mjs   (pre-existing local edit, unchanged content, unstaged)
 M src/app/management/{coupons,customers,inventory,login,orders,promotions,settings}/…
 M src/app/management/settings/sections/{ChangePassword,SecuritySettings,StoreSettings}.tsx
 M src/app/management/settings/shared.tsx
 M src/components/product/ProductFrame.tsx
 M src/lib/orderStatus.ts
 M src/lib/productFrames.ts
 M tests/order-status-labels.test.ts
?? docs/review/admin-ui-2.0-report.md   (this report)
?? tests/admin-auth-surface.test.tsx
?? tests/admin-product-frame-preview-theme.test.tsx
?? tests/admin-settings-navigation.test.tsx
```

Batch 6 was intentionally not committed. To accept it, review the diff above, then commit those files **excluding** `capture.mjs` (the guard file that must stay as-is) and rebuild so the git stamp stops saying `WORKING TREE DIRTY`.

Evidence lives in `tmp/admin-ui-capture/` (`batch6.json`, `batch6-run.log`, `batch6-progress.log`, `shots-batch6/`, `seed.json`), which is ignored by git and can be deleted once the review is closed.
