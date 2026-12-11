# Admin 3.0 — visual pass against the approved V2 prototype

Date: 11 December 2026
Baseline: `84296c0` (`feature/admin-3.0-foundation`)
Reference: `docs/admin-3/references/` (the package transferred by Codex)

This pass compared the Admin 3.0 shell with the approved V2 prototype
(`Nong-Kati-Admin-3-V2.html` and its 1440, 1280 and 820 screenshots). It changed
presentation only. No route, permission, query or test behaviour changed, and
the `/me` role rule is untouched.

## What was compared

| Item | Prototype | Before | After |
|---|---|---|---|
| Canvas / paper / rail | `#f8f5ef` / `#fffdfa` / `#f2ebe0` | `#f7f1e9` / `#fffdf9` / `#f5e8d9` | prototype values |
| Text tones | cocoa `#30251f`, secondary `#695d53` | `#3a2a18` / `#7a5b36` | prototype values |
| Border | `#e8dfd3` | `#e8dac4` | prototype value |
| Rail / collapsed rail / bar | 222 / 66 / 65 px | 232 / 64 / 60 px | prototype values |
| Page padding | 27 px | 24 px | 27 px |
| Rail brand | 36 px mascot on a cream plate, name, `จัดการร้านค้า`, no divider | 32 px mark, no subtitle, divider under the row | prototype |
| Rail item | 15 px, 600, 8 px radius, 5 px gap; active `#ecd9c5` on `#733511` | 14 px, peach active surface | prototype |
| Rail toggle | top bar, left of the breadcrumb | bottom of the rail | prototype |
| Top bar surface | paper | canvas | paper |
| Top bar controls | 35 px outlined squares on paper | borderless ghost icons | outlined squares |
| Account | avatar + role | text block, no avatar | avatar + name + role |
| Page title | 34 px, -0.55 px track | 24 px | prototype |
| Metric value | 29 px tabular | 24 px | prototype |

## Deliberate differences left in place

- The rail keeps a chevron on each workspace. The prototype links straight to a
  workspace; Phase 01 also opens the destinations inside it, and that control
  must stay visible.
- The top bar keeps theme, storefront, sign-out and the build chip in the rail
  footer. The prototype has no such controls. They keep the same square shape
  so the row reads as one set.
- Role names stay in English (`Super Admin`). The prototype prints Thai role
  names; that is a product term decision, not a layout one.
- Workspace bodies (queue rows, metric icons, table styling) are Phase 02.

## Evidence

`docs/admin-3/evidence/`: `desktop-1440.png`, `desktop-1280.png`,
`tablet-834.png`, `tablet-834-collapsed.png`, `confirm-dialog-1440.png`.

Compare each with `docs/admin-3/references/V2-Dashboard-1440.png`,
`V2-Dashboard-Tablet-820.png` and `Inventory-1280.png`.

## Checks

- `tsc --noEmit` — 0 errors.
- `eslint src/components/admin3` — 0 warnings.
- `vitest run tests/admin-shell-geometry.test.ts tests/release-badge.test.ts
  tests/admin-drawer-a11y.test.tsx` — 41/41 passed. The geometry gate now pins
  the prototype numbers.
- `node docs/admin-3/tools/verify-me-failure.mjs` — 7/7 passed; the shell still
  never paints an unverified role.
- `node docs/admin-3/tools/capture.mjs` — 5 screenshots, 0 page errors. The
  harness now signs in with the local synthetic owner account, because the rail
  only appears after `/me` verifies a role.
