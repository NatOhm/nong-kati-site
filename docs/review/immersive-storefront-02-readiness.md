# Immersive Storefront Composition 02 — engineering readiness

**Review type** read-only · **Date** 2026-11-27
**Creative package** `assets-source/brand/provenance/design-references/immersive-storefront-02/` (workspace root repo, 8.9 MB)
**Application HEAD** `b482f9b` on `redesign/nong-kati-2.0`, 21 working-tree entries (Admin UI Batch 6, uncommitted)
**Verdict** feasible in five small batches; no new illustration is needed; one artwork derivative job and four owner decisions gate the work.

---

## 1. Checkpoint reconciliation

Codex reported `975deb0` at the start and `b482f9b` at delivery. Both check out:

- `975deb0` is the commit before Batch 1 (`cf9f759`), so it is the correct pre-review baseline.
- HEAD is `b482f9b` (Batch 5). Batch 6 is present only as working-tree changes; no storefront file is modified by it except `ProductFrame`'s admin-only `themeOverride`, exactly as the package notes.
- No reset, stash or worktree change was needed. The creative package's own claim ("no homepage or brand directory changed") is accurate.

The package's captures are offline concepts at 320/360/390/430/768/1280/1440 in both themes, with a measured layout file; nothing in it was produced from this build.

---

## 2. Feasibility assessment

| Area | Verdict | Evidence / constraint |
| --- | --- | --- |
| Existing artwork reuse | **High** | 20 approved masters are already wired: Hero V2, cloud, star, the three step poses, Sleeping V2, four category illustrations, Vol. 2 decor. The concept adds popcorn/confetti marks that already exist in Vol. 1 and are simply not placed today. |
| Environmental layer architecture | **High, CSS-only** | The codebase already owns this pattern: `.hero-oval`, `.tile-*`, `.promo-*`, `.footer-transition`, `.polka` in `globals.css`, with light values and `[data-theme='dark']` twins. No external environment image is required for the first candidate. |
| Header / footer branding | **High** | Navbar already renders the mark + Mitr wordmark at 40 px with a 44 px menu target and admin mascot override; footer already has a shallow band, hill SVG, sky group and brand signature. The proposal is spacing, surface continuity and weight — not new structure. |
| Hero composition and responsive positioning | **Medium** | Hero V2 at 485×363 CSS px on desktop is far larger than today's 274 px slot, and the current derivatives stop at 352 px. Phone art grows 120 → 163 px. See §3 and §6. |
| Expressive Thai typography | **High** | Mitr (display) and Noto Sans Thai Looped (body) are already vendored, preloaded and used for the h1/wordmark; the concept's two-line headline is the current `<h1>` copy. No new font and no `next/font/google` (forbidden by an existing gate). |
| Light / dark environment | **High** | Both palettes map onto existing tokens (`--bg-base` cream/cocoa, `--bg-footer`, `--texture-dot`). The concept's lowest measured pair is 4.65:1 (dark hero body on rose); `e2e/contrast.spec.ts` already scans live pairs. |
| Organic section transitions | **High, disciplined** | Footer proves the CSS/SVG bank approach. Constraint: no `transform`/`will-change` left on ancestors of fixed chrome (`tests/fixed-positioning-guard.test.ts`), and no new page-enter owner. |
| Admin-managed appearance | **Compatible, one decision** | `ThemeVars` derives the whole peach ramp from the admin accent and the motion durations from the speed preset. Environment tints must not read `bg-peach-*` or every shop turns the owner's accent. See decision D1. |
| Product Frame compatibility | **No change needed** | The frame overlay, 60% logo slot, eligibility/schedule and load-failure behaviour stay untouched. `themeOverride` remains admin-preview-only; the concept's framed/unframed mix is a fixture, not a behaviour. |
| Image loading and performance | **Comfortable** | Above-the-fold art today is small: hero 13.4 KB AVIF / 26.3 KB WebP at 352 px, cloud 3.5 KB, star 1.8 KB. The proposed 35 KB added-decorative budget is realistic; the only real cost is a larger hero derivative. |
| Keyboard / reduced motion | **High** | Site-wide `prefers-reduced-motion` rule plus the runtime motion toggle (`data-motion`) and `useMotionReduced`; focus-visible styling and 44 px targets already enforced by `e2e/touch-targets.spec.ts`. |
| Easter egg | **Medium — component exists but is dormant** | See §7. |
| First-viewport contract | **Tight** | The hard gate is 390×844: category heading ≤ 562 px and first tile row ≤ 720 px (`e2e/responsive-a11y.spec.ts`). The concept measures 516 (heading), i.e. 46 px of headroom for a deeper stage and larger art. |

