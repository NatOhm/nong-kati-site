# Final Client Revision 01B

Base Build 784 · Source `f88d9d7a17ba4b8bbfd6f40cd6a5eeb32ec64831` · Branch `feature/final-client-revision-01-storefront`

## Storefront

- Category banners draw the Thai title and catalogue count in a dedicated cell. A phone renders two cards per row and widens the final card when the catalogue has an odd count. Long names and counts can wrap. Unknown group types keep a neutral card and can receive individual artwork.
- Productivity uses the existing purchasing-guide laptop pose. Streaming uses the celebration pose and a popcorn prop. Chinese series uses the existing base mascot with lanterns and blossoms. Music keeps its approved headphones composition.
- The hero scenes, animated rigs, purchasing-guide poses, promotional mascot, footer and product artwork were reviewed against the approved assets and retained where consistent. The category crop was the visible mismatch. The candidate creates no raster artwork.
- References used were the recovered mobile and desktop visual boards in the workspace, the original mobile specification and an identical-fixture render of the Build 784 Movie Night category section. The third-party popup screenshot was unavailable as a separate file. Its dismissible behavior is specified in the brief.

## Staff workflow

1. Open **จัดการหน้าร้าน → ภาพและป๊อปอัป**.
2. Select a category and use **อัปโหลดรูป** or **คืนภาพเริ่มต้น**. Each selection refers to the category ID, so renaming its slug preserves the configured image.
3. Use the separate hero and promotional slots for static artwork. The hero image applies in Original and when reduced motion is active. Enhanced, Hyper Alive and Extreme use the approved rig assets. Promotional artwork only applies when the existing promotion banner is enabled.
4. Under **ป๊อปอัปประกาศ**, set the enable switch and enter content. Provide an image description for image-only announcements. An optional CTA requires both a label and a safe destination.
5. Select the device and theme for a preview. **บันทึกภาพและป๊อปอัป** publishes the draft together. Reload to pick up changes from another editor after a conflict.

Static PNG, JPG and WebP uploads use the existing local media store and database fallback. Image dimensions, file type and size are validated. Five megabytes is the file limit. Staff require `settings:read` for viewing and `settings:write` for uploading and saving. The existing product upload endpoint and media pruning are shared as infrastructure and keep their current behavior. Configuration uses one new `SiteSetting` record and no schema change.

## Popup behavior

The popup defaults to off. When enabled, it appears on the home, search, category and product routes once per browsing tab session. It is independent of the announcement strip and promotional banner. The native modal blocks background interaction, puts focus on the close button, supports Escape and restores prior focus. Checkout, payment, customer login and management routes are outside its display scope. Scheduling and configurable frequency were deferred.

## Reused artwork

| Placement | Existing registry IDs |
| --- | --- |
| Productivity | `mascot-shopping-v2` |
| Streaming | `mascot-celebrate-v5`, `he-03-popcorn-bucket` |
| Chinese series | `cat-05-chinese-apps-desktop-corner` |
| Music | `cat-04-music-desktop-corner` |
| Category heading | `section-gold-crown`, `gt-03-categories`, `gt-03-categories-night-cream` |

## Integration

Cherry-pick the candidate from the storefront branch. The shared touchpoints are `src/app/layout.tsx` for the popup mount and stylesheet, `src/lib/adminWorkspaces.ts` for the related storefront route, and `src/types/auth.ts` for the new permission mappings. Preserve any adjacent Freebuff changes when resolving context conflicts. Checkout, financial, notification, inventory, payment and administrative shell workflows are outside this candidate. The release defaults to existing imagery plus the revised built-in category banners, with the popup disabled. Configuration takes effect when staff save it. No deployment is included.

Screenshots and browser logs are in the workspace evidence folder `tmp/final-client-revision-01b`.
