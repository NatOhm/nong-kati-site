# S3 content and navigation handoff

December 16, 2026 ICT · Baseline `060526c` · Branch `feature/final-s3-content-simplification`

## Integration

From Freebuff's integration branch, after S1 and Living Hero are combined, apply the S3 commit from the shared app repository.

```powershell
git log -1 --oneline feature/final-s3-content-simplification
git cherry-pick feature/final-s3-content-simplification
```

- **Admin navigation** — combine the S3 Storefront and Settings destinations in `src/lib/adminWorkspaces.ts` with S2's workspace edits. Keep the `relatedPaths` behavior and tests for Storefront editor bookmarks. The Admin 3.0 sidebar uses the resolved destination for active state.
- **Products** — keep the recommended-only checkbox, its independent `isFeatured` predicate and the copy explaining where the flag is used. Integrate S2's other product and inventory changes around these edits.
- **Settings** — retain the `?tab=announcement`, `?tab=banner` and `?tab=appearance` panel render paths and the existing saver wiring. Storefront owns their menu entry points. The banner and announcement remain separate from the promotional banner.
- **Customer navigation** — `/account/downloads` is the Documents menu entry and `/account/invoices` remains a direct route. The invoice pane still reports when new requests are paused and lets customers download previously issued invoices. `/account/overview` still redirects to Profile. Wallet now owns transaction history and lifetime spend.
- **Classic admin shell** — S3 deletes `AdminSidebar` and `AdminTopBar` after checking runtime imports. Keep the live Admin 3.0 accessibility, typography, release badge and geometry checks.
- **Final verification** — rerun the focused suites and lint in the integrated worktree, then check the three Storefront placements against the integrated homepage. Recheck wallet history, existing document downloads and denied-role navigation with local or staging fixtures.

## File manifest

| Area | Paths |
| --- | --- |
| Admin content | `src/app/management/storefront/page.tsx`, `src/app/management/settings/page.tsx`, `src/app/management/settings/shared.tsx`, `src/app/management/patch-notes/page.tsx` |
| Curated products | `src/app/management/products/page.tsx`, `src/app/recommended/page.tsx` |
| Admin navigation and shell | `src/lib/adminWorkspaces.ts`, `src/components/admin3/Admin3Sidebar.tsx`, `src/components/layout/AdminShell.tsx` |
| Classic components retired | `src/components/layout/AdminSidebar.tsx`, `src/components/layout/AdminTopBar.tsx` |
| Customer navigation | `src/app/account/layout.tsx`, `src/app/account/dashboard/page.tsx`, `src/app/account/wallet/page.tsx`, `src/app/account/downloads/page.tsx`, `src/app/account/invoices/page.tsx`, `src/components/account/AccountDocumentsNav.tsx`, `src/components/layout/ProfileMenu.tsx` |
| Test fixtures and guards | `tests/account-dashboard-topups.test.tsx`, `tests/account-nav-tax-invoice.test.tsx`, `tests/admin-3-workspaces.test.ts`, `tests/admin-drawer-a11y.test.tsx`, `tests/admin-settings-navigation.test.tsx`, `tests/admin-shell-geometry.test.ts`, `tests/release-badge.test.ts`, `tests/typography-integration.test.ts` |
| Documentation | `docs/quality-gates.md`, `docs/review/final-s3-content-simplification.md` |

## Scope decisions

- Homepage and Recommended already share the featured reader. S3 adds the management filter and describes the selection as editorial in Recommended metadata. The homepage lettering and featured test-product eligibility remain owner decisions for Living Hero integration.
- S1 already restricted the public component demo and removed Reviews from primary navigation. The S1 regression suite covers those changes. The dev-seed and Admin 3.0 preview production guards remain in their original routes.
- Receipt and invoice lists keep their respective document-type filters and existing download handlers. Historical invoices remain discoverable through Documents when the store pauses new requests.
- Local fixture verification uses synthetic customer and admin responses. The candidate has zero schema, API, RBAC and deployment changes.


## Verification

Lint and TypeScript passed. The full Vitest suite had 1,885 passing, 25 skipped and five failures. Each failure matched the test name reproduced from a separate archive of `060526c`. The failures cover order-detail resend and refund, order status labels, Tailwind colour utilities, and the homepage hero copy expectation.

The local browser fixture verified the Storefront links, original Settings bookmarks, announcement save scope, curated products filter, support-role menu, guest redirects, wallet credits filter, and both document download requests. It also verified access to a historical invoice while new invoice requests were paused.
