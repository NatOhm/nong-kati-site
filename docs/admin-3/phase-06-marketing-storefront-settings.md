# Admin 3.0 — Phase 06: marketing, storefront, settings and staff

Branch `feature/admin-3.0-foundation`, from `4d27aff` (Phase 05 accepted).
Local only: no production access, no Plesk, no deployment, no migration, no
customer data, no payment-provider call, no email. Previously accepted
workspace designs were not reopened. `docs/admin-3/database-architecture.md`
remains untouched and untracked.

## 1. Marketing workspace — `/management/marketing`

New destination in the การตลาด workspace (`promotions:read`), in the approved
V2 order:

| Section | What it shows |
| --- | --- |
| โปรโมชัน | status (กำลังใช้ / รอเริ่ม / หมดอายุ / ปิดอยู่), discount, scope, minimum spend, Bangkok-time period |
| คูปองส่วนลด | code, status (ใช้ได้ / รอเริ่ม / หมดอายุ / ปิดอยู่ / ใช้ครบแล้ว), discount, minimum spend, usage `x / limit`, per-customer cap, expiry |

The page also prints, from `src/lib/promotions.ts` and not from memory:

- automatic promotions apply without a code and choose the **best single**
  promotion per line;
- a coupon is entered at checkout and subtracted **after** the promotion;
- the total never goes below zero and VAT is derived from the final charge.

Creation, editing, activation, scheduling and deletion stay on
`/management/promotions` and `/management/coupons`, which keep every existing
handler. No discount engine was added and no financial rule was moved.

## 2. Storefront workspace — `/management/storefront`

New destination in the จัดการหน้าร้าน workspace (`settings:read`). Read-only
map over the existing settings endpoints; every card links to the screen that
already owns its save handler.

| Group | Cards |
| --- | --- |
| แบนเนอร์และประกาศ | announcement bar, homepage carousel (`/settings?tab=banner`), promo banner |
| หน้าตาร้านค้า | theme + animation + mascot, product frames (activation, schedule count, override count) |
| เนื้อหาที่ลูกค้าเห็น | FAQ, trust badges, OG share card, patch notes |

Every card states the same four facts: what it controls, where the customer
sees it, whether it is enabled now, and what saving or disabling does. Text
previews exist for the announcement and promo banner; carousel and theme show
counts/current values because a faithful preview would mean re-rendering the
customer storefront, which this phase must not touch.

The page states that it does not redesign the storefront and does not use the
separate Living Hero prototype.

## 3. Business settings — `/management/settings`

The existing nine sections and every save handler are preserved. Only the
presentation changed:

- the section rail is grouped into **งานประจำวัน** (ร้านค้า, ภาษีมูลค่าเพิ่ม,
  การชำระเงิน, แถบประกาศ, แบนเนอร์หน้าแรก, ธีมและแอนิเมชัน) and
  **ขั้นสูงและความปลอดภัย** (อีเมล, ความปลอดภัย, การแจ้งเตือน);
- a related-surfaces panel links to พนักงาน, Audit Log, PDPA, จัดการหน้าร้าน,
  การตลาด and the carousel editor;
- the header still saves exactly one mounted section, and says which one.

No setting was removed. No endpoint changed. Staff management, PDPA and Audit
Log remain their own screens instead of being duplicated inside settings.

## 4. Staff management and permissions — `/management/staff`

Added to the existing staff table (all handlers unchanged):

- a six-role guide with responsibility, accessible workspaces, number of
  non-viewing permissions, and the sensitive actions that require confirmation;
- a per-account **สิทธิ์** dialog with workspace list, viewing permissions,
  modification permissions and restricted/sensitive actions;
- confirmations before role change, deactivate, activate and password reset.
  The dialog names the account, both roles, and the real effect: role change
  and deactivation revoke live sessions; a reset issues a one-time temporary
  password.

Role change, deactivation, activation, unlock and password reset all use the
existing `PATCH/POST /api/v1/admin/staff/:id` handlers. Server guards still
apply: cannot modify self, cannot remove the last active Super Admin, duplicate
email rejected.

Limitations stated in the UI or here, not simulated:

- permissions are role-based only; there is no per-account custom permission;
- no 2FA-reset endpoint exists in this build, so none is offered;
- TOTP material is never rendered; only a “confirmed / not confirmed” mark.

## 5. Sensitive-setting confirmations

`Admin3ConfirmDialog` now guards:

- payment settings save — names the section and its effect on checkout/slip
  review;
- security settings save — names the account-login effect;
- staff role change, deactivate, activate and password reset.

Every dialog lists the target, the consequences, a cancel action first, and
states that nothing has been saved until confirm. Validation and audit logging
inside the existing handlers are unchanged.

Automatic wallet credit remains OFF. PIX-I05 remains disabled. No disabled
capability was activated.

## 6. Navigation compatibility

`/management/marketing` and `/management/storefront` were added to both menu
models (`adminNav.ts` classic tree and `adminWorkspaces.ts` eight workspaces),
and every other destination was left in place.

| Check | Result |
| --- | --- |
| every `/management/**/page.tsx` is a workspace destination | pass (only `/management`, `/management/login`, `/management/dev-seed` excluded by design) |
| every destination exists on disk | pass |
| eight workspaces in the approved order and label | pass |
| each role sees only permitted destinations, and every permitted destination is shown | pass for all six roles |
| deep links (`?tab=`, `?customer=`, `?ticket=`, `?from=ticket`) | preserved; `?tab=payment` and `?tab=security` re-verified |
| sidebar exposes all eight workspace links for Super Admin | pass (45/45 harness) |

