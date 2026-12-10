# Desktop Correction 01 — implementation record

Candidate for independent visual acceptance. Not deployed.

| Item             | Value                                                                      |
| ---------------- | -------------------------------------------------------------------------- |
| Branch           | `fix/2.0-desktop-correction-01`                                            |
| Base commit      | `3752bb7f340266ce010fd29fbf93a5dfbb055c31` (Build 744, production)         |
| Candidate commit | `cfe96ec0240f24dd32737ddebf40e7d571833c71` (accepted); closure `47892ea`    |
| Production build | Build 745, build id `krEsutjRJByDoEj7iT7Xy`                                |
| Closure build    | Build 749, build id `5-vEmhUh3o69JceEGwxFt`, gitSha `6629264c15a03cbc898428c45c113f25988af0b3` |
| Verified with    | `npm run build` + `next start`, local test database `nk_itest_giftcode`    |
| Design reference | `C:\Users\OHM\Documents\Codex\2026-12-10\nong-kati-desktop-correction-01\` |

The worktree is an isolated descendant of the frozen production commit. It was
not branched from `master`, and no other worktree was modified.

## 1. What changed

All desktop rules live in one new file, `src/app/storefront-desktop.css`. It is
imported after `globals.css`, applies from 1024 px only, and the published phone
layout is untouched.

| #   | Correction                                                                                                                                                                                                                                                    | Where                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | One storefront rail: `min(100% − 2×gutter, 1440px)`, gutters 36 → 72 px, **1560 px from 1920 px up**                                                                                                                                                          | `storefront-desktop.css`                                    |
| 2   | Shared header: the row is aligned to the rail; the homepage-only magnifier and its divider are removed, so the home header matches สินค้าทั้งหมด                                                                                                              | `FacebookNavbar.tsx`, CSS                                   |
| 3   | Trust strip is a horizontal three-column band across the rail, between the hero and the bookshelf. One list, moved out of the hero section (a wrapper, not a copy)                                                                                            | `HeroStage.tsx`, CSS                                        |
| 4   | Section order on desktop is the DOM order: hero → trust → recommended products → categories → purchasing steps → promotion → stats → farewell. Phones restore the published order with `order`, so there is still one instance and one fetch of every section | `page.tsx`, CSS                                             |
| 5   | Catalogue search beside the shelf: a plain GET form to `/search?q=`, no client state, works without JavaScript                                                                                                                                                | `page.tsx`                                                  |
| 6   | Help card replaces the long FAQ in the desktop farewell band: real LINE (only when the shop configures one), order lookup and the support desk. The header's คำถามที่พบบ่อย became ช่วยเหลือ → `/#help`                                                       | `HomeHelp.tsx`, `FarewellSection.tsx`, `FacebookNavbar.tsx` |
| 7   | Farewell painting bounded to its own artwork box (1440 × 360 Cozy Day, 1440 × 365 Movie Night), centred, with a softened edge. The character, the wave and the thank-you lettering keep their intrinsic relationship at any width                             | CSS                                                         |
| 8   | Continuous cocoa below the band: the page root is cocoa from 1024 px, so a zoomed-out window cannot show cream under the footer                                                                                                                               | CSS                                                         |
| 9   | Hero painting capped at a 1216 px stage with the copy on the rail; nothing is stretched, and only content rails widen                                                                                                                                         | CSS                                                         |

No artwork was generated. No payment, wallet, database or PIX-I05 code was
touched.

## 2. Measured result

Production build, no horizontal overflow at any width (0 px in all 29 captures).

| Width                      | Hero height | Recommended title top | Categories top | Steps top |
| -------------------------- | ----------- | --------------------- | -------------- | --------- |
| 1280                       | 499         | **627**               | 1073           | 1229      |
| 1440                       | 499         | **627**               | 1073           | 1229      |
| 1920                       | 499         | **627**               | 1073           | 1229      |
| 2560                       | 499         | **627**               | 1073           | 1229      |
| 2560 @ 80 % (3200 CSS px)  | 499         | 627                   | 1073           | 1229      |
| 1280 @ 125 % (1024 CSS px) | 412         | 540                   | 986            | 1142      |

The recommended shelf now starts at y = 627 instead of y ≈ 1084 at 1440 px, so
its heading and the first row of products are readable in the first viewport.
Font sizes were not reduced and the hero was not distorted.

## 3. Screenshots

