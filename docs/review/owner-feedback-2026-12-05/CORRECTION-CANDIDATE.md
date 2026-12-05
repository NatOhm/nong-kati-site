# Owner feedback round — consolidated correction candidate

## 1. Candidate identity

| | |
| --- | --- |
| Branch | `fix/2.0-owner-feedback` |
| Base | annotated tag `release-candidate-2.0-build722` → commit `1571fd4` (both tags left exactly where they were: RC-722 still resolves to `1571fd4`, acceptance-719 to `65cf3d9`) |
| Code HEAD (the commit the runtime stamps) | `fce2bdc` |
| Branch tip | this report's commit — documents and screenshots only, no source change after `fce2bdc` |
| Runtime build | **Build 729** · `buildId 7YNFK7fZXtFeyKkXfM3HX` · `gitSha fce2bdc0bb871862507f998c08209b7058aab31d` |
| Build stamp source | `npm run build` on a clean tree — the stamp line printed no `-dirty` suffix |
| Worktree | `tmp/nk2-corrections` (built and served from its own `node_modules` junction) |

Commits on top of the frozen candidate:

```
fce2bdc fix(hero): hold the app marks until the theme is known
d48ecf4 docs(review): correction evidence screenshots and refreshed type sheet
f8a79ce fix(hero): let the section match its painting at large widths
9919c04 docs(review): typography comparison sheet for the owner feedback round
388e5ba test(gates): follow the composition and coupon route the correction introduced
548ad55 fix(storefront): owner feedback round — hero composition, nav, coupons, type
```

No push, no deployment, no production data touched. Build 722 on `127.0.0.1:4200` is still
running untouched, and was used for every "before" capture below.

---

## 2. What the owner reported, and what actually caused it

### A. Hero mascot and app tiles sat in the wrong place

**Cause.** The mascot button and the four streaming badges were positioned against the
*hero section* (`top: 20%`, `left: 57.5%`) while the painting is a background image inside
that section. The section is taller than the painting whenever the copy column needs the
room, so every offset pointed somewhere else — and the two paintings place the character in
different spots (≈69% of the frame in Cozy Day, ≈74% in Movie Night), so one set of numbers
could not be right in both themes. The click target was also a fixed 288×288 square that
usually landed beside her, and its `rounded-full` produced the "circular outline" the owner
saw on a mouse click.

**Fix.** A dedicated composition layer, `.nk-hero-art`, reproduces the painting's own box
(`width: 100%` + the art's `aspect-ratio`, per theme: 780/674 Cozy Day mobile, 780/750 Movie
Night mobile, 1536/630 both desktops). Tiles and the mascot target are now placed as
percentages *of that box*, so they travel with the character at every width. Offsets were
read off a 10% grid laid over all four paintings. The target box is the character's own
withers-to-paws rectangle (338×390 at 1440 light, 288×348 dark, 117×142 / 125×161 at 390),
not a square; the `rounded-full` and the Tailwind outline utilities are gone.

Keyboard focus is preserved and now honest: 3px ring + soft halo hugging that same box
(`rgb(247, 148, 29)` light, `rgb(255, 215, 170)` dark), painted on `:focus-visible` only, so
a mouse click shows nothing.

| Before (722) | After (729) |
| --- | --- |
| ![before 1440 light](before-hero-1440-light.jpg) | ![after 1440 light](hero-1440-light.jpg) |
| ![before 1440 dark](before-hero-1440-dark.jpg) | ![after 1440 dark](hero-1440-dark.jpg) |
| ![before 390 light](before-hero-390-light.jpg) | ![after 390 light](hero-390-light.jpg) |
| ![before 390 dark](before-hero-390-dark.jpg) | ![after 390 dark](hero-390-dark.jpg) |

Tablet, where the two columns compete hardest: ![1024 light](hero-1024-light.jpg)
![1024 dark](hero-1024-dark.jpg)

Keyboard focus on the character: ![mascot focus](hero-mascot-keyboard-focus-1440.jpg)

Measured hit box (Chromium, candidate build):

