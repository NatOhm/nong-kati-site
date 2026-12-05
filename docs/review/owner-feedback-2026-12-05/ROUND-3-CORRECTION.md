# Correction round 3 — hero tile clearance and the desktop disclosure keyboard model

Targeted correction after independent acceptance of **Build 732**. Two P1 defects, no redesign, no
push, no deployment. Build 732 is preserved and still served on `127.0.0.1:4301`; the candidate runs
on `127.0.0.1:4300`. Build 722's runtime tree is no longer in this workspace, so `127.0.0.1:4200` is
down — see §7.

## 1. Candidate identity

| | |
| --- | --- |
| Branch | `fix/2.0-owner-feedback` |
| Base | tag `release-candidate-2.0-build722` → `1571fd4`; the previous candidate `163968d` (Build 732) is untouched |
| Code HEAD (the commit the runtime stamps) | `1544ce1f401afdc0a28c1136f5691e1abc883b8c` |
| Branch tip | this report's commit — documents and screenshots only, no source change after `1544ce1` |
| Runtime build | **Build 736** · `buildId ESk59UMWOgRnde2vU_Wo8` · `gitSha 1544ce1…` |
| Build stamp | `npm run build` on a clean tree — `stamp-git-sha` printed no `-dirty` suffix |
| Baseline for every "before" capture | Build 732, served from `tmp/nk2-732` on `127.0.0.1:4301` |

Commits in this round:

```
1544ce1 fix(hero): stop the trust strip at the lowest app tile, not the whole painting
f779087 fix(nav): let the disclosure wait for its measured panel before taking focus
4d259ed fix(hero,nav): clear the trust strip off the phone painting and give the overflow panel a real keyboard model
```

## 2. Task A — Movie Night phone hero

**The defect.** The composition layer is absolute, so it contributes no height: the section was laid
out from the copy column plus the trust strip. On every phone the painting is taller than the copy
(674/780 light, 750/780 Movie Night), so the strip started part-way up the artwork. In Movie Night
that band is where the YouTube badge sits, and at 390 and 430 px the strip painted over its bottom
11 px. The strip owns `z-index: 20`, the tiles `z-index: 7` — it simply covered them.

**The fix that was tried first, and rejected.** Giving the copy column the painting's full height put
the strip exactly at the painting's bottom edge. It cleared the tile, but the screenshots showed
70–80 px of empty background under the CTA, and it pushed the category band past the approved
first-viewport contract (`responsive-a11y` “first-viewport contract (nk-01 §2.2)”: heading 971 > 960,
and 847 > the 844 viewport on WebKit). The strip overlapping the painting's **foreground band** is the
approved look — desktop does it with a negative margin — so the defect was never “the strip touches
the painting”, it was “the strip touches a tile”.

**What ships.** The copy column's floor is the painting's height **up to the lowest tile's bottom
edge**: 84.5 % of the painting, derived from the measured YouTube edge (84.0–84.1 % at 320/360/390/430
in both themes — the tile and the painting both scale with the width, so the ratio is stable) plus a
2 px clearance. No tile, mascot or copy offset changed; the artwork is untouched; nothing was raised
in `z-index`.

```css
@media (max-width: 767px) {
  .nk-hero-inner {
    min-height: max(clamp(225px, 78vw, 510px), calc(var(--nk-hero-art-block) * 0.845));
  }
}
```

