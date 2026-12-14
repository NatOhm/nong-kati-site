# Package C — acceptance record (2026-12-14)

Branch `feature/package-c-storefront-optimization`, built on the Build 766 source
`c9f8fc6`. Nothing here is deployed: production stays on Build 766 until the
owner authorises a release.

## 1. Ancestry

- `origin/master` (`afdb89a`, Package B: "let Plesk own slip retention and the
  media sweep") is an **ancestor** of this branch after the merge commit — the
  per-commit check is `git merge-base --is-ancestor afdb89a HEAD`.
- The Package C commit touched no `.github/workflows/**` file, so the merge
  applied exactly the Package B change and nothing else:
  `.github/workflows/prod-health-monitor.yml` no longer calls
  `internal/settings/slip-retention` or `internal/media/sweep?apply=1`.
- GitHub keeps what it owns: the 10-minute tick (expiry, promotions expiry,
  email-outbox drain, slip recheck), the daily tick, the health/restart check,
  the sellable-stock check and the dead-man's-switch ping.
- The daily storage jobs therefore have one owner — the Plesk task described in
  `docs/production-health-monitoring.md` — and `tests/housekeeping-cron.test.ts`
  H3 now fails the build if either path is called from GitHub again.
- **`6c06745` on the local `master` ref is not an ancestor, and it is not lost.**
  Its behaviour (a bank delay is `SLIP_DELAYED`, not "invalid or used") is
  present in the Build 766 line: `SLIP_DUPLICATE`/`SLIP_DELAYED` appear in
  `src/app/api/v1/payments/slip-verify/route.ts` at `c9f8fc6`. Local `master` is
  55 commits behind `origin/master` and carries that one commit on an older
  base; merging it would have re-introduced superseded slip code, so it was left
  where it is.

## 2. The five failing unit tests

Run twice with the same command and the same environment — once in a clean
worktree at `c9f8fc6` (Build 766 source, no Package C files) and once on the
candidate. **Both runs: 5 failed | 1861 passed | 16 skipped (1882)**, and the
five failures are the same five:

| Test | Why it fails on Build 766 too |
| --- | --- |
| `admin-operational-surface.test.tsx` — keeps the resend flow for a pending-delivery order | waits for a button named `ส่งโค้ดอีกครั้ง`; the order panel now renders `ส่งสินค้าครั้งแรก` |
| `admin-operational-surface.test.tsx` — submits the refund draft for a completed order | same stale admin label |
| `colour-utilities-resolve.test.ts` — CU1 | `border-l-` / `hover:bg-crimson-600` resolve to no rule in the Admin 3.0 stylesheet |
| `order-status-labels.test.ts` — G1 | a management page still declares its own Thai label for a known order status |
| `typography-integration.test.ts` — D · the role split · approved hero copy | expects `<span className="nk-t-keep">ฟังเพลง</span>` inside `HeroStage.tsx`; the hero now paints the approved GT-01 lettering and keeps the words in an `sr-only` `<h1>` |

`typography-integration` was checked most carefully because Package C changes
storefront typography: the failing assertion is about hero copy markup, not
about which element carries `nk-type`, and it fails identically with the
Package C files absent. **Package E owns all five.**

## 3. Browser verification (isolated database, production build)

Environment: `nk_e2e_pkgc` on the local MySQL (only `nk_e2e*` names are
accepted), fixtures from `e2e/global-setup.ts`, `next start` on
`http://127.0.0.1:4200`.

### Regressions Package C introduced — both corrected

1. **Breadcrumb accessible name.** The `<nav>` had been renamed to
   `aria-label="breadcrumb"`, which broke
   `e2e/touch-targets.spec.ts` ("audit round 5: breadcrumb, chips, availability
   filter …"), the only caller of `nav[aria-label="Schema.org breadcrumb"]`.
   The name is restored; the structural fix (`<ol>` whose items are `<li>`, the
   chevron `aria-hidden` and inside its own `<li>`, no `aria-current` on the
   last crumb) stays. After the fix: 20/20 touch-target tests pass on
   `iphone-safari` + `android-chrome`, and the breadcrumb reports
   `{label: "Schema.org breadcrumb", listItems: 2, straySvgDirectChildren: 0,
   currentMarkers: 0}`.
2. **Typography token scope.** With `nk-type` on `<html>`, the shell's
   `<body class="font-ui">` started matching `.nk-type .font-ui` while
   `--nk-font-ui` was only declared on `.nk-type:not(html)` — an invalid
   `font-family`, so every shell paragraph fell back to the OS stack. The
   tokens now live on `.nk-type` (they inherit); `overflow-x: clip` and the
   `font-family` stay on `.nk-type:not(html)`. Measured after the fix:
   body `NK Anuphan`, `main`/taskbar/footer `NK Anuphan`, product `<h1>`
   `NK Playpen Thai`, and the storefront requests only
   `anuphan-400-700.woff2` + `playpen-sans-thai-600-700.woff2`
   (+ JetBrains Mono on a product page).

### Failures that are identical on Build 766

Run against `c9f8fc6` (same database, same fixtures): 13 failures on the
candidate, and every one of them reproduces on the baseline.

- `responsive-a11y.spec.ts` "first-viewport contract" ×6 (chromium, android,
  iphone): `assertApprovedBand` compares the category heading position with the
  trust-band height. The band heading is drawn by GT-03 lettering with an
  `sr-only` `<h2>`, so the measured gutter is the artwork's height (410px) and
  can never satisfy `trust + 48`. Fails on `c9f8fc6` with the same numbers
  (hero 57+304, trust 361+124, heading 771).
- `order-refund-resend.spec.ts` ×4 and `admin-search-history-reveal.spec.ts` ×1:
  stale admin copy/placeholder (`ค้นหาอีเมล หรือชื่อ...`,
  `ต้องกรอกหมายเลขอ้างอิงการคืนเงินจากเกตเวย์`, `บันทึกการคืนเงินแล้ว`). They fail
  the same way on the baseline.

Everything else passed: 276/300 in the full suite before the two fixes above,
and the a11y/contrast set (contrast, landmarks, duplicate ids, hardcoded white,
disabled state, overflow/keyboard, nav controls, responsive a11y, touch targets,
smoke, iOS Safari) after them.

### Visual evidence

`tmp/shots/` (not committed — the folder is gitignored):

- `admin-01-dashboard.png`, `admin-02-orders.png`, `admin-03-products.png` —
  admin typography and navigation. `html` carries `nk-admin` only, the
  `[data-admin]` scope keeps `NK Anuphan`, and the Mitr/Noto preloads still ship
  there.
- `mobile-01-home-consent-light.png` — first visit: consent strip in flow, the
  taskbar and the floating LINE / scroll-top controls all yield
  (`html[data-consent-open='1'] [data-nk-fab]`).
- `mobile-02-home-light.png`, `mobile-03-home-dark.png` — Thai typography and
  the sticky navbar in both themes.
- `mobile-06-checkout-stepper.png` — "ขั้นตอนที่ 1 จาก 3" and the
  "ดำเนินการต่อ — ไปชำระเงิน" CTA.
- `mobile-07-breadcrumb.png` — the corrected breadcrumb.

**Mobile sticky buy bar:** present and correctly positioned (rect `top: 709`,
`height: 71` in an 844px viewport, fixed above the taskbar) and identical on
Build 766. On the short fixture product the footer (`.z-50`) paints over it at
the only scroll position where it appears, so it could not be photographed; that
layering is unchanged by Package C and is recorded for Package E.

## 4. Performance

Package C's accepted measurement stands: homepage LCP 5.70 s → 3.39 s (iPhone 13,
1.6 Mbit/s, 150 ms RTT, 4× CPU, median of runs). No further work was done to
reach 2.5 s. Future opportunities, in order: Thai-safe font subsetting (the
Playpen file is 219 KB), initial JavaScript reduction, provider-tree
optimisation, stylesheet delivery.

## 5. Production catalogue (data, not code)

Measured from production on 2026-12-14:

- `https://nongkatistore.com/search` lists **23** products.
- `https://nongkatistore.com/search?available=1` lists **1** — `/product/kati-test-booc`.

That filter is `AVAILABILITY_FILTER` in `src/lib/data.ts`: an active variant with
`stock > 0` **and** at least one `available` gift code — the same definition the
sellable-stock monitor uses. So production currently has **one sellable
product, and it is the synthetic test product**: unpublishing it without
restocking would leave **zero sellable products** and the monitor would (rightly)
go red.

Correction path, no application change — see
`docs/storefront-catalogue-data-corrections.md`: restock a real product first,
then unpublish/unfeature `kati test` and remove or repoint the announcement
"kati test only — กดซื้อเลย!". Not applied: production data needs the owner's
authorisation.
