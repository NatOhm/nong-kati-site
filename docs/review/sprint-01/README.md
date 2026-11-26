# Sprint 01 review captures — hero and ordering artwork

These are the screenshots the Sprint 01 report cites. They live here, in the repository, so a reviewer who
only has a checkout can open them; `tmp/` is gitignored and was never a deliverable.

## What was captured, and from which commit

| | |
|---|---|
| **After** (shipped state) | `956e22b` — the tree that produced the isolated browser run (253 passed · 0 failed · 10 skipped). The only commits after the code under test are documentation; `git diff cb298c5 956e22b` touches `docs/` only. |
| **Before** (baseline) | `80196b1` — rebuilt in a throwaway worktree for this capture, served on port 4201; the worktree and its junction were removed afterwards. |
| **Build** | production build (`next build` + `next start`), both sides, same database `nk_e2e` |
| **Browser** | Chromium, `deviceScaleFactor: 1`, CSS scale, `reducedMotion: 'reduce'` so the breathing animation cannot inflate a box |
| **Consent** | answered before first paint (`nk_cookie_consent` seeded), so neither frame carries the notice and the taskbar is not suppressed by it |
| **Encoding** | PNG, palette-quantised (256 colours, dither) only where it saved >⅓ of the bytes; **pixel dimensions unchanged** |

Regenerate with `node tmp/capture-artwork.mjs <baseUrl> tmp/visual-review <before|after> 1280,390`,
`node tmp/make-pairs.mjs` for the labelled pairs, `node tmp/capture-sections.mjs` for the section sheets,
and `node tmp/pack-review.mjs` to publish them here.

## Files

| File | What | Side | Viewport | Theme | Pixels | Size |
|---|---|---|---|---|---|---|
| `after-1280x900-dark-full.png` | full-page capture | after | 1280×900 | dark | 1280×2229 | 132 KB |
| `after-1280x900-dark-viewport.png` | viewport capture | after | 1280×900 | dark | 1280×900 | 93 KB |
| `after-1280x900-light-full.png` | full-page capture | after | 1280×900 | light | 1280×2229 | 144 KB |
| `after-1280x900-light-viewport.png` | viewport capture | after | 1280×900 | light | 1280×900 | 104 KB |
| `after-390x844-dark-full.png` | full-page capture | after | 390×844 | dark | 390×3168 | 73 KB |
| `after-390x844-dark-viewport.png` | viewport capture | after | 390×844 | dark | 390×844 | 51 KB |
| `after-390x844-light-full.png` | full-page capture | after | 390×844 | light | 390×3168 | 96 KB |
| `after-390x844-light-viewport.png` | viewport capture | after | 390×844 | light | 390×844 | 55 KB |
| `after-closeup-hero-1280.png` | hero art close-up | after | 1280×900 | light | 368×256 | 31 KB |
| `after-closeup-hero-390.png` | hero art close-up | after | 390×844 | light | 180×144 | 13 KB |
| `after-closeup-steps-1280.png` | ordering steps close-up | after | 1280×900 | light | 1280×211 | 17 KB |
| `after-closeup-steps-390.png` | ordering steps close-up | after | 390×844 | light | 390×99 | 6 KB |
| `before-1280x900-dark-full.png` | full-page capture | before | 1280×900 | dark | 1280×2229 | 124 KB |
| `before-1280x900-dark-viewport.png` | viewport capture | before | 1280×900 | dark | 1280×900 | 80 KB |
| `before-1280x900-light-full.png` | full-page capture | before | 1280×900 | light | 1280×2229 | 129 KB |
| `before-1280x900-light-viewport.png` | viewport capture | before | 1280×900 | light | 1280×900 | 90 KB |
| `before-390x844-dark-full.png` | full-page capture | before | 390×844 | dark | 390×3168 | 71 KB |
| `before-390x844-dark-viewport.png` | viewport capture | before | 390×844 | dark | 390×844 | 49 KB |
| `before-390x844-light-full.png` | full-page capture | before | 390×844 | light | 390×3168 | 74 KB |
| `before-390x844-light-viewport.png` | viewport capture | before | 390×844 | light | 390×844 | 52 KB |
| `before-closeup-hero-1280.png` | hero art close-up | before | 1280×900 | light | 368×256 | 26 KB |
| `before-closeup-hero-390.png` | hero art close-up | before | 390×844 | light | 180×144 | 12 KB |
| `before-closeup-steps-1280.png` | ordering steps close-up | before | 1280×900 | light | 1280×211 | 14 KB |
| `before-closeup-steps-390.png` | ordering steps close-up | before | 390×844 | light | 390×99 | 6 KB |
| `pair-hero-1280.png` | before/after pair, hero art close-up, labelled | after | 1280×900 | light | 368×590 | 55 KB |
| `pair-hero-390.png` | before/after pair, hero art close-up, labelled | after | 390×844 | light | 180×366 | 25 KB |
| `pair-steps-1280.png` | before/after pair, ordering steps close-up, labelled | after | 1280×900 | light | 1280×500 | 33 KB |
| `pair-steps-390.png` | before/after pair, ordering steps close-up, labelled | after | 390×844 | light | 390×276 | 12 KB |
| `pair-viewport-1280-dark.png` | before/after pair, viewport, labelled | after | 1280×900 | dark | 1280×1878 | 179 KB |
| `pair-viewport-1280-light.png` | before/after pair, viewport, labelled | after | 1280×900 | light | 1280×1878 | 205 KB |
| `pair-viewport-390-dark.png` | before/after pair, viewport, labelled | after | 390×844 | dark | 390×1766 | 102 KB |
| `pair-viewport-390-light.png` | before/after pair, viewport, labelled | after | 390×844 | light | 390×1766 | 108 KB |
| `sections-1280-dark.png` | every homepage section, stacked with its measured height | before | 1280×900 | dark | 1280×2475 | 137 KB |
| `sections-1280-light.png` | every homepage section, stacked with its measured height | before | 1280×900 | light | 1280×2475 | 149 KB |
| `sections-390-dark.png` | every homepage section, stacked with its measured height | before | 390×844 | dark | 390×3358 | 103 KB |
| `sections-390-light.png` | every homepage section, stacked with its measured height | before | 390×844 | light | 390×3358 | 106 KB |

