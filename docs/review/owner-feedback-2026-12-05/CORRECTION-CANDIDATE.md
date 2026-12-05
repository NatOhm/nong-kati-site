# Owner feedback round — consolidated correction candidate

## 1. Candidate identity

| | |
| --- | --- |
| Branch | `fix/2.0-owner-feedback` |
| Base | annotated tag `release-candidate-2.0-build722` → commit `1571fd4` (both tags left exactly where they were: RC-722 still resolves to `1571fd4`, acceptance-719 to `65cf3d9`) |
| Code HEAD (the commit the runtime stamps) | `163968d` |
| Branch tip | this report's commit — documents and screenshots only, no source change after `163968d` |
| Runtime build | **Build 732** · `buildId gORBbIdDvaEeKID1Z1ilT` · `gitSha 163968d1e63942ba877f9ca13f2060052c4c9f63` |
| Build stamp source | `npm run build` on a clean tree — the stamp line printed no `-dirty` suffix and `/api/v1/version` agrees |

Commits on top of the frozen candidate:

```
163968d fix(nav,type): name the codes row honestly and put error pages on the pairing
fce2bdc fix(hero): hold the app marks until the theme is known
d48ecf4 docs(review): correction evidence screenshots and refreshed type sheet
f8a79ce fix(hero): let the section match its painting at large widths
9919c04 docs(review): typography comparison sheet for the owner feedback round
388e5ba test(gates): follow the composition and coupon route the correction introduced
548ad55 fix(storefront): owner feedback round — hero composition, nav, coupons, type
```

No push, no deployment, no production data touched. Build 722 on `127.0.0.1:4200` still runs
untouched and supplied every "before" capture. **Artwork is byte-identical to the base**:
`git diff --stat 1571fd4 HEAD -- public/` is empty, and the four hero paintings hash the same at
both commits (e.g. `7f5e7390feb88798…` dark-category-chinese-apps-desktop,
`4647ab5a40a440f4…` dark-category-streaming-desktop).

---

## 2. Coupons and the account controls

**The reported control.** The drawer row read `โค้ดส่วนลดและการแจ้งเตือน` and the desktop menu
`โค้ดส่วนลดของฉัน`; both linked `/account/coupons`. Reproduced by clicking on Build 722: **HTTP
404**. No route, controller or page for that path has ever existed in this app.

**What exists, verified in the running app:**

| Surface | What it is | Where |
| --- | --- | --- |
| `/account/codes` | **Purchased gift codes** ("โค้ดที่ซื้อ"), one row per delivered code, searchable, with a "used" state and an empty state | customer page |
| Notification bell | The only storefront surface that publishes **active discount coupons** and automatic promotions (`/api/v1/notifications`) | desktop navbar |
| `/checkout` | Coupon entry + validation (`/api/v1/coupons/validate`), i.e. the **redemption** path | checkout step 1 |
| `/management/coupons` | Admin CRUD for coupons | admin, permission-gated |

There is **no customer-facing coupon page**: no list of my coupons, no redemption history
(`CouponRedemption` rows are written server-side only and read by nobody), and nothing under
`/account/*` that mentions coupons.

**What the correction does.** The link is fixed to a page that exists *and* the label now names
that page — `โค้ดที่ซื้อ` — because pointing a coupon label at a gift-code page would be a
working link to the wrong thing, which is the worse version of the bug. Nothing is invented, no
page is added, and authentication is untouched: signed out, the row lands on
`/account/login?next=%2Faccount%2Fcodes`.