| File                                                          | What it shows                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `desktop-1440-light.jpg`, `desktop-1440-dark.jpg`             | Full page, both themes, 1440 px                                                    |
| `zoom-2560-80-before-build744.jpg`, `-dark.jpg`               | Build 744 at 2560 px and 80 % (from the approved review package)                   |
| `zoom-2560-80-after-light.jpg`, `zoom-2560-80-after-dark.jpg` | The candidate at the same condition                                                |
| `zoom-1280-125-light.jpg`                                     | 1280 px at 125 % (1024 CSS px)                                                     |
| `mobile-320-before-after.jpg`, `mobile-390-before-after.jpg`  | Phone before and after, side by side                                               |
| `wide-1920-1440-vs-1560.jpg`                                  | 1440 px cap against the 1560 px cap at 1920 px                                     |
| `matrix.json`, `matrix-baseline.json`                         | Every capture's numbers: hero, trust, section tops, farewell boxes, request counts |

## 4. Wide-screen comparison

The review asked for the smallest meaningful expansion. At 1920 px the 1440 px
cap leaves 240 px gutters. The candidate widens the content rail to 1560 px from
1920 px up; this moves the trust band, the product grid, the categories, the
steps band and the footer 60 px each side and leaves the hero painting at
1216 px and the farewell at 1440 px. Card widths, image proportions and text
columns do not grow. `wide-1920-1440-vs-1560.jpg` is the comparison.

## 5. Zoom reproduction and the original failure

Reproduced exactly: a 2560 px window at 80 % gives a 3200 CSS px viewport.

- **Before (Build 744):** the farewell painting was painted at the section width
  with `background-size: 100% auto` inside a scene capped at 475 CSS px, so the
  character's head and ears were cut in both themes and the wave crossed the
  thank-you lettering. The page surface also reappeared under the cocoa footer.
- **After:** the painting is bounded to 1440 px and centred (measured
  `width: 1440`), the lettering sits at `left: 1643` inside that box, the band is
  365 px tall, the cocoa root continues to the window edge, and the document
  scroll width equals the viewport (0 px overflow).

## 6. Mobile preservation

Same page height and the same section order at every phone width. Pixel compare
against the Build 744 screenshots (difference above 12/255 per channel):

| Width | Page height before / after | Pixels that differ |
| ----- | -------------------------- | ------------------ |
| 320   | 3076 / 3076                | 0.10 %             |
| 360   | 2989 / 2989                | 0.10 %             |
| 390   | 2971 / 2971                | 0.13 %             |
| 430   | 3022 / 3022                | 0.10 %             |
| 768   | 2425 / 2425                | 0.47 %             |

The 768 px difference is the badge strip: it left the hero copy column and now
takes the page gutters in three equal columns, because the same single list is
used at every width. 1024 px and up uses the desktop band.

## 7. Functional regression — 32/32 (production build)

`regression.txt` holds the full log. Covered: dynamic products and categories,
desktop section order, catalogue search submission and results, the search page
field, category navigation, product page and variants, availability state, cart
control, theme switching (light → dark), announcement state, all help
destinations (HTTP 200), header destinations and active state, the `#help`
anchor, account login, product card links, cookie consent state, skip link as the
first Tab stop, mobile order and FAQ, hidden mobile help card, no mobile
overflow, the mobile menu, and zero console or page errors.

Existing gates: `vitest` on `storefront-stage`, `navbar-layout-gates`,
`design-token-gates`, `nav-brand-mark` and `mobile-bottom-nav-menu` — 42/42 pass.

## 8. Performance comparison

| Metric (homepage, 1440 px, light) | Build 744                                                    | Candidate  |
| --------------------------------- | ------------------------------------------------------------ | ---------- |
| Requests                          | 93                                                           | 92         |
| Transferred                       | 1258 KB                                                      | 1255 KB    |
| Script                            | 178 KB                                                       | 178 KB     |
| Stylesheet                        | 30 KB                                                        | 32 KB      |
| API calls                         | 4 (`auth/me`, `orders/vat`, `announcement`, `notifications`) | the same 4 |
| Duplicate requests                | none                                                         | none       |
| Console errors                    | 0                                                            | 0          |

The removed magnifier link accounts for the one request fewer. No new fetch, no
duplicate API call, and no extra image was introduced.

**Recorded, not fixed (larger work, outside this change):** the storefront loads
its artwork as plain URLs, not through `next/image`, so there is no responsive
image selection — the same 580 KB of images is transferred at 1440 px and at
2560 px, and there are no `/_next/image` requests to inspect. Fixing that means
converting the brand layers to sized sources, which is a separate performance
project.

## 9. Remaining limitations