## Measured layout, same build as the captures

```
hero art       390: 96×96 (natural 96×109)     1280: 208×208 (natural 208×236)
hero section   390: 297.1 px                   1280: 340.9 px
how-to section 390: 99.0 px                    1280: 211.2 px
step art       390: 24×24 (strip)              1280: 52×52 (cards)
```

| Viewport | Hero art | Hero section | How-to section | First category tile top | Horizontal overflow |
|---|---|---|---|---|---|
| 320×800 light | 96×96 | 367 | 99 | 790 | 0 |
| 320×800 dark | 96×96 | 367 | 99 | 790 | 0 |
| 360×800 light | 96×96 | 318.7 | 99 | 741.6 | 0 |
| 360×800 dark | 96×96 | 318.7 | 99 | 741.6 | 0 |
| 390×844 light | 96×96 | 297.1 | 99 | 595.8 | 0 |
| 390×844 dark | 96×96 | 297.1 | 99 | 595.8 | 0 |
| 430×932 light | 96×96 | 283.9 | 99 | 685.2 | 0 |
| 430×932 dark | 96×96 | 283.9 | 99 | 685.2 | 0 |
| 768×1024 light | 208×208 | 369.7 | 254.4 | 863.8 | 0 |
| 768×1024 dark | 208×208 | 369.7 | 254.4 | 863.8 | 0 |
| 1280×900 light | 208×208 | 340.9 | 211.2 | 743.9 | 0 |
| 1280×900 dark | 208×208 | 340.9 | 211.2 | 743.9 | 0 |
| 1440×900 light | 208×208 | 340.9 | 211.2 | 743.9 | 0 |
| 1440×900 dark | 208×208 | 340.9 | 211.2 | 743.9 | 0 |

`measurements-after.json` holds the full probe output (every element, both themes); `sections.json`
holds the section heights used in the captions.

| Section | 390 light | 1280 light | 390 dark | 1280 dark |
|---|---|---|---|---|
| น้องกะทิแอพพรีเมียม | 297.1 | 340.9 | 297.1 | 340.9 |
| ทำไมต้อง Nong-Kati? | 90 | 62 | 90 | 62 |
| วิธีการซื้อ ง่ายๆ ใน 3 ขั้นตอน | 99 | 211.2 | 99 | 211.2 |
| หมวดหมู่สินค้า | 408.8 | 196.8 | 408.8 | 196.8 |
| สินค้าแนะนำ | 857.1 | 550.9 | 857.1 | 550.9 |
| คำถามที่พบบ่อย | 186 | 186 | 186 | 186 |
| section block | 156.8 | 156.8 | 156.8 | 156.8 |
| footer | 951.8 | 459 | 951.8 | 459 |

## What the pairs prove

Pixel diff, before vs after, same viewport and theme:

| Viewport | Changed inside the artwork regions | Changed anywhere else |
|---|---|---|
| 1280×900 light | 41,874 px | **0** |
| 1280×900 dark | 38,233 px | 9 px (max Δ18, x64–256 y103–108 — logo antialiasing) |
| 390×844 light | 8,124 px | **0** |
| 390×844 dark | 6,939 px | 23 px (max Δ11, x16–106 y13–111) |

The header, headline, CTA, trust strip, how-to band, category heading and first tile are pixel-identical;
the tile sits at 743.9 px (1280) and 595.8 px (390) in **both** builds, and horizontal overflow is 0 at
every width.

## Two honest caveats

1. **The FAQ band is an empty state, not a missing render.** The isolated test database has no FAQ rows, so
   the section shows its heading and `ยังไม่มีคำถาม`. On the live store the same markup lists the questions.
2. **Product counts are live data.** The trust band shows 36 products / 368 codes because the browser suite
   had just seeded and restocked `nk_e2e`; the number is not artwork and changes between runs.