Nothing was deleted to simplify navigation. `/management/dev-seed` still 404s
outside development by design and is not a menu destination.

Restricted-role behaviour, verified with the synthetic `finance_viewer`:

| Action | Result |
| --- | --- |
| read promotions, coupons, FAQ, announcement | 403 |
| write announcement | 403 |
| open `/management/marketing` | page explains the missing permission |
| open `/management/storefront` | page explains the unavailable settings |

## 7. Visual consistency

The new pages use `Admin3PageHeader`, `Admin3Status`, `Admin3Metric`-style
figures, shared table/loading/empty/error states and the existing V2 colours.
Headers, primary actions, Thai labels, validation messages and empty states
match the accepted workspaces. Tablet layouts were measured, not assumed.

## 8. Local verification

`node docs/admin-3/tools/verify-phase06.mjs` — **45/45 checks passed** against
`nk-mariadb`, then removed every synthetic row (0 coupons, 0 promotions remain).

Proved:

- a synthetic promotion and coupon can be created, shown with status, validity,
  conditions and usage, then deleted;
- settings persistence is real: the announcement was saved, re-read, reflected
  on the storefront workspace, and restored to its original value;
- FAQ, trust badges, share card, promo banner, product frames and appearance
  each round-trip through their existing save handlers with the loaded values
  (200), so the editors the workspace links to still write;
- the payment confirmation appears, names the effect, and cancels without
  writing;
- staff role guide shows all six roles, the per-account permission dialog shows
  workspaces/view/edit/restricted, and a role change cancelled at the dialog
  leaves the database role unchanged;
- no TOTP secret appears on the staff page or dialog;
- all eight workspace links are present in the sidebar;
- 0 px page overflow at 834 px for marketing and storefront;
- no page errors for owner or restricted role.

Regression: `tsc` 0, eslint 0 on changed files, vitest **168/168** across
`admin-3-workspaces`, `admin-nav-sections`, `admin-authz-matrix`,
`admin-settings-navigation`, `admin-list-surface`, `admin-shell-geometry`,
`admin-live-permissions`, `admin-stored-accounts`, `admin-drawer-a11y`.

Screenshots in `docs/admin-3/evidence/phase-06/`:
`marketing-1440.png`, `marketing-834.png`, `storefront-1440.png`,
`storefront-834.png`, `settings-1440.png`, `settings-confirm-1440.png`,
`staff-1440.png`, `staff-capabilities-1440.png`.

## 9. Remaining backend limitations

- Promotion scope stores product IDs; the marketing hub shows a count, not
  product names, because the list endpoint returns IDs only.
- No draft/publish workflow for banners or content; save is live.
- No settings version history or rollback.
- Confirmation dialogs are a UI safeguard; a direct API call with a valid
  `settings:write` token still writes. Server-side authorization and CSRF are
  unchanged.
- No staff 2FA reset endpoint; no per-account permission overrides.
- No live storefront preview for carousel, theme or frames inside the admin.
- Share-link images may be cached by social platforms after a change.
- The settings rail groups sections only; each section still saves separately.

## 10. Phase 07 acceptance checklist

1. **Deferred Phase 03 operational testing** — complete the fulfilment,
   inventory handoff and delivery checks that were deferred; run
   `verify-phase03.mjs` until the stock-refresh check is stable across repeats.
2. **Recurring stock-refresh timing failure** — reproduce or close the known
   “พร้อมส่ง 0” case after two Quick Add records; decide whether it is UI timing
   or a real stock-count race.
3. **Repeated fulfilment and payment-resume safety** — verify idempotency when
   an operator retries delivery or a customer resumes payment twice.
4. **Financial summary and ledger classification consistency** — keep
   `summarizeRange` and the drill-down on the single `classifyOrderPayment`
   rule; re-run `verify-phase05.mjs`.
5. **Verified versus unverified deposit provenance** — confirm every deposit
   shows its evidence and that unverified value is never counted as money in.
6. **Refund consequences and duplicate prevention** — re-check wallet-vs-bank
   wording, code void, no stock return, and the `ALREADY_REFUNDED` refusal.
7. **Restricted-role authorization** — repeat the 403 matrix for all six roles,
   including marketing and storefront reads added in this phase.
8. **Full navigation and feature compatibility** — run the workspace/nav tests
   and click through all eight workspaces on desktop; confirm no route was
   dropped and every deep link still lands.
9. **Actual employee usability testing** — have real staff complete the routine
   tasks (create a promotion, change an announcement, find a staff permission,
   read a finance total) without coaching.
10. **Phase 06 UI confirms** — confirm that payment/security saves and staff
    changes are understood as confirmations, not immediate actions.

## 11. Commands

```
node docs/admin-3/tools/verify-phase06.mjs        # 45/45, cleans up after itself
npx tsc --noEmit
npx eslint src/app/management/marketing/page.tsx src/app/management/storefront/page.tsx \
  src/app/management/settings/page.tsx src/app/management/settings/shared.tsx \
  src/app/management/staff/page.tsx src/lib/adminNav.ts src/lib/adminWorkspaces.ts
npx vitest run tests/admin-3-workspaces.test.ts tests/admin-nav-sections.test.ts \
  tests/admin-authz-matrix.test.ts tests/admin-settings-navigation.test.tsx
```

Local preview: http://127.0.0.1:3103