---

## 3. Required new artwork

**Mandatory (derivatives only):** the desktop stage needs a ~485 CSS px hero slot, so the browser asks for ~970 px at 2×. The current registry stops at 352 px (`src/lib/brandAssets.ts`). Regenerate the hero set at ~480 and ~960 widths from the existing `mascot-hero-v2.png` master through the existing pipeline (`tmp/make-derivatives.mjs` → `tmp/make-registry.mjs`), re-pin `tests/brand-assets.test.ts`, keep hashed filenames. **No new illustration, no edit to masters.**

**Optional, only if CSS bands read wrong after a real crop review:**

1. one transparent foreground cloud-bank silhouette (neutral, tintable);
2. one soft rear terrain silhouette;
3. much later: hamster-home interior or neutral TV silhouette for Secret Home.

None of these is required for the first implementation batch, and the package itself marks them optional.

---

## 4. Blocking decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Do environmental rose/lavender follow the admin accent, or stay fixed? | **Fixed** environment tints from existing `coral/blush/lavender` tokens; the accent keeps owning CTAs, links and the wordmark. Otherwise every brand accent repaints the whole stage. |
| D2 | Does the sticky navbar become part of the stage DOM? | **No DOM move.** Give the navbar a homepage-scoped surface class (prop from `FacebookLayout`, which already receives `searchCategory`); keep it sticky with its own background so it stays legible over scrolling content. |
| D3 | Phone fold: accept the concept's tighter 516 px budget? | Keep the existing 562/720 gates. If the stage costs more than 46 px, cap phone art at ~140 px or trim the trust band rather than relaxing the gate. |
| D4 | Easter egg scope and audio | **Poke Kati only, silent**, 180–240 ms, 44 px affordance, reduced-motion static. Drop the WebAudio squeak and the seed scatter from the current dormant component. |
| D5 | Optional silhouettes | Defer until the first runtime capture; decide with the crop review. |
| D6 | Desktop sidebar | **Keep it.** The concept shows none; parity will therefore be slightly narrower than the 1440 art box. Removing navigation is out of scope. |

---

## 5. Component and file impact

| File | Change |
| --- | --- |
| `src/styles/tokens.css` | New scoped environment tokens (stage sky/rose/terrain, light + `[data-theme='dark']`). No semantic-role changes. |
| `src/app/globals.css` | `.stage-*`, section-band and transition classes; keep one page-enter owner. |
| `src/app/page.tsx` | Hero section becomes the layered stage (copy, art, decor as siblings); trust/steps/category/promo/FAQ ground layers. Copy and CTA target unchanged. |
| `src/components/layout/FacebookNavbar.tsx` | Homepage surface variant, wordmark spacing/weight, keep every action and 44 px target. |
| `src/components/layout/FacebookLayout.tsx` | Pass the stage flag through; no structural move. |
| `src/components/layout/Footer.tsx` | Shallow bank tuning only; links, contact and legal destinations untouched. |
| `src/components/home/TrustBadges.tsx` | Connected-band surface; settings, icon keys and meanings unchanged. |
| `src/components/brand/BrandImage.tsx` | `sizes` values for the larger slots; no behaviour change. |
| `src/lib/brandAssets.ts`, `public/brand/*` | New hero derivatives + updated registry. |
| `src/components/home/HamsterGrassScene.tsx` | Either reworked into the stage (silent, paused, static under reduced motion) or left untouched and replaced by a small `HeroMascotPoke` client component. |
| `tests/storefront-stage.test.tsx` (new) | Stage layering, decor outside text, no accent leakage into environment tokens. Requires a new `docs/quality-gates.md` row **and** section (G1/G5 coverage test). |

Not touched: cart, checkout, payments, fulfilment, ProductFrame, admin, settings schemas, API routes, CSP.

---

## 6. Recommended implementation batches