1. **Desktop FAQ.** The approved composition replaces the farewell FAQ with the
   help card, so the FAQ accordion is hidden from 1024 px up. It is still
   rendered and reachable on phones and tablets. If the client wants desktop FAQ
   access, the smallest fix is a separate compact FAQ band; this change does not
   invent one, because the creative review asked for no large accordion there.
2. **LINE button.** The local test database has no `lineUrl`, so the screenshots
   show two help buttons. On a shop with a configured LINE account the third,
   primary button appears; the component renders it from the same source as the
   floating LINE button and never invents a channel.
3. **Cart and checkout.** Verified to the checkout screen with synthetic
   inventory (`tools/fixture.cjs`, section 10.3). Payment submission was not
   performed: no real slip, no provider call, no order. Payment code is
   untouched by this change.
4. **Tablet 768–1023 badge strip** was re-laid out (three columns across the
   gutters). It is a visual change on tablet, recorded above.
5. **Screenshots contain a floating campaign bar.** The local fixture shows an
   admin-configured promo ribbon that stays fixed over the page in full-page
   captures. It is not part of this change and appears in the Build 744
   screenshots too.

## 10. Closure — Build 745 acceptance corrections

Codex accepted Build 745 with two minor corrections and two open functional
cases. This section is the record for those four items; the frozen desktop
composition, the 1560 px wide-screen rail, the mobile appearance and the
navigation were not reopened.

Candidate commit `47892ea` (above `ddad28b` → `0210d26` → `cfe96ec` → `3752bb7`).
Recorded on **Build 749**, build id `5-vEmhUh3o69JceEGwxFt`, gitSha
`6629264c15a03cbc898428c45c113f25988af0b3`, from a clean tree. Evidence folder:
`closure/` (JPEG proofs, `closure.json`, `seam-ab.json`). Nothing pushed,
nothing deployed.

### 10.1 Task 1 — footer transition

The bounded painting fades out at its own left and right edges, so the page
cream showed as pale steps beside the wave, then a hard horizontal line where
the footer began. The farewell band now paints a full-bleed cocoa continuation
behind the painting (`storefront-desktop.css`, `.nk-farewell::before`): the
painting's own sampled wave colours, about the height of its wave (90 of 360
artwork px), faded in at the top so no edge is visible, ending in exactly the
footer colour. No illustration was regenerated and the footer itself is
unchanged. The compact help card moved from `bottom: 15%` to
`bottom: clamp(96px, 30%, 132px)`, so it sits 96–110 px above the wave base
instead of on the painted surface.