**Geometry** (Chromium, scroll 0, `.nk-hero-trust` top vs each tile's bottom; “before” = 732):

| Theme | Width | art bottom | strip top before → after | lowest tile bottom | intersection before → after |
| --- | --- | --- | --- | --- | --- |
| light | 320 | 458 | 488 → 488 | 428 | 0 → 0 |
| light | 360 | 492 | 475 → 475 | 458 | 0 → 0 |
| light | 390 | 518 | 485 → 485 | 482 | 0 → 0 |
| light | 430 | 553 | 517 → 517 | 512 | 0 → 0 |
| dark | 320 | 489 | 488 → 488 | 440 | 0 → 0 |
| dark | 360 | 527 | 475 → 475 | 472 | 0 → 0 |
| dark | 390 | 556 | **485 → 498** | 496 | **11 px → 0** |
| dark | 430 | 595 | **517 → 531** | 528 | **11 px → 0** |

The light theme and both 320/360 are pixel-identical to Build 732 — the copy column was already
taller than the floor there, so nothing moved. Only Movie Night at 390/430 grows, by 13/14 px, which
is the defect's own height plus the clearance.

**Fold cost of the correction** (WebKit, 844 px viewport, category heading offset):

| | 732 light | 736 light | 732 dark | 736 dark |
| --- | --- | --- | --- | --- |
| heading, 320 | 962 | 962 | 962 | 962 |
| heading, 390 | 938 | 938 | 938 | **951** |
| heading, 430 | 948 | 948 | 948 | **962** |

Movie Night at 430 px ends 2 px past the `<= 960` band that was measured in the light theme; the
alternative was 0 px of clearance between the strip and the tile. Both WebKit first-viewport gates
pass on the candidate (they run in the default theme, where nothing changed). Stated here rather than
hidden: the dark phone hero is now 14 px taller than the approved capture at 430, and the strip sits
2 px lower than the band the light theme was approved against.

**Evidence.** 390 and 430, both themes:

| Before (732) | After (736) |
| --- | --- |
| ![before 390 dark](b732-hero-390-dark.jpg) | ![after 390 dark](b736-hero-390-dark.jpg) |
| ![before 390 light](b732-hero-390-light.jpg) | ![after 390 light](b736-hero-390-light.jpg) |
| ![before 430 dark](b732-hero-430-dark.jpg) | ![after 430 dark](b736-hero-430-dark.jpg) |
| ![before 430 light](b732-hero-430-light.jpg) | ![after 430 light](b736-hero-430-light.jpg) |

Hero height is unchanged in light at both widths (436 / 468) and grows only in Movie Night
(449 / 482). The four approved marks, the character, the remote, the popcorn bucket and the copy are
where Build 732 put them.

## 3. Task B — desktop dropdown keyboard model

**The defect at 732.** The panel claimed `role="menu"`, `role="menuitem"` and `aria-haspopup` while
implementing none of the menu-button keyboard contract: ArrowDown opened it but left focus on the
trigger, Tab walked past the open panel straight into the hero (the panel is portaled to `<body>`, so
DOM order puts it last), and tabbing away left the overlay open over the page.

**What ships.** The panel is a **disclosure**: a button with `aria-expanded` / `aria-controls`
pointing at a labelled `<ul>` of plain links. No `role="menu"`, no `menuitem`, no `aria-haspopup` —
the semantics it actually behaves like, which is what the brief asked for when the menu pattern is not
fully implemented.

| Interaction | Behaviour on 736 |
| --- | --- |
| Click, `Enter`, `Space`, `ArrowDown` on the trigger | opens; focus moves onto the **first destination** (rAF retry, because the portaled panel is `visibility: hidden` until measured and cannot take focus) |
| `ArrowDown` / `ArrowUp` | next / previous destination, wrapping |
| `Home` / `End` | first / last destination |
| `Tab` through the panel | every destination is reached in order (6 of 6) |
| `Tab` past the last destination | closes the panel, focus moves to the next tabbable after the trigger (the hero CTA — legitimate, because the panel was walked first) |
| `Shift+Tab` before the first | closes, focus moves to the previous tabbable |
| `Escape` | closes, focus returns to the trigger |
| Focus moves outside trigger + panel | closes; no open overlay is ever left behind |
| Outside click, pointer open/close, scroll lock | preserved from 732 |
| Phone drawer | untouched |

**Negative control.** The same gates run against Build 732 on `127.0.0.1:4301` fail exactly where the
defect was: `ArrowDown leaves focus on the trigger`, `Tab reaches 0 of 6 destinations`,
`aria-haspopup is still present`, and `dark 390px / 430px: youtube intersects the trust strip`.

## 4. Task C — regression gates added

| File | Tests | What it pins |
| --- | --- | --- |
| `e2e/hero-tiles.spec.ts` | 6 | all four tiles painted inside the artwork and **zero intersection area** with the trust strip at 390 and 430 (both themes, explicit) and across all nine widths (both themes); fails on 732 |
| `e2e/overflow-keyboard.spec.ts` | 8 | open moves focus to the first destination; Tab reaches every destination then leaves a closed panel; arrows/Home/End; Escape + focus restoration; focus-out closes; disclosure semantics (no `role="menu"`, no `aria-haspopup`); no visible navigation link targets `/account/coupons` (desktop and phone) |
| `e2e/nav-controls.spec.ts` | updated | targets the panel by `#nk-overflow-menu` instead of `getByRole('menu')` — the old selector encoded the semantics that were removed |

## 5. Task D — verification on Build 736

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm run lint` | clean (`--max-warnings=0`) |
| `npm run test` (vitest) | **173 files passed**, 4 skipped · **1758 tests passed**, 16 skipped, 0 failed |
| `npx playwright test` (full suite, 3 projects) | **282 passed**, 0 failed, 10 skipped (13.0 min; the 10 are the pre-existing `test.skip` keyboard-traversal and iOS-picker cases) |
| `hero-tiles` + `overflow-keyboard` in that run | 14/14 pass |
| Tile geometry sweep, 9 widths × 2 themes | mobile trust top ≥ every tile bottom at all four phone widths; desktop rows byte-identical to 732 |
| First-viewport contract (3 projects) | 6/6 pass |
| CLS (390/430/768/1440 × 2 themes, pre-seeded theme) | worst **0.0113** (430 dark), 0.0000–0.0113 — inside the 0.10 budget. The 18-cell sweep below does not pre-seed the theme and so includes the theme flip: worst **0.0241** (390 dark), still inside the budget |
| Artwork | `git diff 1571fd4 HEAD -- public/` is **empty**; every hero painting byte-identical |
| Theme/width sweep, 9 widths × 2 themes | no horizontal scroll (`scrollWidth` = viewport in all 18 cells), no clipped tile, mascot box unchanged, hero box = art box at 1280/1440/1920 |

## 6. Deliberately untouched

Artwork and character identity; CTA colours; typography; business logic, payment, slip verification
and admin surfaces; the phone drawer; PIX-I05 (still disabled); the coupon page (not built, as
instructed); the patch-notes page. No production data changed, nothing pushed, nothing deployed.

## 7. Limitations

- **No physical handsets.** Phone evidence is Chromium and WebKit device emulation at the project's
  own DPRs.
- **Build 722 is not being served.** Its tree is no longer in the workspace; `4200` returns nothing.
  Build 732 on `4301` is the available baseline for the before/after comparison, and it is the build
  the owner's acceptance was run against.
- **The 2 px dark-theme fold overrun** described in §2: Movie Night at 430 px now starts its category
  band at 962 instead of 948. It is not covered by a gate (the fold contract is measured in the
  default theme) and it is not hidden by one — it is the price of 2 px of clearance between the strip
  and the YouTube badge. If the owner prefers the band exactly as approved, the alternative is a 0 px
  clearance or moving the badge itself.
- **The reserved floor is tied to the badge's measured edge** (84.0–84.1 % of the painting). If the
  phone tile block is ever repositioned, `0.845` has to follow it; the gate in
  `e2e/hero-tiles.spec.ts` is what catches a mistake there.
- The panel's Tab order is managed in JavaScript because it is portaled to the end of `<body>`; a
  non-JS user never sees the panel (the trigger is a client component), same as Build 732.
- `npm run secret:scan` still exits 2 (gitleaks is not vendored locally) — same as the frozen
  candidate.
- Nothing in this round has been reviewed by eye on a device or accepted by the owner.

## 8. Review entry point

- **Candidate:** `http://127.0.0.1:4300/` (Build 736) — hero at 390 and 430 in both themes, then
  `Tab` from the top bar into the hamburger, `ArrowDown`, walk the six rows, `Escape`.
- **Baseline:** `http://127.0.0.1:4301/` (Build 732) — same two checks, which is where the tile is
  covered and where Tab skips the panel.
- **Previous release:** `http://127.0.0.1:4200/` (Build 722) is **not running** — the tree it was
  served from is gone from this workspace. Build 722 is only available as the tag
  `release-candidate-2.0-build722` (`1571fd4`) if it has to be rebuilt and served again.