| Batch | Scope | Exit check |
| --- | --- | --- |
| **S1 — foundation** | Environment tokens, stage classes, hero derivative regeneration | `npm test` (brand-assets), build, before/after capture at 1440/390 |
| **S2 — stage** | Hero layers + navbar surface + wordmark, responsive art sizes | 7 widths × 2 themes; fold gates; contrast; no overflow |
| **S3 — continuity** | Trust band, steps, category tint continuity | Managed category images and icons still win; 320 reflow |
| **S4 — lower page** | Promo/FAQ grounds, footer bank, dark tuning | Enabled/disabled promo + FAQ; footer links; dark contrast |
| **S5 — optional** | Poke Kati, footprints, greeting (only if authorized) | Keyboard, reduced motion, no storage, no audio, no focus trap |

Each batch stops for owner review; no batch bundles a second visual concept.

---

## 7. HamsterGrassScene inspection (before proposing mascot interactions)

`src/components/home/HamsterGrassScene.tsx` (237 lines) is **on disk but no longer mounted**: `FacebookLayout` documents that the grass band was removed on 2026-11-26 in favour of the footer transition.

What it actually does today:

- native `<button>` with `aria-label` "สัตว์เลี้ยงตัวน้อย: ลองกดจิ๊กเกอร์ดูสิ!", 64 px mascot inside, no explicit 44 px box or focus-visible style;
- 900 ms cooldown; pop animation; **WebAudio squeak** (two oscillators) on every click;
- scatters **7 transient seeds** that disappear after 1.4 s — no storage, no score, no collection;
- injects its keyframes into `<head>` at mount;
- `absolute inset-x-0 bottom-0`, so it needs a positioned parent with reserved height.

Implication: the concept's Poke Kati can reuse the *idea* and the mascot box, but not the component as-is. Audio, seeds, the odd label and the injected styles conflict with IS-06. Recommend a new small client component rather than editing a dormant one — or reuse it only after removing audio/seeds and adding the reduced-motion static state.

---

## 8. Performance and runtime acceptance plan

**Budgets (must be measured, not assumed):** desktop hero ≤ 100 KB, phone hero ≤ 60 KB, each above-fold decoration ≤ 12 KB, total added above-fold decorative transfer ≤ 35 KB; hero LCP element eager/high priority; every art box has intrinsic dimensions so CLS stays 0.

**Plan**

1. Local production build against `nk_e2e` with a synthetic fixture; record resource sizes, LCP, CLS on `/` at 320/360/390/430/768/1280/1440, light and dark.
2. Run existing gates unchanged: `e2e/contrast.spec.ts`, `e2e/responsive-a11y.spec.ts` (562/720 fold), `e2e/touch-targets.spec.ts`, `e2e/duplicate-ids.spec.ts`, `tests/fixed-positioning-guard.test.ts`, `tests/brand-assets.test.ts`.
3. Content-matrix checks: carousel on/off ahead of the hero; promo and FAQ on/off (their layers must vanish); admin mascot upload overrides hero, navbar and footer; a non-default accent (e.g. rose) proves the environment does not follow it; ProductFrame framed/unframed/disabled-schedule and a broken image path (SVG fallback, no shift).
4. Interaction: keyboard reach to CTA and mascot, visible focus, Escape/close where a popover is used, `data-motion=off` and OS reduce-motion static states, no audio, no storage writes.
5. Full-page captures both themes at 390 and 1440 for owner review; compare against the package's own measured boxes.

**Not verified in this review:** no runtime measurement, no screenshot of the current build, no accessibility run. All numbers above are either from the package's offline measurements or from the source and existing gates.

---

## 9. Existing vs proposed (quick separation)

| Existing today | Proposed by Composition 02 |
| --- | --- |
| Hero V2 at 274/120 px, dotted halo replaced by one soft oval, cloud + star | Larger art (485/163), layered sky + rose disc + terrain, more Vol. 1 marks |
| Flat cream→peach gradient hero | Continuous header→hero stage with organic bands |
| Trust strip as its own bordered band | Trust row carried by a connecting band into the order strip |
| Category tiles already tinted by illustration identity | Quieter continuity, lavender reserved for Editing, art revealed by card width |
| Footer with hill crest, sky orb/stars, blobs | Same band, tuned depth into cocoa |
| ProductFrame overlays and schedule | Unchanged; concept only shows the existing geometry |
| Dormant HamsterGrassScene (audio + seeds) | Silent Poke Kati / footprints / greeting, opt-in only |
