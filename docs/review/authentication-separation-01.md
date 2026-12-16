# Authentication Separation 01 — integration handoff

Base `609f7c269c379d18ea047ea2242cdf21a175a450` (Build 782) · Candidate branch `feature/authentication-separation-01`

## Existing boundaries

| Surface | Build 782 behavior |
| --- | --- |
| Customer identity | Public registration and sign-in use `Customer`. Password, magic link, phone OTP and supported OAuth providers issue a customer session in `nk_session`. The customer verifier checks the token type and account status. |
| Staff identity | `/management/login` accepts an eligible `AdminUser`, runs a separate two-factor challenge and issues its own access and refresh cookies. The staff refresh session is stored server-side and rotated. Staff provisioning and staff password reset are permission-gated under Staff. |
| Management authorization | The layout redirects guests to staff sign-in. Protected APIs verify the access credential, look up the active staff record and evaluate its current permissions. The browser's session marker only controls navigation. |
| Recovery and sign-out | Customer password recovery uses an emailed, single-use reset token and invalidates older customer sessions. Staff recovery uses the existing Staff and 2FA recovery tools. The sign-out endpoints clear their corresponding cookies. The staff shell previously cleared only its client-side markers, and the customer layout could race its own sign-out redirect. |

The portal confusion came from shared storefront navigation. The local browser run also exposed the two sign-out defects. The source review found no need for an account, cookie or database migration to achieve that separation.

## Changes

- Thai headings identify the customer and staff portals. Customer registration and recovery identify the account type. Staff eligibility failures use staff-specific Thai copy.
- The customer login page, desktop account menu and mobile taskbar no longer offer staff sign-in or replace customer navigation with staff controls. Staff can bookmark `/management/login` and still access management and security settings from there.
- Customer sign-in continuations stay on storefront routes for password, OTP, magic-link and OAuth flows. Existing checkout, search and account return targets still work. Staff logout now calls the existing server endpoint and returns to the staff portal after revocation. Browser refresh and logout send the existing CSRF cookie echo, and sign-out waits for any in-tab refresh to finish. Expired staff sessions also return to the staff portal. Customer sign-out clears the cookie and navigates to the storefront once, so the account guard does not race the sign-out redirect.
- Staff-only consumers retain `useAdminIdentity`. Changes to the storefront and staff shell should be integrated independently of Freebuff's checkout correction.

## Integration

From Freebuff's trading-readiness integration branch, cherry-pick the single commit at `feature/authentication-separation-01`. Shared files include `ProfileMenu.tsx`, `MobileBottomNav.tsx`, `Admin3Shell.tsx` and `Admin3TopBar.tsx`. Preserve the customer-only navigation and staff logout destinations if adjacent chrome was edited. Cart, checkout, inventory and other business files are outside this change. The existing paths, account records, time-based 2FA, API permissions and session cookie formats carry forward.

## Scope limits

The current signed-token implementation uses a shared signing secret. The cookies and token checks are separate. Staff sign-out clears the browser credential and revokes the refresh session. Access-token verification still uses the existing short expiry and live account checks. Signing-key separation and per-session access-token revocation would be separate architecture decisions. The existing integration and external identity providers remain outside the local fixture.
