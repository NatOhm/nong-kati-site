# Supplier mailbox credentials — owner-side closure plan

Prepared 2026-12-05 for the Nong Kati 2.0 release. **No credential was rotated by this
work**, and no Git history was rewritten. This is the list of actions only the owner can
perform; the release stays blocked until step 6 reports the old secret invalid.

No secret value appears in this file, in the candidate tree, or in the current production
bundle. What was exposed is *an address plus its password*, years of git history, and a
mailbox that still exists.

---

## 1. What has to be rotated

| Item | Why | Who can do it |
| --- | --- | --- |
| **Mailbox password** for the supplier/staff address used in the admin bulk-paste example | The pair was readable in a public `/_next/static` chunk of an earlier build and is present in history | Owner, at the mail provider |
| **Every session / "remember me" token** on that mailbox | A password change does not always revoke existing sessions | Owner, in the provider's security page |
| **App passwords / IMAP-SMTP credentials** issued for that mailbox | These survive a password change on most providers and are a full login | Owner, provider's app-password page |
| **Any other account that reused that password** | Reuse is the real blast radius; a supplier mailbox rarely stands alone | Owner, by memory + password-manager audit |
| **Recovery email / phone** on the mailbox | An attacker who reached the mailbox may have added one | Owner, provider's account-security page |
| **2FA / MFA enrolment** | Must be re-verified after any compromise, not assumed | Owner |

Not affected (verified from this workstation, no action):

- No application environment variable contains that mailbox: `.env.example` has no supplier
  key, and `NK_RESEND_FROM_EMAIL` is a separate sending identity (see step 4).
- No file in the shipped candidate tree matches the pair —
  `node scripts/detect-credential-examples.mjs` reports **no live-looking credential examples**
  (10 informational, all undeliverable domains or retired defaults), and the same script run
  against an extracted snapshot of the **deployed** commit `4f3a64d` gives the same result,
  so the pair is no longer served by production either.

## 2. Owner / provider actions, in order

1. Sign in to the mailbox **from a clean device** and open the account-security page.
2. Change the password to a new random 20+ character value stored only in the owner's
   password manager (never in chat, never in a repository file, never in a screenshot).
3. Revoke **all** active sessions, then revoke every app password / OAuth grant for that
   mailbox. Re-issue app passwords one at a time, only where a device actually needs one, and
   record which device holds each.
4. Confirm the recovery address and phone are the owner's own; remove anything unrecognised.
5. Enable or re-confirm MFA (TOTP preferred over SMS).
6. Check the mailbox's **sent items, filters and forwarding rules** for the exposure window.
   A forwarding rule or an added filter is the cheapest way an attacker keeps access after a
   password change; delete anything not created by the owner.
7. If the mailbox is no longer needed for supplier correspondence, **retire it** instead of
   rotating it. A retired address cannot be phished back.

## 3. Session and app-password revocation, per provider class

| Provider class | Where | What to look for |
| --- | --- | --- |
| Google Workspace / Gmail | Security → *Your devices* + *Third-party apps with account access* | Every session, then every app password and OAuth client |
| Microsoft 365 / Outlook | Security → *Sign-in activity* + *App passwords* (legacy) | Sessions, app passwords, connected apps |
| Hosting webmail (Hostatom/cPanel/Plesk) | Mail → account → *Configure Mail Client* / security | IMAP/POP/SMTP passwords, active webmail sessions |
| Generic IMAP host | Control panel → mailbox → password + "active connections" | Re-issue client passwords individually |

A password change alone is **not** closure on any of these: app passwords and refresh tokens
survive it by design.

## 4. Application / service configuration

Only needed if the mailbox is referenced anywhere in operations:

- **Transactional email** — one owner: `src/lib/email/config.ts` reads `NK_RESEND_API_KEY` and
  `NK_RESEND_FROM_EMAIL`. If the supplier mailbox is the `From` identity, update that value in
  Plesk → Node.js → **Secrets** (and Infisical) and redeploy; `/api/v1/health` plus one real
  send is the only proof.
- **Alert / support mailboxes** — if staff forward supplier mail into a shared inbox, update
  the forwarding after the rotation, not before.
- **Customer-facing copy** — no change; the address never appears in storefront copy.
- **Infisical** — nothing to change unless a key there holds the mailbox password. If it does:
  rotate the Infisical row first (its history keeps old versions), then the mailbox.

## 5. Verification (must all pass before the release gate is lifted)

1. The **old password fails** — sign in from a private window with the old value and confirm
   the provider refuses it. This is the only check that proves the rotation took effect.
2. Every device that legitimately uses the mailbox signs in again with the new value; a device
   the owner does not recognise stays signed out.
3. No app password or OAuth grant remains that the owner cannot name.
4. Mail still flows (send to and from the address; check the spam placement).
5. This repository still passes `node scripts/detect-credential-examples.mjs` and the CI
   gitleaks job.

## 6. Repository and CI secret scanning

- **Current tree:** `node scripts/detect-credential-examples.mjs` → green (run 2026-12-05 on
  `65cf3d9` and on `4f3a64d`).
- **History:** `npm run secret:scan` needs gitleaks **8.30.1**; it is not vendored, so the
  script exits 2 on a workstation until the binary is installed in `node_modules/.bin` or
  `GITLEAKS_BIN` points at one (a `npm ci` wipes that copy). CI fetches the pinned release in
  `.github/workflows/secret-scan.yml` and is the authoritative history gate.
- A local history scan, when run, reports the pair as a finding: **that is expected** until the
  history is rewritten or the credential is rotated. Rotation is the cheaper, safer closure.
- Do not add the pair to `.gitleaks.toml` allowlists to make the scan green — that would hide
  the finding without invalidating the secret.

## 7. Remaining Git history exposure

The pair exists in the history of the public repository (779 commits, 37 refs, including tags
and the `preserve/*` refs). Rotation makes that copy **inert**, which is the accepted fix.
Rewriting history would:

- break every clone, tag and the preserved rollback refs;
- not remove the content from GitHub's object store, forks, caches or archives;
- invalidate the release provenance this audit just established.

Recommendation: **rotate, do not rewrite.** If a future clean-history release is desired, do it
on a fresh repository with rotated credentials, not as part of this deployment.

## 8. What the release gate needs

- Owner statement that steps 1–3 and 5 above are done, with the date.
- The old password confirmed rejected.
- No change requested to `.gitleaks.toml`.

Until then this item stays a **P1 release condition**; it does not block building, testing or
publishing an artifact.