Measured seam (largest per-channel difference between the pixel just above and
just below the footer's top edge, at 2 %, 4 %, 8 %, 96 % and 98 % of the width):

| Condition            | Continuation off (Build 745) | Continuation on |
| -------------------- | ---------------------------: | --------------: |
| Cozy Day, 2560 @ 80 % | 205                         | 0               |
| Cozy Day, 1920 @ 80 % | 205                         | 0               |
| Cozy Day, 1440        | 89                          | 1               |
| Movie Night, 2560 @ 80 % | 17                       | 0               |
| Movie Night, 1920 @ 80 % | 17                       | 0               |
| Movie Night, 1440    | 7                           | 1               |

`seam-<theme>-<width>-<zoom>-before.jpg` / `-after.jpg` are the same page with
the continuation removed and restored. `footer-<theme>-zoom<z>-<w>.jpg` covers
twelve conditions (2560 @ 80 %, 1920 @ 80 %, 1440, 1920, 2560, 1280 @ 125 %,
both themes): zero horizontal overflow, mascot and lettering unchanged, no
clipping at 1920 or 2560 at actual 80 % zoom.

### 10.2 Task 2 — keyboard order

Below 1024 px the page is drawn in the published order (hero → steps →
categories → products) but the DOM kept the desktop order, so CSS `order`
moved paint only and Tab walked the desktop sequence. `HomeFlow`
(`src/components/home/HomeFlow.tsx`) now reorders the real DOM nodes at that
breakpoint with `matchMedia` in a layout effect (before paint). The sections
arrive as the same server-rendered children of `page.tsx`: one instance each,
one fetch, no duplicated controls, no tabindex. The CSS `order` rules remain as
the pre-hydration and no-JavaScript layout, keyed on `data-nk-flow`.

Tab trace (34 presses from the top of the page, keyed to the section each stop
belongs to):

| Width | Visible order                     | Focus order          | Result |
| ----- | --------------------------------- | -------------------- | ------ |
| 390   | steps → categories → featured     | categories → featured | match  |
| 768   | steps → categories → featured     | categories → featured | match  |
| 1440  | featured → categories → steps     | featured → categories | match  |

The purchasing-steps band has no focusable content, so it cannot appear in a
Tab trace at any width. Every stop in each trace has a larger document `y` than
the one before it, which is the property that was broken (`closure.json`, key
`keyboard`). Mobile section tops are unchanged: 390 px — steps 618, categories
871, featured 1161; 768 px — 518 / 794 / 1166.

### 10.3 Task 3 — the two open functional cases

`tools/fixture.cjs` seeds the isolated database (`nk_itest_giftcode`, local
only, refuses any other host) with an enabled `promoBanner` SiteSetting and two
available gift codes plus matching stock on the first featured variant. Codes
are encrypted with the app's own AES-256-GCM scheme. `--clean` removes exactly
those rows again.

| Case | Result |
| ---- | ------ |
| Active promotion, placement | Visible in both themes, after the purchasing steps and before the stats band. Approved headline renders the GT-07 lettering, the body reads as text and the CTA links to `/search`. `promo-light.jpg`, `promo-dark.jpg`. |
| Product selection | `spotify-store` variant is selectable and the buy control is enabled (it was disabled at zero sellable stock before the fixture). |
| Cart | Drawer opens with `ตะกร้าสินค้า (1)`, the product, `30 วัน เมลร้าน × 1` and `฿45.00`. `cart-drawer.jpg`. |
| Checkout reachable | `ดำเนินการชำระเงิน` opens `/checkout` (heading `ชำระเงิน`, stepper 1 ข้อมูล / 2 ชำระเงิน / 3 ยืนยัน) with the item and `รวมทั้งสิ้น ฿45.00`. `checkout.jpg`. |
| Stopped before payment | No contact form submitted, no slip uploaded, no order created, no provider call. |

The fixture stays in the local test database so the proofs can be re-checked:
`node docs/review/desktop-correction-01/tools/fixture.cjs --clean` removes those
two codes, the stock it added and turns the banner off. No production database,
gift code, order or payment record was read or written.

### 10.4 Task 4 — targeted regression on the corrected areas

| Check | Result |
| ----- | ------ |
| `tools/closure.mjs` | 12 footer conditions, 3 keyboard traces, 2 promotions, cart → checkout: all pass, 0 console errors |
| `tools/seam-ab.mjs` | 6 A/B pairs, above |
| `tools/regression.mjs` | 32/32 pass on this build |
| vitest `storefront-stage`, `navbar-layout-gates`, `design-token-gates`, `nav-brand-mark`, `mobile-bottom-nav-menu` | 42/42 pass |
| `eslint` on the changed files | clean |

Mobile page heights rise only by the newly active promotion band (390 px:
2971 → 3261 with a 290 px banner); every section top is unchanged.

The full visual acceptance was not repeated.

## 11. How to reproduce

```bash
cd .worktrees/desktop-correction-01
cp ../biz-ops-01/.env.local .env.local      # local test database only
npm run build
npx next start -p 3100
node docs/review/desktop-correction-01/tools/capture.mjs final http://127.0.0.1:3100   # screenshots + matrix
node docs/review/desktop-correction-01/tools/regression.mjs http://127.0.0.1:3100      # functional checks
```

`tools/capture.mjs` and `tools/regression.mjs` are the two verification harnesses;
they are not part of the shipped commit.

## 12. Release preparation — Build 749

The frozen artifact, the HomeFlow stability run (17/17) and the application-only
deployment and rollback procedure are recorded in
[`release-749.md`](release-749.md). Run it with:

```bash
node docs/review/desktop-correction-01/tools/flow-stability.mjs http://127.0.0.1:3100
```

`tools/flow-stability.mjs` resizes desktop → phone → desktop, switches the theme
in both layouts, and leaves the homepage for a product page and returns by
history. It proves the same section nodes survive each transition (a data mark
that a remount would lose), that no section is duplicated, and that Tab still
follows the visible order. Evidence: `closure/flow-stability.json`.

The release artifact is the existing Build 749 output packed with
`SKIP_BUILD=1 DRY_RUN=1 bash scripts/deploy-artifact.sh`:
`deploy-bundle.tar.gz`, 18,881,081 B, SHA-256
`45bbfaa60c846b8ea52d3b3715d9bf8349f3fd1b9620358af4861706955e834d`, stamps
`5-vEmhUh3o69JceEGwxFt` / `6629264c…` / `749`. It is **not published**.
The commits after the built SHA are documentation only.
