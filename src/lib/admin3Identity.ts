/**
 * The role this tab verified from `/api/v1/auth/admin/me`.
 *
 * The page's `staffRole` prop is a placeholder (most pages pass super_admin).
 * It must never be rendered as a role. This cache holds only what the server
 * actually answered, and only for the life of the tab session: a new tab asks
 * again, and logout clears it.
 */

import { type AdminRole } from '@/types/auth';

export const ADMIN3_IDENTITY_KEY = 'nk_admin3_verified_identity';

export interface VerifiedIdentity {
  fullName: string;
  role: AdminRole;
}

export function readVerifiedIdentity(): VerifiedIdentity | null {
  try {
    const raw = window.sessionStorage.getItem(ADMIN3_IDENTITY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VerifiedIdentity>;
    if (typeof parsed.role !== 'string' || typeof parsed.fullName !== 'string') return null;
    return { fullName: parsed.fullName, role: parsed.role as AdminRole };
  } catch {
    return null;
  }
}

export function cacheVerifiedIdentity(identity: VerifiedIdentity): void {
  try {
    window.sessionStorage.setItem(ADMIN3_IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    /* storage unavailable — the in-memory identity still applies */
  }
}

export function clearVerifiedIdentity(): void {
  try {
    window.sessionStorage.removeItem(ADMIN3_IDENTITY_KEY);
  } catch {
    /* nothing to clear */
  }
}