**Recommended scope for a real coupon surface (not built here, owner decision):**
1. `GET /api/v1/account/coupons` — active coupons the customer can use (reusing the notification
   reader's filters) plus their `CouponRedemption` history.
2. `/account/coupons` — list with code, discount, minimum spend, expiry, used/unused, and the
   empty state; add the row back to the drawer and the overflow menu.
3. A phone entry point: today the bell is `md+` only, so a phone has no coupon discovery at all.
4. Tests: redemption, expired coupon, per-customer limit reached, guest guard.

**Verified through the UI (build 732):**

| Step | Result |
| --- | --- |
| Guest opens a guarded account page | `/account/login?next=%2Faccount%2Fcodes` (not a 404) |
| Sign in on that page | lands on `/account/codes`, `h1 = โค้ดที่ซื้อ` — return destination honoured |
| Fresh account's codes page | empty state: "ยังไม่มีโค้ด — โค้ดจะแสดงที่นี่เมื่อคำสั่งซื้อสำเร็จและส่งมอบแล้ว" |
| Desktop overflow → `โค้ดที่ซื้อ` | `/account/codes`, authenticated, 200 |
| Phone drawer → `โค้ดที่ซื้อ` | `/account/codes`, authenticated, 200 (no login bounce) |
| Bell (signed in, coupon seeded) | lists `NKFB10 · โปรโมท: ลด 10%` |
| Checkout with an item + `NKFB10` | "ใช้โค้ด NKFB10 แล้ว — ลด ฿2.50"; summary ฿25.00 → **฿22.50** |

![notifications carry the coupon](after-notifications-coupon-1440.jpg)
![coupon redeemed at checkout](after-checkout-coupon-1440.jpg)
![authenticated codes page](after-account-codes-authenticated-1440.jpg)

FAQ and promotion were verified against **seeded fixtures** (three FAQ rows, an enabled promo
band, one active coupon), then the fixtures were removed again so the shop is left as found:

![FAQ with seeded rows](after-faq-light-1440.jpg)
![promo band with live copy](after-promo-light-1440.jpg)

Both demonstrate the split the owner asked for: the FAQ heading and the promo lockup are
**approved artwork**, while the questions/answers and the campaign sentence are live text.

---

## 3. Hero interaction target

**What Codex saw.** At 390 px the 288×288 hit box of the mascot button sat over the copy's right
edge and swallowed taps. Reproduced with a point grid over the copy, CTA and trust rows:

| Build 722 | 320 | 360 | 390 | 430 |
| --- | --- | --- | --- | --- |
| copy points hitting the button | 64/288 | 70/288 | **77/288** | 77/288 |
| right-edge strip (12 px band) hitting the button | **210/288** | 240/276 | **258/282** | 270/276 |
| CTA points hitting the button | – | 30/264 | 45/264 | 33/264 |

**Fix.** The target is the character's own rectangle inside a composition layer that mirrors the
painting (`.nk-hero-art`, per-theme aspect ratio), not a 288 px square anchored to the section:

| Build 732 | 320 | 360 | 390 | 430 | 768 | 1024 | 1280 | 1440 | 1920 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| copy / CTA / trust points hitting it | 0 | 0 | **0** | 0 | 0 | 0 | 0 | 0 | 0 |
| hit box (light) | 96×116 | 108×131 | 117×142 | 129×156 | 180×208 | 241×277 | 301×347 | 338×390 | 451×520 |
| hit box (dark) | 102×132 | 115×149 | 125×161 | 138×178 | 154×186 | 205×248 | 256×310 | 288×348 | 384×465 |

Zero interception in both themes at every width, and the box is still far above 44×44.

**Focus.** Keyboard focus is preserved and intentional: the 17th tab stop reaches the button
(`aria-label="ลูบหัวน้องกะทิ"`), and it paints `3px solid rgb(247,148,29)` with a 3px offset and an
8px halo in light, `rgb(255,215,170)` with a dark halo in Movie Night — a rounded rectangle on
the character, not the old circle across the artwork. A **mouse click leaves the element with
`outline-style: none`**, so ordinary pointer interaction shows nothing.

![keyboard focus, light](after-mascot-keyboard-focus-light-1440.jpg)
![keyboard focus, dark](after-mascot-keyboard-focus-dark-1440.jpg)

**Composition (addressed separately, as Codex asked).** The hit box is not the visual placement:
the `aspect-ratio` layer plus per-theme offsets move the four badges and the character box with
the actual painting. Before/after, both themes:

| Before (722) | After (732) |
| --- | --- |
| ![before 1440 light](before-hero-1440-light.jpg) | ![after 1440 light](hero-1440-light.jpg) |
| ![before 1440 dark](before-hero-1440-dark.jpg) | ![after 1440 dark](hero-1440-dark.jpg) |
| ![before 390 light](before-hero-390-light.jpg) | ![after 390 light](hero-390-light.jpg) |
| ![before 390 dark](before-hero-390-dark.jpg) | ![after 390 dark](hero-390-dark.jpg) |

Tablet: ![1024 light](hero-1024-light.jpg) ![1024 dark](hero-1024-dark.jpg)

Two defects were found while verifying and fixed rather than shipped: the painting was clipped
28 px at 1920 (the section floor now equals the painting's aspect), and the dark hero shifted
0.0477 CLS on first paint because per-theme badge offsets were painted before the external
theme script ran (badges now hold until `data-theme` exists; `@media (scripting: none)` keeps
them for no-JS).

---

## 4. Typography

**Unsupported weight.** Category titles requested Playpen Sans Thai 800 while the packaged range
is 600–700 — confirmed as `font-weight: 800` on Build 722 and now **700**, with `font-synthesis:
none` so no face can be faked. Five storefront elements and the CSS block carried 800; all are
700. The only remaining `800` in the tree is `app/docs/manual/manual.module.css` (the internal
manual, outside the storefront shell).

**Actual faces loaded on `/`** (from `document.fonts`, not from the stylesheet):

| family@weight | status |
| --- | --- |
| NK Playpen Thai@600 700 | **loaded** |
| NK Anuphan@400 700 | **loaded** |
| NK Playpen Fallback@600 700, NK Anuphan Fallback@400 700 | loaded |
| Mitr@400/500/600/700, Noto Sans Thai Looped@400/500/600/700, JetBrains Mono@400/500 | unloaded |

Note: `document.fonts.check('800 16px "NK Playpen Thai"')` returns `true` even though no 800 face
exists — `check()` answers "can the browser use this family", not "does this weight exist". The
face list plus the computed weight is the evidence.

**Normalisation.** The approved pairing stands: Playpen Sans Thai for expressive headings and
character-led copy, Anuphan for functional and supporting content. Nothing was flattened to one
family, no new family was added.

**Auth and error pages.** `/account/login` and `/account/*` now render Anuphan (they were Noto
Sans Thai Looped). The **404 and the error boundary were still on Mitr + Noto Sans Thai Looped**
because they live outside the `nk-type` shell; both now carry it:

| Page | Before (722) | After (732) |
| --- | --- | --- |
| `/account/login` h1 | Noto Sans Thai Looped 700 | NK Anuphan 700 |
| 404 h1 | Mitr 700, body Noto Sans Thai Looped | **NK Playpen Thai 700**, body NK Anuphan |

**Baked artwork stays artwork.** Verified: the FAQ heading is an `<img>` (GT-09, no live text to
style), the promo lockup is GT-07 artwork, and the hero headline, category/feature lettering,
promo ribbon and farewell lettering are images with `sr-only` headings. No CSS was pointed at
them. Full comparison sheet: [`typography-comparison.md`](typography-comparison.md).

---

## 5. Navigation

Unchanged from the approved direction, re-verified signed in:

- **Desktop (≥1280):** the hamburger opens a dropdown anchored to the trigger with the six
  secondary destinations (สินค้าแนะนำ, รายการโปรด, คำสั่งซื้อของฉัน, ติดตามคำสั่งซื้อ,
  โค้ดที่ซื้อ, ช่วยเหลือ). The five primaries stay in the bar and are not duplicated.
- **Phone:** right-edge drawer (`x = 90…390`, width 300 at a 390 viewport), bottom taskbar and
  `safe-area-inset-bottom` preserved.
- Both: outside click, Escape, focus restoration, `aria-expanded`, `aria-controls`, scroll lock.
- The drawer id comes from `useId()` in the layout; the admin rail keeps its own left panel.

![authenticated desktop menu](after-desktop-overflow-authenticated-1440.jpg)
![authenticated phone drawer](after-mobile-drawer-authenticated-390.jpg)

**New gate (`G7`).** The old G7 asserted "the drawer has a coupon row" — the premise the bug
came from. It now resolves **every literal `href` the navbar, drawer and overflow menu render**
against the App Router tree, so a working-looking row that points at nothing fails in CI. That is
the bug class, not the one link.

---

## 6. Verification (Build 732 / `163968d`, clean tree)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm run lint` | clean |
| `npm run test` | 173 files passed, 4 skipped · **1758 tests passed**, 16 skipped, 0 failed |
| `npx playwright test` (full suite, 2 profiles) | **268 passed**, 0 failed, 10 skipped (12.4 min) |
| `e2e/nav-controls.spec.ts` | 8/8 incl. the codes row, drawer edge, Escape, focus return, `aria-expanded`, scroll lock |
| Hit test, 9 widths × 2 themes | 0 copy/CTA/trust points reach the mascot (was 77/288 + 258/282 at 390) |
| Pointer vs keyboard | click → `outline-style: none`; 17th tab stop → 3px ring + halo |
| Responsive sweep, 9 widths × 2 themes | no clipping, no horizontal scroll, hero box = art box at 1280/1440/1920 |
| CLS | worst **0.0207** (430 dark), 0.0000–0.0112 elsewhere — inside the 0.10 budget |
| Artwork | `git diff 1571fd4 HEAD -- public/` empty; hero painting hashes identical |

The 10 skips are pre-existing `test.skip` annotations (five keyboard-traversal cases in
`responsive-a11y.spec.ts`, the iOS picker case in `ios-safari.spec.ts`, each on both profiles).

---

## 7. Deliberately untouched

Artwork and character identity; CTA colours; business logic, payment, slip verification and admin
surfaces; PIX-I05 (still disabled); the patch-notes page and changelog (postponed by the owner).
No new font family, no single-family flattening, no unrelated redesign, no production change, no
push, no deployment.

## 8. Limitations / open items

- **No customer coupon page exists** — see §2 for the recommended scope. Until it is built, the
  phone has no coupon discovery surface at all (the bell is `md+`).
- **No physical handsets.** Phone evidence is Chromium device emulation; `safe-area-inset-bottom`
  is read from computed styles, not from a real notch.
- **No-JS badges** are guarded by `@media (scripting: none)` but that path was not exercised in a
  JavaScript-disabled browser.
- `npm run secret:scan` still exits 2 (gitleaks not vendored locally), same as the frozen
  candidate.
- **The owner's five original screenshots are not in this workspace.** Everything here is
  re-captured from the two builds; drop the five originals into
  `docs/review/owner-feedback-2026-12-05/` and they can be added to §2–§3 side by side.
- Nothing here has been reviewed by eye on a device or accepted by the owner.

## 9. Review entry point

Serve `tmp/nk2-corrections` on `127.0.0.1:4300` (already running) and compare with Build 722 on
`127.0.0.1:4200`: hero at 390/1024/1440/1920 in both themes, `/account/login` + a 404 for type,
the drawer/dropdown codes row, and checkout with a coupon code.