| Width | Light | Dark |
| --- | --- | --- |
| 320 | 96×116 at 163,115 | 102×132 at 154,103 |
| 390 | 117×142 at 199,128 | 125×161 at 187,113 |
| 1024 | 241×277 at 589,74 | 205×248 at 650,101 |
| 1440 | 338×390 at 828,80 | 288×348 at 914,118 |
| 1920 | 451×520 at 1104,87 | 384×465 at 1219,138 |

Artwork, character identity, colours and the approved phone composition were not
regenerated or re-cropped.

### B. Typography was inconsistent

**Cause.** `/account/*` renders in its own layout, which never carried the `nk-type` shell,
so the account pages fell back to legacy Noto Sans Thai Looped while every storefront page
used the approved pairing. Separately, five storefront elements declared weight 800, which
neither Playpen Sans Thai (600–700) nor Anuphan (400–700) ships: `font-synthesis: none`
painted them at 700 while the CSS named a weight no file contains.

**Fix.** `nk-type` on the account layout's mains and container; every 800 is now 700. The
approved pairing is unchanged and nothing was globally flattened to one family:
**Playpen Sans Thai** for expressive headings and character-led copy, **Anuphan** for
functional text, navigation, prices, descriptions and controls.

Full comparison sheet (families per surface, weights, live text roles, and the list of baked
lettering that must stay artwork): [`typography-comparison.md`](typography-comparison.md).

### C. Account and coupon controls

**Cause.** The drawer's coupon row linked to `/account/coupons`, **which does not exist** —
the page is `/account/codes`. Every tap from the drawer 404'd. Reproduced by clicking the
visible control on Build 722, not by calling the API.

**Fix.** The href now points at the real page. No page was invented, no auth bypassed:
signed out, the row lands on `/account/login?next=%2Faccount%2Fcodes`, exactly like the
other account rows.

Account pages after the type fix (both captured signed out, guard intact):
![account login](account-login-1440.jpg) ![codes guard](account-codes-guest-guard-1440.jpg)

### D. Hamburger menu

**Cause.** One drawer implementation served both breakpoints: it opened at `x=0` from a
right-hand trigger on desktop, and on phones it was neither right-anchored nor
focus-managed.

**Fix — desktop (≥1280).** The trigger now opens a compact overflow dropdown anchored to
it, holding only the six secondary destinations (สินค้าแนะนำ, รายการโปรด, คำสั่งซื้อของฉัน,
ติดตามคำสั่งซื้อ, โค้ดส่วนลดของฉัน, ช่วยเหลือ). The five primary destinations stay in the
navbar and are **not** duplicated.

![desktop dropdown](desktop-overflow-dropdown-1440.jpg) ![closed, focus on trigger](desktop-dropdown-closed-focus-1440.jpg)

**Fix — phone.** The drawer is anchored to the right edge, keeps the bottom nav and the
`safe-area-inset-bottom` padding, and both breakpoints share: outside click closes, Escape
closes, focus returns to the trigger, `aria-expanded` + `aria-controls` are wired, and body
scroll is locked while open. The drawer id comes from `useId()` in the layout and is passed
down, so there is no literal id to collide with a second instance.

![drawer light](mobile-drawer-390-light.jpg) ![drawer dark](mobile-drawer-390-dark.jpg)

The admin rail keeps its own left-anchored panel (`.drawer-panel`); the storefront drawer is
a separate class pair (`.drawer-panel-right*`) so the two behaviours cannot drift back into
one.

---

## 3. Two defects found while verifying (fixed rather than shipped)

1. **The painting was clipped at large widths.** The composition layer is measured against
   the artwork's box, and the section's `min-height` was capped at 760px — at 1920 the
   section was 28px shorter than the painting, cutting the bottom of the scene while every
   offset still pointed at the full image. The floor is now the painting's own aspect
   (`max(330px, 100vw × 630/1536)`), so section and art match exactly (591/591 at 1440,
   788/788 at 1920).
2. **Dark hero shifted on first paint.** Because the badges now use per-theme offsets, and
   `/theme-init.js` is an external file (the enforced nonce CSP forbids inlining it), the
   dark hero painted them at Cozy Day positions for a frame and then moved them — 0.0477
   CLS at 1440 dark. The badges are decoration (`aria-hidden`, no layout of their own), so
   they hold invisible until `data-theme` exists and never move; `@media (scripting: none)`
   reveals them so a no-JS visitor still sees them.

