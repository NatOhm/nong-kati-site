# Desktop correction workstream — approved client decisions

Recorded 2026-12-07 from the client feedback reconciliation. These are the
approved directions for a **separate descendant workstream** after functional
release clearance. Nothing here is implemented in the functional candidate
`feature/2.0-business-operations-01`; the freeze explicitly excludes a broad
desktop redesign and any artwork generation.

## Approved directions

1. **Preserve the existing mobile visual identity.** The phone layout, hero and
   clay styling are accepted as-is; desktop work must not restyle them.
2. **Intentional wider-screen composition.** Use the extra width deliberately
   (columns, spacing, content grouping) instead of stretching every container
   to the full viewport. Existing max-widths stay unless a specific section is
   redesigned.
3. **Fix desktop layout defects at zoom levels.** Footer-wave alignment, mascot
   clipping and FAQ overlap must be corrected; these are real defects, not
   preference.
4. **Homepage order.** Recommended products move above categories and the
   purchasing instructions, as indicated on PDF page 4.
5. **Shared desktop navigation reference.** The All Products page navbar is the
   reference for desktop navigation; other pages align to it rather than each
   keeping a variant.
6. **Separate customer and administrator login entry points.** Two clear
   entries, without weakening authentication security (same guards, 2FA and
   rate limits; no shared session surface).
7. **Compact homepage help.** Replace the oversized FAQ presentation with a
   compact help block plus verified contact links.
8. **Keep the two-way support conversation system** pending client acceptance.
   Do not change its behaviour in the desktop workstream before acceptance.

## Non-goals for this workstream

- No mobile redesign and no change to the approved visual identity.
- No feature work beyond the items above (no new pages, no CMS, no analytics).
- No re-litigation of the functional fixes (FIN-01, AUTH-01/05, SHOP-01/02).

## Evidence rules

- Measure performance on a **production build** (`next build` + `next start`),
  never on the development server. Development timings from earlier reviews are
  not a baseline for this workstream.
- Reuse the existing evidence set under `docs/review/biz-ops-01/`; capture new
  desktop screenshots at real desktop zoom levels, not at device-scale widths.

## Sequencing

1. Functional release clearance (this freeze) ships first.
2. Branch the desktop correction from the cleared candidate.
3. Implement items 3–7 together; item 8 stays untouched until accepted; item 1
   is a guard on every change; item 2 is the composition rule.
4. Production-build performance capture and a single desktop visual review
   before the client sees it.