---

## 4. Verification

All results below are from **Build 729 / `fce2bdc`**, clean tree.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean (exit 0) |
| `npm run lint` | clean (exit 0) |
| `npm run test` | **173 files passed**, 4 skipped · **1758 tests passed**, 16 skipped · 0 failed |
| `npx playwright test` (full suite, 2 device profiles) | **268 passed**, 0 failed, 10 skipped (8.8 min) |
| New `e2e/nav-controls.spec.ts` | 8/8 — dropdown contents, anchor position, drawer edge, outside click, Escape, focus return, `aria-expanded`, scroll lock |
| Focused account/coupon checks | drawer row → `/account/codes`; signed out → login with `next`; `/account/login` and `/account/codes` now render NK Anuphan |
| Runtime stamps | `/api/v1/version` → `buildNumber 729`, `buildId 7YNFK7fZXtFeyKkXfM3HX`, `gitSha fce2bdc…` (no `-dirty`) |

The 10 skips are pre-existing `test.skip` annotations, not filtered failures: the five
keyboard-only traversal cases in `responsive-a11y.spec.ts` and the iOS picker case in
`ios-safari.spec.ts`, each on both device profiles.

Four source gates had encoded the *old* implementation (a single 66% phone mascot width, the
art-after-CTA ordering, a literal drawer id, the `/account/coupons` href). They were
rewritten to assert the new contract — art box plus per-theme character box, `useId`-derived
drawer id, "any route to the coupon listing" — so the invariants they exist for still fail
loudly if broken. No assertion was deleted or loosened to make a red test green.

### Responsive sweep, both themes (`tmp/audit/responsive-729.json`)

320 / 360 / 390 / 430 / 768 / 1024 / 1280 / 1440 / 1920 in light and dark: **no element
clipped, no horizontal scroll**, section and art box identical, and CLS:

| Width | Light | Dark |
| --- | --- | --- |
| 320 | 0.0000 | 0.0007 |
| 360 | 0.0000 | 0.0009 |
| 390 | 0.0000 | 0.0098 |
| 430 | 0.0000 | 0.0123 |
| 768 | 0.0010 | 0.0040 |
| 1024 | 0.0000 | 0.0047 |
| 1280 | 0.0017 | 0.0076 |
| 1440 | 0.0000 | 0.0000 |
| 1920 | 0.0006 | 0.0000 |

Worst case **0.0123**, well inside the 0.10 budget (Build 722 baseline measured 0.000–0.002,
so this is not a hidden regression).

---

## 5. Deliberately untouched

- Artwork, character identity, category/feature/FAQ lettering, promo ribbon: untouched.
- CTA colours, business logic, payment, slip verification, admin surfaces: untouched.
- PIX-I05: still disabled.
- No new font family; no global flattening to a single typeface.
- Patch notes page and changelog expansion: **not implemented** (postponed by the owner).
- Preservation tags untouched; nothing pushed or deployed.

## 6. Limitations

- **No physical handsets.** The phone results are Chromium with iPhone/Android device
  emulation. The `safe-area-inset-bottom` padding on the drawer and bottom nav is measured
  from computed styles, not from a real notch.
- **No-JS badges** are guarded by `@media (scripting: none)` but that path was not exercised
  in a JavaScript-disabled browser run.
- `npm run secret:scan` still exits 2 (gitleaks is not vendored locally) — same as the frozen
  candidate; CI fetches the pinned binary itself.
- Nothing here has been reviewed by eye on a real device or by the owner. The screenshots
  above are the visual evidence; the acceptance decision stays with the owner.

## 7. Review entry point

Serve `tmp/nk2-corrections` on `127.0.0.1:4300` (already running) and compare against Build
722 on `127.0.0.1:4200`. The four owner items map to: homepage hero (both themes, 390/1024/
1440/1920), any `/account/*` page for type, the drawer's coupon row, and the hamburger at
1280 and at 390.
